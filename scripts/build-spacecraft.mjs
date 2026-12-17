// Builds public/models/spacecraft.glb from the spacecraft's STL master.
//
// The master (models-src/Futuristic_Spacecraft_Model.stl) is 15 MB of binary
// STL: 300,000 unindexed triangles, no colours, no UVs, Z-up and lying flat
// with the nose along +X. It stays out of the repo (models-src/ is
// gitignored); this script is how it becomes something a page can fetch:
//
//   1. Read the STL and turn it to glTF's frame: Y up, nose along -Z (the way
//      a three.js object faces), centred on its bounding box, longest side
//      1.0, as prepare() in src/features/about/models/models.js expects.
//   2. Weld the triangle soup into one indexed mesh and simplify it to
//      TARGET_TRIS with meshoptimizer, normals included (see simplifyMesh).
//   3. Recompute normals with a crease angle: smooth across gentle curvature,
//      split along panel edges sharper than CREASE_DEG so they stay crisp.
//   4. One placeholder material, "hull" (the scene supplies the real one),
//      then quantize and meshopt-compress, as the other models are (see
//      MODELS.md for why meshopt and not Draco).
//
// Run with `npm run build:spacecraft`. It always starts from the STL, so
// re-running is safe. To compare settings without touching the shipped file:
//   node scripts/build-spacecraft.mjs --tris=65000 --crease=40 --out=<abs path>.glb

import { Document, Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { weld, meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { readFileSync, statSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, relative, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const SOURCE = 'models-src/Futuristic_Spacecraft_Model.stl'
const OUTPUT = 'public/models/spacecraft.glb'

// Triangles kept, set by eye from side-by-side renders against the 300k
// master at and above hero size. At 50k the ribbed engine pods, the rear
// engine's rim, the canopy frame and the wing panel breaks all survive; 35k
// starts to blotch the canopy and the rim; 65k is a little crisper on the
// canopy frame for another ~55 kB, worth it only if the camera gets closer.
const TARGET_TRIS = 50000

// Ceiling on the simplifier's error, as a fraction of the mesh size. Loose on
// purpose so TARGET_TRIS is what binds; it only stops a pathological collapse.
const MAX_ERROR = 0.01

// How much the simplifier cares about bending the normals, against moving the
// surface. 0 is position-only, which is what simplify() in
// @gltf-transform/functions does, and on this mesh that left wavy, blotchy
// highlights across the wings and the engine rims at any budget up to 70k.
const NORMAL_WEIGHT = 0.5

// Faces meeting at more than this are a hard edge and get split normals.
const CREASE_DEG = 40

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]
const targetTris = Number(arg('tris') ?? TARGET_TRIS)
const creaseDeg = Number(arg('crease') ?? CREASE_DEG)
const outPath = resolve(root, arg('out') ?? OUTPUT)

// Binary STL: an 80-byte header, a uint32 triangle count, then 50 bytes per
// triangle (normal, three vertices, all float32 LE, and a uint16 attribute).
function readStl(path) {
  const buf = readFileSync(path)
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const count = view.getUint32(80, true)
  if (84 + count * 50 !== buf.byteLength) {
    throw new Error(`${path}: not a binary STL (expected ${84 + count * 50} bytes, found ${buf.byteLength})`)
  }
  const positions = new Float32Array(count * 9)
  for (let t = 0; t < count; t++) {
    const base = 84 + t * 50 + 12 // skip the stored facet normal
    for (let k = 0; k < 9; k++) positions[t * 9 + k] = view.getFloat32(base + k * 4, true)
  }
  return positions
}

// STL (Z up, nose +X) to glTF (Y up, nose -Z): x' = -y, y' = z, z' = -x. A
// proper rotation, so winding and handedness survive.
function rotate(positions) {
  for (let i = 0; i < positions.length; i += 3) {
    const x = -positions[i + 1]
    const y = positions[i + 2]
    const z = -positions[i]
    positions[i] = x
    positions[i + 1] = y
    positions[i + 2] = z
  }
  return positions
}

// Centre on the bounding box of the vertices `indices` uses (all of them if
// none) and scale the longest side to 1.
function normalise(positions, indices) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const count = indices ? indices.length : positions.length / 3
  for (let i = 0; i < count; i++) {
    const v = indices ? indices[i] : i
    for (let k = 0; k < 3; k++) {
      const p = positions[v * 3 + k]
      if (p < min[k]) min[k] = p
      if (p > max[k]) max[k] = p
    }
  }
  const centre = [0, 1, 2].map((k) => (min[k] + max[k]) / 2)
  const scale = 1 / Math.max(...[0, 1, 2].map((k) => max[k] - min[k]))
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) positions[i + k] = (positions[i + k] - centre[k]) * scale
  }
  return positions
}

