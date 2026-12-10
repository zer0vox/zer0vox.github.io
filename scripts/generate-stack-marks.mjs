// The About page's Stack marquee marks, written into a small module so the
// page draws them inline and asks no third party for them at runtime. The row
// used to hotlink cdn.simpleicons.org and api.iconify.design, which handed
// every visitor's IP to both, and five of its marks 404'd.
//
//   npm run generate:stack-marks
//
// writes src/features/about/stackMarks.js from the icon packages in
// devDependencies. Only the marks listed in MARKS end up in the app: the
// packages themselves are never imported by it. Re-run after changing MARKS or
// updating one of the packages, then look at the row before committing.
//
// Sources: simple-icons wherever it has the brand (CC0), otherwise a
// monochrome mark from a permissively licensed Iconify set (CC0 or MIT; no
// share-alike). The generated file's header records each mark's package,
// version, icon and licence.
//
// Fitting: each mark gets a square viewBox around its own bounding box, longer
// side edge to edge. That is the simple-icons convention, so those marks come
// out exactly as published (0 0 24 24) and the others are sized to match them.
// `scale` then shrinks a mark inside its square for optical balance. Only the
// two Adobe tiles need it: a filled square covers about 80% of its box, against
// 20 to 60% for everything else in the row, so at full size it reads as the
// biggest mark there.

import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as simpleIcons from 'simple-icons'
import { svgPathBbox } from 'svg-path-bbox'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outFile = resolve(root, 'src/features/about/stackMarks.js')

// key:      the mark's name in stackMarks.js. About.jsx owns the labels and order.
// si:       a simple-icons slug.
// iconify:  'prefix:name' from the @iconify-json/<prefix> package.
// knockout: for a mark that only exists in colour, the fills to cut out of its
//           silhouette (see metamask).
// scale:    optical size inside the square; 1 (the default) is edge to edge.
const MARKS = [
  { key: 'react', si: 'react' },
  { key: 'astro', si: 'astro' },
  { key: 'python', si: 'python' },
  { key: 'c', si: 'c' },
  { key: 'cplusplus', si: 'cplusplus' },
  // simple-icons has no MATLAB or MathWorks mark. MathWorks' logo is the
  // MATLAB membrane.
  { key: 'matlab', iconify: 'cib:mathworks' },
  { key: 'mongodb', si: 'mongodb' },
  { key: 'ethereum', si: 'ethereum' },
  { key: 'remix', si: 'remix' },
  // simple-icons has no MetaMask, and no Iconify set has a one-colour fox
  // under a permissive licence, so this flattens Web3 Icons' colour fox: its
  // silhouette (the first path, which every other path sits inside) with the
  // dark brown facets (ears, eyes, mouth) cut out by the even-odd rule. That
  // keeps the fox's own light and dark when it is drawn light on a dark page.
  // Checked against the colour fox, painted in order, when this was set up;
  // look again if the source icon changes.
  { key: 'metamask', iconify: 'token-branded:metamask', knockout: ['#661800'] },
  { key: 'flutter', si: 'flutter' },
  { key: 'express', si: 'express' },
  { key: 'nodedotjs', si: 'nodedotjs' },
  { key: 'proteus', si: 'proteus' },
  // simple-icons no longer carries Salesforce or any Adobe mark.
  { key: 'salesforce', iconify: 'devicon-plain:salesforce' },
  { key: 'photoshop', iconify: 'devicon-plain:photoshop', scale: 0.84 },
  { key: 'illustrator', iconify: 'devicon-plain:illustrator', scale: 0.84 },
]

// simple-icons' exports map hides its package.json, so read it off disk.
const siPackage = JSON.parse(readFileSync(resolve(dirname(require.resolve('simple-icons')), 'package.json'), 'utf8'))
const SIMPLE_ICONS_VERSION = siPackage.version
const SIMPLE_ICONS_LICENSE = siPackage.license

function fromSimpleIcons(slug) {
  const icon = Object.values(simpleIcons).find((entry) => entry.slug === slug)
  if (!icon) throw new Error(`simple-icons ${SIMPLE_ICONS_VERSION} has no "${slug}"`)
  // A few simple-icons marks carry their own licence; none of these should.
  if (icon.license) throw new Error(`simple-icons "${slug}" has its own licence (${icon.license.type})`)
  return {
    d: icon.path,
    source: [`simple-icons ${SIMPLE_ICONS_VERSION}, ${slug} (${icon.title}), ${SIMPLE_ICONS_LICENSE}`],
  }
}

const parseAttrs = (text) => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))

// A path pasted after another one must open with an absolute moveto: a leading
// relative one only counts as absolute while it is the first thing in a path.
const absoluteStart = (d) => d.replace(/^\s*m/, 'M')

