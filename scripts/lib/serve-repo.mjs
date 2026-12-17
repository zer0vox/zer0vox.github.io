// A throwaway static server for the scripts that render with the site's own
// three.js modules in headless Chromium (render-spacecraft-poster.mjs,
// build-hero-orbit.mjs): `/` is the page you pass in, and every other path is
// a file of the repository, so the page can import src/ and node_modules/
// directly through an import map. Listens on a free port on 127.0.0.1 only.

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

const TYPES = {
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html',
  '.webp': 'image/webp',
}

// Lets a page `import x from '/src/...json'` without a bundler.
const asModule = (json) => `export default ${json}`

export const IMPORT_MAP = `<script type="importmap">{ "imports": { "three": "/node_modules/three/build/three.module.js", "three/addons/": "/node_modules/three/examples/jsm/" } }</script>`

export function serveRepo(page) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0])
    if (path === '/') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(page)
      return
    }
    const file = join(root, path)
    if (!file.startsWith(root)) {
      res.writeHead(403)
      res.end()
      return
    }
    try {
      let body = await readFile(file)
      let type = TYPES[extname(file)] ?? 'application/octet-stream'
      if (extname(file) === '.json' && req.headers['sec-fetch-dest'] === 'script') {
        body = asModule(body)
        type = 'text/javascript'
      }
      res.writeHead(200, { 'content-type': type })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)))
}

// Pixels out of the page: a Uint8Array as base64, in chunks small enough for
// String.fromCharCode. Runs in the page (pass it as a string and eval), so it
// is kept here next to the server that pairs with it.
export const PAGE_HELPERS = `
  window.toBase64 = (bytes) => {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }
`