// Smooth, area-weighted vertex normals.
function smoothNormals(pos, idx) {
  const nrm = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3
    const b = idx[t + 1] * 3
    const c = idx[t + 2] * 3
    const ux = pos[b] - pos[a]
    const uy = pos[b + 1] - pos[a + 1]
    const uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a]
    const vy = pos[c + 1] - pos[a + 1]
    const vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const v of [a, b, c]) {
      nrm[v] += nx
      nrm[v + 1] += ny
      nrm[v + 2] += nz
    }
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const len = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1
    nrm[i] /= len
    nrm[i + 1] /= len
    nrm[i + 2] /= len
  }
  return nrm
}

// meshoptimizer's attribute-aware simplifier, fed the smooth normals of the
// full mesh: collapses that would bend the shading cost as much as ones that
// would move the surface, so panel breaks and rims keep their light. The
// "update" variant also moves the surviving vertices to where they best stand
// in for the ones removed. It works in place, so the vertex buffer comes back
// with unused vertices in it; creaseNormals() only keeps what is referenced.
function simplifyMesh(prim, target) {
  const position = prim.getAttribute('POSITION')
  const pos = Float32Array.from(position.getArray())
  const idx = Uint32Array.from(prim.getIndices().getArray())
  const nrm = smoothNormals(pos, idx)
  const weights = [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT]
  const [count, error] = MeshoptSimplifier.simplifyWithUpdate(idx, pos, 3, nrm, 3, weights, null, target * 3, MAX_ERROR)
  const kept = idx.slice(0, count)
  // The moved vertices can stand a hair outside the old bounds: normalise again.
  position.setArray(normalise(pos, kept))
  prim.getIndices().setArray(kept)
  return error
}

// Normals with a crease angle. Each triangle corner averages the normals of
// the faces around its vertex that lie within CREASE_DEG of its own face,
// weighted by the angle each face makes at the vertex. Corners that land on
// the same normal share a vertex again; corners across a hard edge do not.
function creaseNormals(doc, prim, creaseDeg) {
  const pos = prim.getAttribute('POSITION').getArray()
  const idx = prim.getIndices().getArray()
  const vertexCount = pos.length / 3
  const triCount = idx.length / 3
  const cosCrease = Math.cos((creaseDeg * Math.PI) / 180)

  const faceN = new Float64Array(triCount * 3)
  const cornerAngle = new Float64Array(triCount * 3)
  const sub = (a, b) => [pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]]
  const angle = (u, v) => {
    const lu = Math.hypot(...u)
    const lv = Math.hypot(...v)
    if (!lu || !lv) return 0
    return Math.acos(Math.min(1, Math.max(-1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv))))
  }
  for (let t = 0; t < triCount; t++) {
    const [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
    const ab = sub(b, a)
    const ac = sub(c, a)
    const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]]
    const len = Math.hypot(...n)
    if (len > 0) for (let k = 0; k < 3; k++) faceN[t * 3 + k] = n[k] / len
    cornerAngle[t * 3] = angle(ab, ac)
    cornerAngle[t * 3 + 1] = angle(sub(a, b), sub(c, b))
    cornerAngle[t * 3 + 2] = angle(sub(a, c), sub(b, c))
  }

  // Vertex -> incident corners, as a compressed adjacency list.
  const start = new Uint32Array(vertexCount + 1)
  for (let i = 0; i < idx.length; i++) start[idx[i] + 1]++
  for (let v = 0; v < vertexCount; v++) start[v + 1] += start[v]
  const fill = start.slice(0, vertexCount)
  const corners = new Uint32Array(idx.length)
  for (let i = 0; i < idx.length; i++) corners[fill[idx[i]]++] = i

  const outPos = []
  const outNrm = []
  const outIdx = new Uint32Array(idx.length)
  const seen = new Map() // vertex -> [[nx, ny, nz, newIndex], ...]

  for (let i = 0; i < idx.length; i++) {
    const v = idx[i]
    const t = (i / 3) | 0
    const fx = faceN[t * 3]
    const fy = faceN[t * 3 + 1]
    const fz = faceN[t * 3 + 2]
    let nx = 0
    let ny = 0
    let nz = 0
    let sx = 0
    let sy = 0
    let sz = 0
    for (let j = start[v]; j < start[v + 1]; j++) {
      const corner = corners[j]
      const f = (corner / 3) | 0
      const w = cornerAngle[corner]
      const gx = faceN[f * 3]
      const gy = faceN[f * 3 + 1]
      const gz = faceN[f * 3 + 2]
      sx += gx * w
      sy += gy * w
      sz += gz * w
      if (fx * gx + fy * gy + fz * gz >= cosCrease) {
        nx += gx * w
        ny += gy * w
        nz += gz * w
      }
    }
    // A degenerate face has no normal of its own: give it the smooth one.
    let len = Math.hypot(nx, ny, nz)
    if (!len) {
      ;[nx, ny, nz] = [sx, sy, sz]
      len = Math.hypot(nx, ny, nz) || 1
    }
    nx = Math.fround(nx / len)
    ny = Math.fround(ny / len)
    nz = Math.fround(nz / len)

    let list = seen.get(v)
    if (!list) seen.set(v, (list = []))
    let hit = list.find((e) => e[0] === nx && e[1] === ny && e[2] === nz)
    if (!hit) {
      hit = [nx, ny, nz, outPos.length / 3]
      list.push(hit)
      outPos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])
      outNrm.push(nx, ny, nz)
    }
    outIdx[i] = hit[3]
  }

  const buffer = doc.getRoot().listBuffers()[0]
  prim.getAttribute('POSITION').setArray(new Float32Array(outPos))
  prim.setAttribute('NORMAL', doc.createAccessor('NORMAL').setType('VEC3').setArray(new Float32Array(outNrm)).setBuffer(buffer))
  prim.getIndices().setArray(outIdx)
  return { welded: seen.size, vertices: outPos.length / 3 }
}