function fromIconify(id, knockout) {
  const [prefix, name] = id.split(':')
  const pkg = `@iconify-json/${prefix}`
  const set = require(`${pkg}/icons.json`)
  const info = require(`${pkg}/info.json`)
  const { version } = require(`${pkg}/package.json`)
  const icon = set.icons[name]
  if (!icon) throw new Error(`${id}: not in ${pkg} ${version} (aliases are not followed)`)
  if (icon.rotate || icon.hFlip || icon.vFlip) throw new Error(`${id}: transformed icons are not supported`)

  // Only <path> elements (optionally inside a fill="none" group) are understood.
  const leftover = icon.body.replace(/<path\b[^>]*\/>/g, '').replace(/<g fill="none">|<\/g>/g, '')
  if (leftover.trim()) throw new Error(`${id}: unexpected markup ${leftover.slice(0, 80)}`)
  const paths = [...icon.body.matchAll(/<path\b([^>]*)\/>/g)].map(([, text]) => parseAttrs(text))
  for (const attrs of paths) {
    const extra = Object.keys(attrs).filter((k) => !['d', 'fill', 'fill-rule', 'clip-rule'].includes(k))
    if (extra.length) throw new Error(`${id}: unsupported path attributes ${extra.join(', ')}`)
  }

  const author = info.author?.name ? `${info.name} by ${info.author.name}` : info.name
  const from = `${pkg} ${version}, ${id} (${author})`
  // Public domain needs no more than its name; anything else gets its licence's URL.
  const source = info.license.spdx === 'CC0-1.0'
    ? [`${from}, CC0-1.0`]
    : [from, `${info.license.spdx}, ${info.license.url}`]

  if (!knockout) {
    if (paths.length !== 1 || paths[0].fill !== 'currentColor') {
      throw new Error(`${id}: expected a single currentColor path, found ${paths.length} path(s)`)
    }
    const evenOdd = paths[0]['fill-rule'] === 'evenodd'
    return { d: paths[0].d, evenOdd, source }
  }

  const [outline, ...facets] = paths
  const cut = facets.filter((p) => knockout.includes(p.fill))
  if (cut.length === 0) throw new Error(`${id}: no paths filled ${knockout.join(' or ')}`)
  // The outline has to be the whole silhouette for the cut-outs to land inside it.
  const [ox0, oy0, ox1, oy1] = svgPathBbox(outline.d)
  for (const facet of facets) {
    const [x0, y0, x1, y1] = svgPathBbox(facet.d)
    if (x0 < ox0 - 1e-3 || y0 < oy0 - 1e-3 || x1 > ox1 + 1e-3 || y1 > oy1 + 1e-3) {
      throw new Error(`${id}: the first path is not the silhouette`)
    }
  }
  return {
    d: [outline, ...cut].map((p) => absoluteStart(p.d)).join(''),
    evenOdd: true,
    source: [...source, `flattened to one colour: the ${knockout.join(', ')} facets are cut out`],
  }
}

// Square viewBox centred on the path's bounding box, longer side edge to edge
// at scale 1. Two decimals is well under a hundredth of a pixel at 26px.
function fit(d, scale = 1) {
  const [x0, y0, x1, y1] = svgPathBbox(d)
  const side = Math.max(x1 - x0, y1 - y0) / scale
  const round = (v) => String(+v.toFixed(2) || 0)
  return [(x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side, side].map(round).join(' ')
}

const quote = (s) => {
  if (/['\\\n]/.test(s)) throw new Error(`cannot quote ${s.slice(0, 40)}`)
  return `'${s}'`
}

const marks = MARKS.map(({ key, si, iconify, knockout, scale }) => {
  const mark = si ? fromSimpleIcons(si) : fromIconify(iconify, knockout)
  const notes = scale ? [...mark.source, `scaled to ${scale} of its square for optical balance`] : mark.source
  return { key, viewBox: fit(mark.d, scale), d: mark.d, evenOdd: mark.evenOdd, notes }
})

const width = Math.max(...marks.map((m) => m.key.length)) + 2
const header = [
  '// Generated by scripts/generate-stack-marks.mjs: do not edit by hand.',
  '// Regenerate with `npm run generate:stack-marks`.',
  '//',
  "// The About page's Stack marks, drawn inline in currentColor so the row makes",
  '// no icon requests. Each has a square viewBox fitted to its own bounds.',
  '//',
  '// Sources and licences (brand names and logos are trademarks of their owners):',
  ...marks.flatMap(({ key, notes }) =>
    notes.map((line, i) => `//   ${(i === 0 ? key : '').padEnd(width)}${line}`),
  ),
]
const body = marks.map(({ key, viewBox, d, evenOdd }) =>
  [
    `  ${key}: {`,
    `    viewBox: ${quote(viewBox)},`,
    `    d: ${quote(d)},`,
    ...(evenOdd ? ["    fillRule: 'evenodd',"] : []),
    '  },',
  ].join('\n'),
)
const source = `${header.join('\n')}\n\nexport const STACK_MARKS = {\n${body.join('\n')}\n}\n`
writeFileSync(outFile, source)

for (const { key, viewBox, d } of marks) console.log(`${key.padEnd(width)}${viewBox.padEnd(26)}${d.length} chars`)
console.log(`wrote ${outFile} (${source.length} bytes)`)
