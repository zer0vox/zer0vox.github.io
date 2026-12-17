import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite'

const ORIGIN = 'https://greenhueblues.me'

// The two sub-routes, and the metadata a crawler should see for each. The app
// sets document.title itself once it boots, but a search or social crawler
// reads the served HTML and most never run the JS — so without this every
// route shares the home page's title, description and share card.
const ROUTES = [
  {
    path: 'philosophy',
    title: 'Philosophy | greenhueblues',
    description:
      'How an idea gets from a ridgeline at five in the morning to something you can hold in your hands: the six stages of the greenhueblues practice.'
  },
  {
    path: 'about',
    title: 'About | greenhueblues',
    description:
      'Sumip Chaudhary: the practice, the tools and the work behind greenhueblues. Based in Kathmandu, working globally.'
  }
]

// Rewrites the <head> of a built index.html for one route. Deliberately narrow
// string replacements rather than an HTML parser: the input is our own
// index.html, and anything unmatched simply leaves the home value in place.
// Every pattern takes \s+ between attributes because index.html wraps the
// longer tags over several lines; a literal space silently left the home
// page's og:description and twitter:description on both routes.
function pageFor(html, route) {
  const url = `${ORIGIN}/${route.path}`
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${route.title}</title>`)
    .replace(
      /(<meta\s+name="description"\s+content=")[^"]*(")/,
      `$1${route.description}$2`
    )
    .replace(
      /(<link\s+rel="canonical"\s+href=")[^"]*(")/,
      `$1${url}$2`
    )
    .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/, `$1${url}$2`)
    .replace(
      /(<meta\s+property="og:title"\s+content=")[^"]*(")/,
      `$1${route.title}$2`
    )
    .replace(
      /(<meta\s+property="og:description"\s+content=")[^"]*(")/,
      `$1${route.description}$2`
    )
    .replace(
      /(<meta\s+name="twitter:title"\s+content=")[^"]*(")/,
      `$1${route.title}$2`
    )
    .replace(
      /(<meta\s+name="twitter:description"\s+content=")[^"]*(")/,
      `$1${route.description}$2`
    )
    // The home hero's poster preloads: these pages never show it.
    .replace(/<link\s+rel="preload"\s+as="image"[^>]*>\s*/g, '')
}

// Puts the app's stylesheet in the HTML instead of linking it. As a <link> it
// was render-blocking: on a phone the first paint waited a whole extra round
// trip for ~9 kB of CSS (gzipped) that every page needs anyway. Inlined, the
// HTML alone can paint. The file is still emitted, unused, so nothing that
// might name it breaks. Route chunks (Philosophy, About) keep their own
// stylesheets, loaded with their code.
function inlineEntryCss() {
  return {
    name: 'inline-entry-css',
    apply: 'build',
    transformIndexHtml: {
      // After Vite has injected the built asset tags.
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html
        return html.replace(
          /<link rel="stylesheet"(?: crossorigin)? href="\/([^"]+\.css)">/g,
          (tag, file) => {
            const asset = ctx.bundle[file]
            if (!asset || asset.type !== 'asset') return tag
            const css = typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source)
            return `<style>${css}</style>`
          }
        )
      }
    }
  }
}

// Moves the app's module script and its modulepreloads up to the top of the
// <head>, ahead of the poster and font preloads. Vite appends them at the end,
// so a phone requested 140 kB of pictures and fonts before the code that
// renders the page. Nothing on the first screen paints without that code
// (React renders the headline and mounts the poster), so it goes first; the
// poster and fonts still start in the same breath and land while it runs.
// Module scripts are deferred, so moving one up never blocks parsing.
function scriptsFirst() {
  return {
    name: 'scripts-first',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const tags = []
        const rest = html.replace(
          /\s*(<script type="module"[^>]*><\/script>|<link rel="modulepreload"[^>]*>)/g,
          (_, tag) => {
            tags.push(tag)
            return ''
          }
        )
        const at = rest.search(/<link\s+rel="preload"/)
        if (!tags.length || at < 0) return html
        return `${rest.slice(0, at)}${tags.join('\n    ')}\n    ${rest.slice(at)}`
      }
    }
  }
}

// Match the picture sources on direct visits. The HTML parser can start
// the right image before React and the route chunk have finished loading.
function routePreloads(path, files) {
  const image = name => {
    const file = files.find(f => f.startsWith(name + '-') && f.endsWith('.webp'))
    if (!file) throw new Error(`Missing hero image: ${name}`)
    return '/assets/' + file
  }
  const link = '<link rel="preload" as="image" fetchpriority="high"'
  if (path === 'philosophy') return `${link} href="${image('hero-ridgeline')}">`
  const sources = (shape, widths) => widths
    .map(w => `${image('hero-orbit-' + shape + '-' + w)} ${w}w`).join(', ')
  return [
    `${link} media="(max-aspect-ratio: 9/10)" imagesrcset="${sources('tall', [600, 720])}" imagesizes="(max-aspect-ratio: 1/2) 50vh, 100vw">`,
    `${link} media="(aspect-ratio > 9/10) and (height <= 500px) and (orientation: landscape)" imagesrcset="${sources('wide', [1280, 1920])}" imagesizes="100vw">`,
    `${link} media="(aspect-ratio > 9/10) and (height > 500px), (aspect-ratio > 9/10) and (orientation: portrait)" imagesrcset="${sources('wide', [1280, 1920, 2560])}" imagesizes="(max-aspect-ratio: 43/25) 172vh, 100vw">`
  ].join('\n    ')
}

// GitHub Pages serves 404.html for any path it has no file for. Shipping a copy
// of index.html under that name lets a real route like /philosophy survive a
// hard refresh or a shared link: the SPA boots and the router reads the URL,
// with no redirect hop and the address bar left intact.
//
// That fallback still answers with HTTP 404 though, which is the status a
// crawler acts on: it will not index a 404, and most social scrapers refuse to
// build a card from one. So the two real routes also get their own directory
// with a real index.html, served as a plain 200, and 404.html stays behind for
// genuinely unknown paths. Also emits robots.txt and a sitemap, since a crawler
// otherwise has to discover the sub-routes through JS-rendered nav links.
function githubPagesRoutes() {
  let outDir = 'dist'
  return {
    name: 'github-pages-routes',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const index = resolve(outDir, 'index.html')
      if (!existsSync(index)) return

      copyFileSync(index, resolve(outDir, '404.html'))

      const files = readdirSync(resolve(outDir, 'assets')).sort()
      const assets = files.filter(f => /-[\w-]{8}\.(?:js|css|webp|svg|png|woff2|glb)$/.test(f))
        .map(f => '/assets/' + f)
      const worker = readFileSync(resolve('scripts/asset-worker.js'), 'utf8')
      writeFileSync(resolve(outDir, 'sw.js'), worker.replace('/* build assets */ []', JSON.stringify(assets)))

      const html = readFileSync(index, 'utf8')
      for (const route of ROUTES) {
        const page = pageFor(html, route).replace('<link rel="preload" href="/fonts/',
          tag => routePreloads(route.path, files) + '\n    ' + tag)

        // Written twice on purpose. GitHub Pages serves `<name>.html` directly
        // for an extensionless `/<name>`, but for `/<name>` matching a
        // directory it answers with a 301 to `/<name>/` first. Shipping both
        // means the shared, unslashed form — the one people actually paste —
        // is served in one hop, while `/<name>/` still resolves for anyone who
        // types the slash.
        writeFileSync(resolve(outDir, `${route.path}.html`), page)

        const dir = resolve(outDir, route.path)
        mkdirSync(dir, { recursive: true })
        writeFileSync(resolve(dir, 'index.html'), page)
      }

      writeFileSync(
        resolve(outDir, 'robots.txt'),
        `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`
      )

      const urls = ['', ...ROUTES.map((r) => r.path)]
        .map((p) => `  <url><loc>${ORIGIN}/${p}</loc></url>`)
        .join('\n')
      writeFileSync(
        resolve(outDir, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
      )
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  // wgslVitePlugin turns each `.wgsl` import into a prepared, reflected
  // ShaderSource at build time (the home hero's black hole), so the browser
  // never ships a WGSL parser.
  plugins: [react(), wgslVitePlugin({ minify: true }), inlineEntryCss(), scriptsFirst(), githubPagesRoutes()],
  build: {
    rollupOptions: {
      output: {
        // React, the router and GSAP change only when a dependency is
        // upgraded, while the app's own code changes constantly. Kept in the
        // main chunk they were re-downloaded in full on every deploy, because
        // one edited component invalidates the whole content hash. Split out,
        // a returning visitor keeps them cached across releases.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          // Anchored to the package-directory boundary: a loose
          // `includes('react')` would also swallow react-router and any
          // package with "react" in its path. Vite normalises module ids to
          // forward slashes on every platform, so this stays right on Windows.
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) {
            return 'react-vendor'
          }
          if (/node_modules\/gsap\//.test(id)) {
            // ScrollTrigger is left out of the 'gsap' vendor chunk. App (the
            // Lenis sync) and the home scene import it statically, so it
            // already ships in the entry; excluding it here only keeps it out
            // of the separately cached 'gsap' chunk.
            if (/ScrollTrigger/.test(id)) return undefined
            return 'gsap'
          }
          return undefined
        }
      }
    }
  }
})