await MeshoptDecoder.ready
await MeshoptEncoder.ready
await MeshoptSimplifier.ready

const sourcePath = resolve(root, SOURCE)
const soup = normalise(rotate(readStl(sourcePath)))
const trisBefore = soup.length / 9

const doc = new Document().setLogger(new Logger(Logger.Verbosity.WARN))
doc.getRoot().getAsset().extras = {
  source: SOURCE,
  pipeline: 'scripts/build-spacecraft.mjs',
  forward: '-Z',
  up: '+Y',
}
const buffer = doc.createBuffer()
const position = doc.createAccessor('POSITION').setType('VEC3').setArray(soup).setBuffer(buffer)
const indices = doc
  .createAccessor('indices')
  .setType('SCALAR')
  .setArray(Uint32Array.from({ length: trisBefore * 3 }, (_, i) => i))
  .setBuffer(buffer)
const hull = doc
  .createMaterial('hull')
  .setBaseColorFactor([0.62, 0.64, 0.68, 1])
  .setMetallicFactor(0.6)
  .setRoughnessFactor(0.45)
const prim = doc.createPrimitive().setAttribute('POSITION', position).setIndices(indices).setMaterial(hull)
const mesh = doc.createMesh('spacecraft').addPrimitive(prim)
const node = doc.createNode('spacecraft').setMesh(mesh)
doc.createScene('spacecraft').addChild(node)

await doc.transform(weld())
const weldedBefore = prim.getAttribute('POSITION').getCount()
const error = simplifyMesh(prim, targetTris)
const { welded, vertices } = creaseNormals(doc, prim, creaseDeg)
const trisAfter = prim.getIndices().getCount() / 3

await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }))

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  })
mkdirSync(dirname(outPath), { recursive: true })
await io.write(outPath, doc)

const kb = (n) => (n / 1024).toFixed(1) + ' kB'
const bytes = statSync(outPath).size
console.log(
  `${kb(statSync(sourcePath).size)} STL -> ${kb(bytes)} (${bytes.toLocaleString()} bytes)  ${relative(root, outPath).replaceAll('\\', '/')}\n` +
    `${trisBefore.toLocaleString()} -> ${trisAfter.toLocaleString()} tris, simplifier error ${error.toFixed(5)}\n` +
    `${weldedBefore.toLocaleString()} welded vertices -> ${welded.toLocaleString()}, ` +
    `${vertices.toLocaleString()} after splitting normals on ${creaseDeg} deg creases`
)
