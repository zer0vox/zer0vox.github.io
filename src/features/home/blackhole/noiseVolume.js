// A tileable 3D value-noise lattice the disk shader samples instead of hashing
// noise per pixel. One hardware-filtered fetch replaces eight hashes and a
// trilinear blend, and the disk shades two crossings with ~15 octaves each.
//
// Built on the CPU, deterministically, so the browser and the headless poster
// render (scripts/render-blackhole.mjs) produce the same disk.

export const NOISE_SIZE = 64

const SEED = 0x9e3779b9

// lowbias32 (Chris Wellons): a well-mixed 32-bit integer hash.
function hash32(x) {
  x ^= x >>> 16
  x = Math.imul(x, 0x7feb352d)
  x ^= x >>> 15
  x = Math.imul(x, 0x846ca68b)
  x ^= x >>> 16
  return x >>> 0
}

let cached = null

function latticeData() {
  if (cached) return cached
  const size = NOISE_SIZE
  const data = new Uint8Array(size * size * size)
  let i = 0
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const h = hash32(x ^ hash32(y ^ hash32(z ^ SEED)))
        data[i++] = h >>> 24
      }
    }
  }
  cached = data
  return data
}

/**
 * @param {typeof import('vgpu')} vgpu  the browser or node build, same API
 * @param {import('vgpu').Gpu} gpu
 */
export function createNoiseVolume(vgpu, gpu) {
  const size = NOISE_SIZE
  const volume = vgpu.texture(gpu, {
    kind: '3d',
    size: [size, size, size],
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
    label: 'blackhole-noise',
  })
  gpu.gpu.queue.writeTexture(
    { texture: volume.gpu },
    latticeData(),
    { offset: 0, bytesPerRow: size, rowsPerImage: size },
    { width: size, height: size, depthOrArrayLayers: size },
  )
  return volume
}

/** Repeat on every axis: the lattice tiles, and the shader leans on that. */
export function createNoiseSampler(vgpu, gpu) {
  return vgpu.sampler(gpu, {
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    minFilter: 'linear',
    magFilter: 'linear',
  })
}
