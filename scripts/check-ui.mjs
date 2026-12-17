// Run after npm run build. Use the actual production worker and generated
// route HTML. No requests are sent to the contact endpoint.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const baseURL = server.resolvedUrls.local[0]
let browser

try {
  browser = await chromium.launch({ args: ['--disable-webgl', '--disable-gpu'] })
  const errors = []
  for (const [width, height, reducedMotion] of [
    [390, 844, 'no-preference'],
    [844, 390, 'no-preference'],
    [320, 568, 'reduce'],
    [1366, 768, 'no-preference'],
  ]) {
    const page = await browser.newPage({ baseURL, viewport: { width, height }, hasTouch: true, reducedMotion })
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(12000)
    const atTop = async selector => {
      await page.waitForFunction(sel => {
        const el = document.querySelector(sel)
        return el && Math.abs(el.getBoundingClientRect().top) < 2
      }, selector)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }

    await page.goto('/')
    await page.waitForSelector('.hero .scroll')
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.reload()
    await page.waitForSelector('.hero .scroll')
    assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller))
    await page.waitForFunction(async () => {
      const cache = await caches.open('greenhueblues-assets-v1')
      const keys = await cache.keys()
      return keys.some(key => key.url.includes('/assets/index-')) &&
        keys.every(key => new URL(key.url).pathname.startsWith('/assets/'))
    })

    await page.locator('.hero .scroll').press('Enter')
    await page.waitForSelector('.wc-list')
    await atTop('.products-spread')
    assert.equal(await page.locator('.wc-list .wc-repo').count(), 3)
    await page.keyboard.press('Tab')
    assert.ok(await page.locator('.wc-repo:focus').count())

    await page.goto('/about#meet')
    await atTop('#meet')
    await page.waitForSelector('.meet-portrait img')
    await page.goto('/philosophy')
    await page.waitForSelector('.ph-open')
    if (reducedMotion === 'reduce' || height <= 600) {
      assert.equal(await page.locator('.ph-stages li:visible').count(), 6)
      assert.ok(await page.locator('.ph-stages').evaluate(el => el.offsetHeight > 200))
    } else {
      await page.locator('#dial').scrollIntoViewIfNeeded()
      await page.waitForSelector('.ph-copy-item:visible')
      assert.equal(await page.locator('.ph-copy-item:visible').count(), 1)
    }
    await page.locator('footer a[href="/#contact"]').click()
    await atTop('.finale-frame')
    await page.locator('.finale-mail').click()
    await page.waitForSelector('.cd-close')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.finale-mail:focus')
    await page.close()
    console.log(`Passed ${width}×${height}, motion preference ${reducedMotion}`)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
