/**
 * Isolated browser regression checks. Serve the distribution at the site
 * root as Cloudflare does, or stream one portable document over loopback.
 */
import { createRequire } from 'node:module'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { journey, LIMIT, logSpan, tourPath } from '../dist/app/journey.js'
import { spanAt } from '../dist/app/scales.js'
const route = journey()
const stops = route.anchors
const find = (id) => route.items.find((s) => s.id === id)
const { chromium, webkit } = createRequire(import.meta.url)('playwright')
const useWebKit = process.env.BROWSER_ENGINE === 'webkit'
const portable = process.env.PORTABLE
const site = fileURLToPath(new URL('../dist/', import.meta.url))
const executablePath =
  process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = useWebKit
  ? await webkit.launch({
      headless: true,
      executablePath: process.env.WEBKIT,
    })
  : await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--enable-unsafe-swiftshader',
        '--use-angle=swiftshader',
        '--ignore-gpu-blocklist',
        '--disable-dev-shm-usage',
      ],
    })
// Stream the films and the portable edition over loopback. A large MP4 sent
// through route.fulfill can exceed the Chromium protocol message limit.
let server
let base = process.env.TEST_DEPLOYMENT
if (portable) assert.ok(!base && existsSync(portable), 'Use PORTABLE alone with an existing file')
if (!base) {
  server = createServer((req, res) => {
    if (req.method !== 'GET') return res.writeHead(405).end()
    if (portable && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      createReadStream(portable).pipe(res)
      return
    }
    if (portable || !/^\/assets\/(journey|flybys|voyager)\.mp4$/.test(req.url))
      return res.writeHead(404).end()
    const file = path.join(site, req.url)
    const size = statSync(file).size
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
    if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    res.writeHead(range ? 206 : 200, {
      'Content-Type': 'video/mp4',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
    })
    const stream = createReadStream(file, { start, end })
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject).listen(0, '127.0.0.1', resolve)
  })
  base = 'http://127.0.0.1:' + server.address().port + '/'
}
const appURL = new URL(base)
const folder = (useWebKit ? '.render/wpe' : '.render/screens') + (portable ? '-portable' : '')
mkdirSync(folder, { recursive: true })
const errors = []
async function open(
  width,
  height,
  { fallback = false, motion = false, gpu = false, hash = '', phone = false, onRequest } = {}
) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: motion ? 'no-preference' : 'reduce',
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: 1,
  })
  if (fallback)
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind === 'webgl2') return null
        return get.call(this, kind, ...args)
      }
    })
  if (gpu)
    await page.addInitScript(() => {
      // Exercise the hardware branch even under the test driver's SwiftShader.
      const get = WebGL2RenderingContext.prototype.getExtension
      WebGL2RenderingContext.prototype.getExtension = function (key) {
        return key === 'WEBGL_debug_renderer_info' ? null : get.call(this, key)
      }
    })
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type()) && !m.text().includes('GPU stall'))
      console.log(m.text().slice(0, 200))
  })
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.protocol === 'blob:' && url.origin === appURL.origin) return route.continue()
    if (portable) {
      // Allow only the local document, including reloads. Fail all other
      // requests so the test can't silently depend on a network or sidecar.
      if (url.href.split('#')[0] === base && route.request().isNavigationRequest()) return route.continue()
      errors.push('External request ' + url.href.slice(0, 150))
      return route.abort()
    }
    // Cloudflare can add its Web Analytics script on the custom domain.
    // Keep test traffic out of analytics and verify playback without it.
    if (
      !server &&
      appURL.hostname === 'voyager.co-dex.io' &&
      url.origin === 'https://static.cloudflareinsights.com' &&
      url.pathname.startsWith('/beacon.min.js') &&
      route.request().resourceType() === 'script'
    )
      return route.abort('blockedbyclient')
    if (url.origin !== appURL.origin || !url.pathname.startsWith(appURL.pathname)) {
      errors.push('Request outside the project path: ' + url.href.slice(0, 150))
      return route.abort()
    }
    if (onRequest) await onRequest(url.pathname)
    if (!server || url.pathname.endsWith('.mp4')) return route.continue()
    const relative = url.pathname.slice(appURL.pathname.length)
    const file = path.join(site, relative ? decodeURIComponent(relative) : 'index.html')
    if (!file.startsWith(site) || !existsSync(file)) {
      errors.push(url.pathname)
      return route.fulfill({ status: 404 })
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '')
    if (range && file.endsWith('.mp3')) {
      const data = readFileSync(file)
      const from = Number(range[1]),
        to = Math.min(
          range[2] ? Number(range[2]) : data.length - 1,
          data.length - 1,
          from + 4 * 1024 * 1024 - 1
        )
      return route.fulfill({
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes ' + from + '-' + to + '/' + data.length,
        },
        body: data.subarray(from, to + 1),
        contentType: 'audio/mpeg',
      })
    }
    return route.fulfill({ path: file })
  })
  await page.goto(base + hash)
  await page.waitForSelector(fallback ? '#app.fallback.mapped' : '#app.ready.mapped')
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  return page
}
async function screen(page, name) {
  await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll('#posters img')].map((el) => el.decode()))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  const problems = await page.evaluate(() => {
    const rect = (key) => document.querySelector(key).getBoundingClientRect()
    const nodes = [
      '#title',
      '#watch',
      '#mode',
      '#guide',
      '.ruler',
      '#probe-tag',
      '#in',
      '#out',
      '#sound',
      '#distance',
      '#copy',
      '#visit-progress',
      '#home',
      '#tour',
      '#span',
      '#ratio',
      '#readout',
      '#labels',
    ]
    const error = []
    for (const sel of nodes) {
      const b = rect(sel)
      if (
        b.width &&
        (b.bottom > innerHeight + 0.2 || b.left < -0.1 || b.top < 0 || b.right > innerWidth + 0.1)
      )
        error.push(sel + ' offscreen')
    }
    for (const [a, b] of [
      ['#visit-progress', '#tour'],
      ['#visit-progress', '#watch'],
      ['#watch', '#guide'],
      ['#watch', '#readout'],
      ['#watch', '#labels'],
      ['#tour', '#readout'],
      ['#tour', '#labels'],
      ['#readout', '#labels'],
      ['#watch', '.ruler'],
      ['#home', '#mode'],
      ['#probe-tag', '#mode'],
      ['#probe-tag', '#in'],
      ['#title', '#probe-tag'],
      ['#distance', '#mode'],
      ['#tour', '.ruler'],
      ['#tour', '#in'],
      ['#tour', '#out'],
      ['#distance', '#in'],
      ['#region', '#home'],
    ]) {
      const x = rect(a),
        y = rect(b)
      if (
        x.height &&
        y.height &&
        x.top < y.bottom &&
        y.top < x.bottom &&
        x.left < y.right &&
        y.left < x.right
      )
        error.push(a + ' overlaps ' + b)
    }
    const labels = [...document.querySelectorAll('.stop-button span')].filter(
      (el) => +getComputedStyle(el).opacity > 0.8
    )
    for (let i = 0; i < labels.length; i++) {
      const b = labels[i].getBoundingClientRect()
      if (b.bottom > innerHeight + 0.2 || b.right > innerWidth + 0.1 || b.left < -0.1)
        error.push(labels[i].textContent + ' offscreen')
      if (i && b.left < labels[i - 1].getBoundingClientRect().right + 3)
        error.push(labels[i].textContent + ' crowded')
    }
    return error
  })
  if (problems.length) errors.push(name + ': ' + problems.join(', '))
  await page.screenshot({
    path: folder + '/' + name + '.jpg',
    type: 'jpeg',
    quality: 94,
    animations: 'disabled',
  })
  console.log('Captured', name, problems.join(', '))
}

async function inspect(page, tests, name) {
  for (const i of tests) {
    await page
      .locator('.stop-button')
      .nth(i)
      .evaluate((b) => b.click())
    await page.waitForSelector('.stop-button:nth-child(' + (i + 1) + ')[aria-current=true]')
    await screen(page, name + i)
  }
}

const zoom = (page) => page.locator('#slider').evaluate((s) => s.valueAsNumber)
const at = (page, destination, tolerance = 0.00004) =>
  page.waitForFunction(
    ([z, eps]) => Math.abs(document.querySelector('#slider').valueAsNumber - z) < eps,
    [typeof destination === 'number' ? destination : find(destination).z, tolerance]
  )
async function ruler(page) {
  await page.locator('#readout').click()
  await page.locator('#compare').click()
  await page.waitForSelector('#app.scale')
}
async function dailyDistance() {
  const page = await open(390, 844, { fallback: true, phone: true, hash: '#voyager' })
  const text = (id) => page.locator('#' + id).innerText()
  assert.ok(await page.locator('#visit-progress').isHidden())
  const original = await text('value')
  await page.waitForFunction((n) => document.querySelector('#value').innerText !== n, original)
  await page.clock.setFixedTime(new Date('2026-02-01T00:00:00Z'))
  await page.evaluate(() => {
    localStorage.setItem('voyager.visits', JSON.stringify([Date.parse('2026-01-25')]))
  })
  await page.reload()
  await page.waitForSelector('#app.mapped')
  assert.equal(await text('value'), '25,433,379,822 km')
  assert.ok(await page.locator('#visit-progress').isVisible())
  assert.equal(await text('visit-km'), '+10,210,520 km')
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [844, 390],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    // Wait for the map to resize and the outgoing rail labels to fade.
    await page.waitForFunction(() => document.querySelector('#marks').width === innerWidth)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.stop-button.hide-label span')].every(
        (el) => getComputedStyle(el).opacity === '0'
      )
    )
    await screen(page, 'daily-' + width)
    await page.locator('#home').click()
    await at(page, 'earth')
    assert.ok(await page.locator('#visit-progress').isVisible())
    assert.equal(await text('visit-km'), '+10,210,520 km')
    await screen(page, 'return-' + width)
    await page.keyboard.press('ArrowRight')
    await page.waitForSelector('#visit-progress', { state: 'hidden' })
    await page.evaluate(() => {
      location.hash = 'voyager'
    })
    await page.waitForSelector('#story[data-subject=voyager] #visit-progress')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#about').click()
  assert.match(await text('daily'), /closer to Earth/)
  assert.match(await text('returning'), /25 Jan 2026/)
  await page.screenshot({ path: folder + '/tracker.jpg' })
  await page.clock.setFixedTime(new Date('2026-12-15T00:00:00Z'))
  await page.waitForFunction(() =>
    document.querySelector('#daily').textContent.includes('farther from Earth')
  )
  assert.equal(await text('earth-km'), '25,946,274,149 km')
  assert.match(await text('epoch'), /15 Dec 2026/)
  await page.locator('#details .close').click()
  assert.equal(await text('value'), await page.locator('#earth-km').textContent())
  await page.close()
  console.log('Verified live updates, returning visits, and both Earth range directions')
}
async function flow() {
  const page = await open(1280, 800, { fallback: true })
  const press = async (key, destination) => {
    await page.keyboard.press(key)
    await at(page, destination)
  }
  await page.locator('#probe-tag').click()
  await at(page, 'voyager')
  await page.waitForURL(base + '#voyager')
  assert.match(await page.locator('#value').innerText(), /^[0-9,]+ km$/)
  await page.locator('#in').click()
  await at(page, 'kuiper')
  await page.locator('#out').click()
  await at(page, 'voyager')
  await press('End', LIMIT)
  assert.ok(await page.locator('#out').isDisabled())
  await press('Home', 0)
  for (const item of route.items.slice(1)) await press('ArrowRight', item.id)
  for (const item of route.items.slice(0, -1).reverse()) await press('ArrowUp', item.id)
  await page.mouse.move(902, 476)
  await page.mouse.wheel(0, 100)
  await at(page, 0.165)
  await page.mouse.wheel(0, -100)
  await at(page, 0)
  const bar = await page.locator('#slider').boundingBox()
  const X = (z) => bar.x + (bar.width * z) / LIMIT
  const y = bar.y + bar.height / 2
  const belt = route.items.find((item) => item.id === 'kuiper')
  await page.mouse.move(X(belt.z), y)
  assert.equal(await page.locator('#landmark-hint').innerText(), 'Kuiper Belt')
  await page.mouse.click(X(belt.z), y)
  await at(page, 'kuiper')
  assert.ok(await page.locator('#landmark-hint').isHidden())
  await page.mouse.click(X(stops[3].z), y)
  await at(page, 'voyager')
  await page.locator('.stop-button').nth(5).locator('span').click()
  await at(page, 'milky-way')
  await page.mouse.move(X(stops[5].z), y)
  await page.mouse.down()
  await page.mouse.move(X(8.647), y, { steps: 7 })
  await page.mouse.up()
  await at(page, 8.647, 0.025)
  await page.waitForFunction(() => location.hash.startsWith('#zoom/8.6'))
  const original = await zoom(page)
  await page.reload()
  await page.waitForSelector('#app.mapped')
  await at(page, original)
  await page.locator('#mode').click()
  await page.waitForURL(base + '#close/proxima')
  await page.keyboard.press('Escape')
  await at(page, original)
  await page.locator('#labels').click()
  assert.equal(await page.locator('#labels').getAttribute('aria-pressed'), 'false')
  await page.locator('#labels').click()
  await page.mouse.click(X(stops[3].z), y)
  await at(page, 'voyager')
  await page.locator('#readout').click()
  await page.waitForFunction(() => document.querySelector('#one-pixel').textContent.length > 0)
  await screen(page, 'measurements')
  await page.locator('#compare').click()
  await page.waitForURL(base + '#scale/voyager')
  await page.waitForFunction(
    () => document.querySelector('#measure-title').textContent === 'Earth to Voyager 1'
  )
  await page.mouse.click(X(10.6), y)
  await page.waitForFunction(() => location.hash.startsWith('#scale/4.'))
  await at(page, 10.6, 0.022)
  const part = await zoom(page)
  await page.reload()
  await page.waitForSelector('#app.scale.fallback.mapped')
  await at(page, part)
  await press('Home', 0)
  assert.ok(await page.locator('#in').isDisabled())
  await page.locator('#mode').click()
  await page.waitForURL(base)
  await page.locator('#tour').click()
  await page.waitForSelector('#app.touring')
  await page.waitForFunction(() => document.querySelector('#slider').valueAsNumber > 0.04)
  await page.locator('#pause-tour').click()
  const paused = await zoom(page)
  await page.waitForSelector('#app.touring.paused')
  assert.equal(await page.locator('#play-label').innerText(), 'Resume')
  await page.evaluate(() => new Promise((r) => setTimeout(r, 250)))
  assert.equal(await zoom(page), paused)
  const pausedText = await page.locator('#caption').textContent()
  await page.mouse.move(642, 315)
  await page.mouse.down()
  await page.mouse.move(694, 449, { steps: 4 })
  await page.mouse.up()
  await page.waitForFunction(() => location.hash.includes('@'))
  assert.equal(await zoom(page), paused)
  assert.equal(await page.locator('#caption').textContent(), pausedText)
  await page.keyboard.press('ArrowLeft')
  await page.mouse.wheel(0, 100)
  await at(page, paused + 0.165, 0.001)
  await page.locator('#pause-tour').click()
  await page.waitForSelector('#app.touring:not(.paused)')
  await page.waitForFunction((z) => document.querySelector('#slider').valueAsNumber > z + 0.01, paused)
  await page.keyboard.press('Space')
  await page.waitForSelector('#app.paused')
  await page.locator('#pause-tour').click()
  await page.evaluate(() => {
    location.hash = 'jupiter'
  })
  await at(page, 'jupiter')
  await page.waitForSelector('#app:not(.touring)')
  await page.locator('#mode').click()
  await page.waitForURL(base + '#close/jupiter')
  await screen(page, 'detail-jupiter')
  await press('ArrowRight', 'saturn')
  await screen(page, 'detail-saturn')
  await page.locator('#mode').click()
  await at(page, 'jupiter')
  await page.getByRole('button', { name: 'About this journey' }).click()
  await page.locator('#details summary').last().click()
  assert.ok((await page.locator('#credits a').count()) >= 12)
  assert.match(await page.locator('#signal').textContent(), /Horizons/)
  await screen(page, 'info')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#details', { state: 'hidden' })
  await page.close()
  console.log('Passed all 25 stops, zoom, exact links, ruler, pause, resume, close-ups and notes')
}

async function share() {
  const page = await open(1000, 650, { fallback: true, hash: '#zoom/6.89742' })
  await page.mouse.move(662, 300)
  await page.mouse.down()
  await page.mouse.move(703, 320, { steps: 3 })
  await page.mouse.up()
  await page.waitForFunction(() => location.hash.includes('@'))
  await page.evaluate(() => {
    // No access to the host clipboard. Capture only this test's write.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(value) {
          window.copied = value
        },
      },
    })
  })
  await page.locator('#readout').click()
  await page.locator('#copy-link').click()
  await page.waitForFunction(() => !!window.copied)
  const target = new URL(await page.evaluate(() => window.copied))
  assert.equal(target.origin + target.pathname, 'https://voyager.co-dex.io/')
  assert.match(target.hash, /^#zoom\/6\.89742@-0\.\d+,0\.\d+$/)
  // A separate, fresh browser context gets the exact same view.
  const other = await open(1000, 650, { fallback: true, hash: target.hash })
  await at(other, 6.89742)
  const sample = (p) =>
    p.evaluate(() => {
      const source = document.getElementById('marks')
      const c = document.createElement('canvas')
      c.width = 80
      c.height = 52
      const ctx = c.getContext('2d')
      ctx.drawImage(source, 0, 0, c.width, c.height)
      return [...ctx.getImageData(0, 0, c.width, c.height).data]
    })
  const a = await sample(page),
    b = await sample(other)
  const delta = a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length
  assert.ok(delta < 0.2, 'Restored orientation mismatch: ' + delta)
  // No Clipboard API, as in some embedded webviews.
  await other.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: null })
  )
  await other.locator('#readout').click()
  await other.locator('#copy-link').click()
  assert.equal(await other.locator('#share-url').inputValue(), target.href)
  await other.close()
  await page.close()
  console.log('Shared scale and viewing angle round-tripped, including the manual copy fallback')
}

async function touch() {
  const page = await open(390, 844, { fallback: true, phone: true })
  const dev = await page.context().newCDPSession(page)
  const send = (type, points, timestamp) =>
    dev.send('Input.dispatchTouchEvent', {
      type,
      timestamp,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  await send('touchStart', [[195, 443]])
  await send('touchMove', [[194, 332]])
  await send('touchMove', [[190, 189]])
  await send('touchEnd', [])
  await at(page, 254 / (844 * 0.39), 0.02)
  await page.waitForFunction(() => location.hash.startsWith('#zoom/'))
  const saved = await zoom(page)
  const apart = [
      [55, 395],
      [335, 395],
    ],
    near = [
      [125, 395],
      [265, 395],
    ]
  const pinch = async (from, to) => {
    await send('touchStart', from)
    await send('touchMove', to)
    await send('touchEnd', [])
  }
  await pinch(apart, near)
  await at(page, saved + Math.log10(2), 0.008)
  await pinch(near, apart)
  await at(page, saved, 0.008)
  await page.locator('#home').tap()
  await at(page, 0)
  const bar = await page.locator('#slider').boundingBox()
  const tick = (z) => [bar.x + (bar.width * z) / LIMIT, bar.y + bar.height / 2]
  await page.touchscreen.tap(...tick(stops[3].z))
  await page.waitForURL(base + '#voyager')
  await page.locator('#readout').tap()
  await screen(page, 'mobile-measurements')
  await page.locator('#readout').tap()
  await send('touchStart', [tick(stops[3].z)])
  for (const z of [8, 10, 12.6, 14.6, 17.8, LIMIT]) await send('touchMove', [tick(z)])
  await send('touchEnd', [])
  await page.waitForURL(base + '#universe')
  await page.locator('#tour').tap()
  await page.waitForSelector('#app.touring')
  await page.touchscreen.tap(170, 390)
  await page.waitForSelector('#app.touring.paused')
  const looking = await zoom(page)
  await send('touchStart', [[166, 265]])
  await send('touchMove', [[177, 400]])
  await send('touchEnd', [])
  assert.equal(await zoom(page), looking)
  await page.waitForFunction(() => location.hash.includes('@'))
  await page.locator('#leave-tour').tap()
  await page.waitForSelector('#app:not(.touring)')
  assert.ok((await zoom(page)) < 0.5)
  await page.locator('#about').tap()
  await screen(page, 'mobile-notes')
  await page.locator('#details summary').last().tap()
  await page.locator('#credits p').last().scrollIntoViewIfNeeded()
  await screen(page, 'mobile-credits')
  await page.locator('#details .close').tap()
  await page.waitForSelector('#details', { state: 'hidden' })
  // A quick single-finger swipe glides. A deliberate stop at the end
  // of the same swipe must leave the map exactly where the user set it.
  await page.locator('#home').tap()
  await at(page, 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  let stamp = Date.now() / 1000
  await send('touchStart', [[190, 406]], stamp)
  await send('touchMove', [[190, 323]], stamp + 0.041)
  await send('touchMove', [[190, 216]], stamp + 0.076)
  await send('touchEnd', [], stamp + 0.085)
  const drag = 190 / (844 * 0.39)
  await page.waitForFunction((min) => document.querySelector('#slider').valueAsNumber > min, drag + 0.19)
  await page.waitForFunction(() => location.hash.startsWith('#zoom/'))
  const savedGlide = await zoom(page)
  assert.ok(savedGlide < drag + 0.8)
  stamp = Date.now() / 1000
  await send('touchStart', [[190, 216]], stamp)
  await send('touchMove', [[190, 406]], stamp + 0.083)
  await send('touchEnd', [], stamp + 0.38)
  await at(page, savedGlide - drag, 0.02)
  await page.waitForFunction(
    (expected) => Math.abs(Number(location.hash.slice(6)) - expected) < 0.02,
    savedGlide - drag
  )
  await page.close()
  console.log(
    'Passed swipe and glide, two-finger pinch in both directions, touch timeline and tour interruption'
  )
}

async function movement() {
  const page = await open(1170, 760, { motion: true })
  const frame = async () => page.screenshot({ clip: { x: 674, y: 239, width: 210, height: 214 } })
  await page.locator('#out').hover()
  await page.mouse.down()
  await page.waitForFunction(() => document.querySelector('#slider').valueAsNumber > 0.08)
  await page.mouse.up()
  assert.ok((await zoom(page)) < 0.8)
  await page.keyboard.press('Home')
  await at(page, 0)
  const first = await frame()
  await page.mouse.move(748, 333)
  await page.mouse.down()
  await page.mouse.move(879, 335, { steps: 2 })
  await page.mouse.up()
  await page.waitForFunction(() => !document.getElementById('app').classList.contains('drag'))
  assert.ok(!first.equals(await frame()), 'Expected the Earth to rotate on drag')
  await page.mouse.dblclick(751, 332)
  await page.waitForSelector('#probe-tag')
  assert.ok(
    !(await page.evaluate(() =>
      performance.getEntriesByType('resource').some((e) => e.name.endsWith('.mp4'))
    ))
  )
  await page.locator('#probe-tag').click()
  await page.waitForFunction(() => {
    const s = document.querySelector('#slider').valueAsNumber
    return s > 0.05 && s < 2.95
  })
  await page.waitForURL(base + '#voyager')
  await page.locator('#out').click()
  await page.locator('#in').click()
  await page.waitForURL(base + '#voyager')
  await page.locator('#tour').click()
  await page.waitForSelector('#app.touring')
  await page.mouse.move(800, 420)
  await page.mouse.wheel(0, 104)
  await page.waitForSelector('#app.paused')
  await page.locator('#leave-tour').click()
  await page.waitForSelector('#app:not(.touring)')
  await page.getByRole('button', { name: 'Go to Observable Universe' }).locator('span').click()
  await page.waitForURL(base + '#universe')
  await ruler(page)
  await page.waitForURL(base + '#scale/universe')
  await page.locator('#in').click()
  await page.waitForURL(base + '#scale/cosmic-web')
  await page.keyboard.press('Escape')
  await page.waitForURL(base + '#cosmic-web')
  if (await page.locator('#fullscreen').isVisible()) {
    await page.locator('#fullscreen').click()
    await page.waitForFunction(() => !!document.fullscreenElement)
    await page.locator('#fullscreen').click()
    await page.waitForFunction(() => !document.fullscreenElement)
  }
  const lost = await page.evaluate(() => {
    const lose = document.getElementById('sky').getContext('webgl2').getExtension('WEBGL_lose_context')
    lose?.loseContext()
    return !!lose
  })
  if (lost) {
    await page.waitForSelector('#app.fallback')
    await page.keyboard.press('Home')
    await page.waitForSelector('#probe-tag')
    await page.waitForFunction(() => document.querySelector('#slider').valueAsNumber === 0)
  }
  await page.close()
  console.log('Passed rotation, animated navigation, fullscreen and graphics fallback')
}

async function spans() {
  const page = await open(400, 812, { phone: true, fallback: true, hash: '#scale/earth' })
  for (const [width, height] of [
    [400, 812],
    [1320, 780],
  ]) {
    await page.setViewportSize({ width, height })
    for (const value of [
      0.21, 0.48, 1.23, 1.68, 2.28, 2.65, 3.2, 3.36, 3.78, 4.29, 4.74, 5.22, 5.75, 6.47, 6.8, 7.45, 7.91,
    ]) {
      await page.evaluate((p) => {
        location.hash = '#scale/' + p
      }, value)
      await at(page, logSpan(spanAt(route.stops, value)))
      await screen(page, 'span' + width + '-' + value)
    }
  }
  await page.close()
}

// Check the whole camera pass in wall time. Watching from inside the page
// also catches transient reversals between outer test-runner polls.
async function autoZoom() {
  const app = await open(390, 844, { phone: true, fallback: true, motion: true })
  await app.locator('#tour').tap()
  await app.waitForSelector('#app.touring')
  const result = await app.evaluate(async () => {
    const slider = document.getElementById('slider')
    const titles = new Set()
    const start = performance.now()
    let last = 0,
      frames = 0
    await new Promise((resolve, reject) => {
      function tick(now) {
        const z = slider.valueAsNumber
        if (z < last) return reject(new Error('The camera reversed'))
        last = z
        frames++
        titles.add(document.getElementById('title').textContent)
        if (!document.querySelector('#app.touring')) return resolve()
        if (now - start > 123000) return reject(new Error('Tour overran'))
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    return { titles: [...titles], elapsed: (performance.now() - start) / 1000, frames }
  })
  assert.deepEqual(
    result.titles,
    route.items.map((s) => s.name)
  )
  assert.ok(result.elapsed > 118 && result.elapsed < 122)
  await at(app, LIMIT)
  assert.equal(await app.locator('#tour span').innerText(), 'Replay journey')
  assert.ok(await app.locator('#out').isDisabled())
  await app.locator('#tour').tap()
  await app.waitForSelector('#app.touring')
  assert.ok((await zoom(app)) < 0.5)
  await app.keyboard.press('Escape')
  await app.waitForSelector('#app:not(.touring)')
  await app.close()
  console.log(
    'Completed and replayed all 25 chapters in',
    result.elapsed,
    'seconds,',
    result.frames,
    'frames'
  )
}

// Delay each heavy asset until the test releases it. The user can still
// zoom, reverse and inspect the backup view while the download is pending.
async function loading() {
  const requests = []
  const release = {}
  const onRequest = (path) => {
    const file = path.split('/').at(-1)
    requests.push(file)
    if (['cosmos.bin', 'voyager.glb'].includes(file))
      return new Promise((resolve) => {
        release[file] = resolve
      })
  }
  const page = await open(960, 600, { gpu: true, onRequest })
  const jump = async (id) => {
    await page.evaluate((id) => {
      location.hash = id
    }, id)
    await at(page, id.replace('close/', ''))
  }
  try {
    await jump('voyager')
    await page.waitForSelector('#app.ready:not(.scrubbing)')
    for (const name of [
      'voyager.glb',
      'cosmos.bin',
      'journey.mp4',
      'voyager.mp4',
      'flybys.mp4',
      'journey.jpg',
      'flybys.jpg',
      'cover.jpg',
    ])
      assert.equal(requests.includes(name), false, name)
    for (const [landmark, name] of [
      ['close/voyager', 'voyager.glb'],
      ['universe', 'cosmos.bin'],
    ]) {
      await jump(landmark)
      await page.waitForSelector('#app.scrubbing')
      await page.waitForSelector(landmark.startsWith('close/') ? '#app.closeup' : '#app.map')
      await screen(page, 'loading-' + name)
      assert.equal(typeof release[name], 'function', name)
      await jump('earth')
      await page.waitForSelector('#app.ready:not(.scrubbing)')
      await jump(landmark)
      await page.waitForSelector('#app.scrubbing')
      release[name]()
      await page.waitForSelector('#app.ready:not(.scrubbing)')
      assert.equal(requests.filter((file) => file === name).length, 1, name)
      await screen(page, 'loaded-' + name)
    }
    console.log(
      'Passed delayed model and cosmic web loads, navigation while pending and one request per asset'
    )
  } finally {
    Object.values(release).forEach((resolve) => resolve())
    await page.close()
  }
}

async function accelerated() {
  const page = await open(1120, 700, { gpu: true })
  for (const { id } of route.items) {
    await page.evaluate((id) => {
      location.hash = id
    }, id)
    await at(page, id)
    const state = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const gl = document.querySelector('#sky').getContext('webgl2')
      return [gl.getError(), document.querySelector('#app').className]
    })
    assert.equal(state[0], 0, id)
    assert.ok(!state[1].includes('scrubbing'), id)
    await screen(page, 'map-' + id)
  }
  await page.close()
}

async function journeyLink() {
  const active = await open(390, 844, { phone: true, hash: '#journey', motion: true, fallback: true })
  await active.waitForSelector('#app.touring')
  await active.waitForFunction(() => document.querySelector('#slider').valueAsNumber > 0.008)
  assert.equal(await active.locator('#sound').getAttribute('aria-pressed'), 'false')
  await active.locator('#pause-tour').tap()
  await active.waitForSelector('#app.touring.paused')
  assert.equal(await active.locator('.remaining').innerText(), '/ 2:00')
  await active.locator('#leave-tour').tap()
  await active.waitForSelector('#app:not(.touring)')
  await active.close()
  const quiet = await open(1280, 800, { hash: '#journey', fallback: true })
  assert.equal(await quiet.locator('#app.touring').count(), 0)
  assert.ok(await quiet.locator('#tour').isVisible())
  await quiet.locator('#tour').click()
  await quiet.waitForSelector('#app.touring')
  await quiet.close()
  console.log('A shared journey link plays silently and respects reduced motion')
}

async function accessibility() {
  const app = await open(1280, 800, { fallback: true })
  await app.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
  const check = async (state) => {
    const violations = await app.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      })
      return result.violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target.join(' '))])
    })
    if (violations.length) {
      console.error(JSON.stringify(violations))
      errors.push(state + ' accessibility ' + JSON.stringify(violations))
    }
    console.log('Accessibility', state, violations.length, 'violations')
  }
  await check('Earth')
  await app.locator('#probe-tag').click()
  await app.locator('#mode').click()
  await check('Close-up')
  await app.locator('#mode').click()
  await app.locator('#readout').click()
  await check('Measurements')
  await app.locator('#compare').click()
  await check('Ruler')
  await app.setViewportSize({ width: 360, height: 640 })
  await app.locator('#mode').click()
  await check('Mobile')
  await app.locator('#tour').click()
  await check('Tour')
  await app.locator('#pause-tour').click()
  await check('Look around')
  await app.locator('#about').click()
  await app.locator('#details summary').last().click()
  await check('Field notes')
  await app.locator('#details .close').click()
  await app.locator('#leave-tour').click()
  await app.locator('#watch').click()
  await app.locator('video').evaluate((video) => video.pause())
  await check('Widescreen film')
  await app.close()
}

async function lookAround() {
  const app = await open(1280, 800, { motion: true, fallback: true, hash: '#voyager' })
  await app.locator('#tour').click()
  await app.waitForSelector('#app.touring')
  await app.waitForFunction(() => document.querySelector('#elapsed').textContent !== '0:00')
  await app.locator('#pause-tour').click()
  await app.waitForSelector('#app.touring.paused')
  const z = await zoom(app)
  const elapsed = await app.locator('#elapsed').innerText()
  const text = await app.locator('#caption').innerText()
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [360, 640],
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
  ]) {
    await app.setViewportSize({ width, height })
    await app.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await app.screenshot({ path: folder + '/paused-' + width + '.jpg', quality: 92, type: 'jpeg' })
    const issue = await app.evaluate(() => {
      const boxes = ['#look-hint', '#caption', '#tour-actions', '.ruler'].map((s) =>
        document.querySelector(s).getBoundingClientRect()
      )
      const hint = boxes[0]
      if (
        hint.top < innerHeight / 2 &&
        (hint.left < document.querySelector('#home').getBoundingClientRect().right ||
          hint.right > document.querySelector('#sound').getBoundingClientRect().left)
      )
        return 'header overlap'
      for (const [i, r] of boxes.entries()) {
        if (r.left < -0.1 || r.right > innerWidth + 0.1 || r.bottom > innerHeight + 6)
          return 'offscreen ' + i
        if (i && r.top < boxes[i - 1].bottom - 2) return 'overlap before ' + i
      }
      return ''
    })
    assert.equal(issue, '', 'Paused UI at ' + width + 'px: ' + issue)
  }
  await app.setViewportSize({ width: 1280, height: 800 })
  await app.mouse.move(640, 350)
  await app.mouse.down()
  await app.mouse.move(790, 476, { steps: 5 })
  await app.mouse.up()
  await app.waitForFunction(() => location.hash.includes('@'))
  assert.equal(await zoom(app), z)
  assert.equal(await app.locator('#caption').innerText(), text)
  await app.mouse.wheel(0, 163)
  await at(app, z + 0.26895, 0.003)
  const slider = await app.locator('#slider').boundingBox()
  await app.mouse.click(slider.x + (slider.width * find('oort').z) / LIMIT, slider.y + slider.height / 2)
  await at(app, 'oort')
  await app.waitForSelector('#app.touring.paused')
  assert.equal(await app.locator('#elapsed').innerText(), elapsed)
  await app.locator('#pause-tour').click()
  await app.waitForSelector('#app.touring:not(.paused)')
  const after = await zoom(app)
  assert.ok(after >= z - 0.001 && after < z + 0.15, 'Resumed on a different view: ' + z + ' to ' + after)
  assert.ok(!app.url().includes('@'))
  await app.waitForFunction((z) => document.querySelector('#slider').valueAsNumber > z + 0.01, z)
  await app.keyboard.press('Space')
  await app.waitForSelector('#app.paused')
  await app.locator('#leave-tour').click()
  await app.waitForSelector('#app:not(.touring)')
  await app.close()
  console.log('Paused at seven sizes, rotated, zoomed, scrubbed and resumed from the saved view')
}

async function media() {
  const app = await open(390, 844, { fallback: true, phone: true })
  const ambience = app.locator('#ambience')
  assert.ok(await ambience.evaluate((a) => a.paused && a.loop && a.preload === 'none'))
  await app.locator('#sound').tap()
  await app.waitForFunction(() => document.querySelector('#ambience').currentTime > 0.1)
  assert.equal(await app.locator('#sound').getAttribute('aria-pressed'), 'true')
  await app.locator('#watch').tap()
  await app.waitForFunction(() => document.querySelector('video').currentTime > 0.1)
  await app.waitForFunction(() =>
    document.querySelector('#film-line').textContent.includes('Voyager 1 left Earth')
  )
  assert.ok(await ambience.evaluate((a) => a.paused))
  assert.ok(await app.locator('#film-status').isHidden())
  const summary = await app.locator('video').evaluate((video) => {
    video.pause()
    video.textTracks[0].mode = 'hidden'
    return [video.duration, video.videoWidth, video.videoHeight]
  })
  assert.ok(Math.abs(summary[0] - 120) < 0.05)
  assert.equal(summary[1] / summary[2], 16 / 9)
  await app.waitForFunction(() => document.querySelector('video').textTracks[0].cues?.length === 26)
  // The playback clock can move before WebKit paints the requested frame.
  await app.locator('video').evaluate(
    (video) =>
      new Promise((resolve, reject) => {
        const seek = 47.7
        const timer = setTimeout(() => reject(new Error('No frame presented after seeking')), 30000)
        const complete = () => {
          clearTimeout(timer)
          resolve()
        }
        const shown = (_, info) => {
          if (Math.abs(info.mediaTime - seek) < 0.2) complete()
          else video.requestVideoFrameCallback(shown)
        }
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(shown)
        else video.addEventListener('seeked', complete, { once: true })
        video.currentTime = seek
      })
  )
  await app.waitForFunction(
    () => document.querySelector('video').readyState >= 2 && !document.querySelector('video').seeking
  )
  await app.waitForFunction(() => document.querySelector('#film-line').textContent.includes('radio signal'))
  assert.equal(await app.locator('#film-metric').textContent(), '25.95 billion km from Earth')
  // Check the actual widescreen fit at portrait, landscape and desktop widths.
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [1440, 900],
  ]) {
    await app.setViewportSize({ width, height })
    await app.locator('#film-cue').waitFor({ state: width < height ? 'visible' : 'hidden' })
    const bounds = await app.locator('.reel video').boundingBox()
    assert.ok(Math.abs(bounds.width / bounds.height - 16 / 9) < 0.003)
    for (const selector of ['.film-bar', '.reel video', '.film-foot', '.film-bar .close', '#look-film']) {
      const b = await app.locator(selector).boundingBox()
      assert.ok(
        b.x >= -1 && b.x + b.width <= width + 1 && b.y >= -1 && b.y + b.height <= height + 1,
        selector + ' outside ' + width + 'px'
      )
    }
    await app.screenshot({
      path: folder + '/widescreen-' + width + '.jpg',
      quality: 94,
      type: 'jpeg',
      animations: 'disabled',
    })
  }
  await app.setViewportSize({ width: 390, height: 844 })
  assert.equal(await app.locator('#journey-film').getAttribute('aria-pressed'), 'true')
  const t = await app.locator('video').evaluate((v) => v.currentTime)
  await app.locator('#look-film').tap()
  await app.waitForSelector('#app.touring.paused')
  await at(app, tourPath(route).at(t), 0.004)
  assert.equal(await app.locator('#play-label').innerText(), 'Resume film')
  await app.keyboard.press('ArrowDown')
  await app.locator('#out').tap()
  await at(app, find('heliosphere').z)
  await app.screenshot({ path: folder + '/film-look.jpg', quality: 94, type: 'jpeg' })
  await app.locator('#pause-tour').tap()
  await app.waitForFunction((t) => document.querySelector('video').currentTime > t + 0.1, t)
  const continued = await app.locator('video').evaluate((v) => {
    v.pause()
    return v.currentTime
  })
  assert.ok(continued >= t && continued < t + 3, 'Resumed at ' + continued + ' instead of ' + t)
  console.log('Explored the playing scene and resumed the widescreen soundtrack at the same timestamp')

  await app.setViewportSize({ width: 320, height: 568 })
  for (const [time, text] of [
    [65.5, 'one pixel'],
    [118.5, '34 trillion'],
    [11.5, 'light-seconds'],
  ]) {
    await app.locator('video').evaluate((v, t) => {
      v.currentTime = t
    }, time)
    await app.waitForFunction(
      (expected) =>
        !document.querySelector('video').seeking &&
        document.querySelector('#film-line').textContent.includes(expected),
      text
    )
    const fits = await app.evaluate(() => {
      const video = document.querySelector('video').getBoundingClientRect()
      const line = document.querySelector('#film-line')
      const rect = line.getBoundingClientRect()
      return (
        parseFloat(getComputedStyle(line).fontSize) >= 16 &&
        document.querySelector('#film-metric').getBoundingClientRect().top >= video.bottom &&
        rect.bottom <= document.querySelector('.film-foot').getBoundingClientRect().top &&
        rect.left >= 0 &&
        rect.right <= innerWidth
      )
    })
    assert.ok(fits, 'Reading size and clearance for the cue at ' + time + 's')
  }
  await app.setViewportSize({ width: 390, height: 844 })
  console.log('Phone captions stayed in sync through forward and backward seeks')

  // Check both a real download and an in-page fetch of the media URL.
  const link = app.locator('#film a.save')
  assert.ok(await link.isVisible())
  assert.equal(await link.getAttribute('download'), 'Voyager-Journey.mp4')
  if (!portable) assert.ok((await link.getAttribute('href')).endsWith('assets/journey.mp4'))
  if (!useWebKit) {
    const [download] = await Promise.all([app.waitForEvent('download'), link.tap()])
    assert.equal(download.suggestedFilename(), 'Voyager-Journey.mp4')
    assert.equal(await download.failure(), null)
    assert.ok(
      readFileSync(await download.path()).equals(readFileSync(path.join(site, 'assets/journey.mp4')))
    )
    console.log('Verified native MP4 download')
  }
  const hash = await link.evaluate(async (a) => {
    const data = await fetch(a.href)
    if (!data.ok) throw new Error('Film download failed with status ' + data.status)
    const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer())
    return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
  })
  const expected = createHash('sha256')
    .update(readFileSync(path.join(site, 'assets/journey.mp4')))
    .digest('hex')
  assert.equal(hash, expected)
  for (const flybys of [true, false]) {
    const control = app.locator(flybys ? '#flybys-film' : '#zoom-film')
    await control.tap()
    await app.waitForFunction(
      () =>
        document.querySelector('video').currentTime > 0.06 &&
        document.querySelector('video').readyState >= 2
    )
    assert.equal(await control.getAttribute('aria-pressed'), 'true')
    assert.equal(await link.getAttribute('download'), flybys ? 'Voyager-Flybys.mp4' : 'Voyager-1.mp4')
    assert.equal(
      await app.locator('video').evaluate((v) => v.currentSrc),
      await link.evaluate((a) => a.href)
    )
    await app.locator('video').evaluate((v) => {
      v.textTracks[0].mode = 'hidden'
    })
    await app.waitForFunction(() => document.querySelector('video').textTracks[0].cues?.length === 12)
    const text = await app
      .locator('video')
      .evaluate((v) => Array.from(v.textTracks[0].cues, (c) => c.text).join(' '))
    assert.ok(text.includes(flybys ? 'Jupiter, March' : 'Less than a pixel'))
    assert.ok(await app.locator('#look-film').isHidden())
    assert.ok(await app.locator('#film-cue').isHidden())
    const rect = await app.locator('video').boundingBox()
    assert.ok(Math.abs(rect.width / rect.height - 9 / 16) < 0.003)
    await app.screenshot({
      path: folder + '/film-' + (flybys ? 'flybys' : 'short') + '.jpg',
      quality: 90,
      type: 'jpeg',
    })

    assert.ok(await ambience.evaluate((a) => a.paused))
  }
  await app.locator('#film .close').tap()
  await app.waitForSelector('#film', { state: 'hidden' })
  await app.waitForFunction(() => !document.querySelector('#ambience').paused)
  assert.equal(await app.locator('#sound').getAttribute('aria-pressed'), 'true')
  await app.locator('#sound').tap()
  await app.locator('#watch').tap()
  await app.waitForFunction(
    () =>
      document.querySelector('video').currentTime > 0.05 && document.querySelector('video').duration === 120
  )
  assert.equal(await app.locator('#journey-film').getAttribute('aria-pressed'), 'true')
  await app.locator('#film .close').tap()
  assert.ok(await ambience.evaluate((a) => a.paused))
  assert.equal(await app.locator('#sound').getAttribute('aria-pressed'), 'false')
  await app.close()
  console.log('Passed audio, film decoding, caption loading, seeking and download checksum', summary)
}

try {
  const actions = process.argv.slice(2)
  // The Chromium suite also exercises the CDP gesture driver and GPU loss.
  if (useWebKit && !actions.length) actions.push('flow', 'accessibility', 'mobile', 'small')
  if (!portable && (!actions.length || actions.includes('loading'))) await loading()
  if (!actions.length || actions.includes('link')) await journeyLink()
  if (!actions.length || actions.includes('look')) await lookAround()
  if (actions.includes('gpu')) await accelerated()
  if (actions.includes('tour')) await autoZoom()
  if (!actions.length || actions.includes('accessibility')) await accessibility()
  if (!portable && (!actions.length || actions.includes('daily'))) await dailyDistance()
  if (!actions.length || actions.includes('flow')) await flow()
  if (!actions.length || actions.includes('share')) await share()
  if (!actions.length || actions.includes('touch')) await touch()
  if (!actions.length || actions.includes('movement')) await movement()
  if (!actions.length || actions.includes('spans')) await spans()
  if (!actions.length || actions.includes('media')) await media()
  if (!actions.length || actions.includes('desktop')) {
    const app = await open(1440, 900)
    await screen(app, 'earth')
    await inspect(app, [3, 4, 5, 7, 8], 'wide')
    await app.locator('#mode').click()
    await inspect(app, [0, 1, 2, 3, 4, 5, 6, 7, 8], 'close')
    await app.locator('#mode').click()
    await ruler(app)
    await inspect(app, [0, 1, 2, 3, 4, 5, 6, 7, 8], 'ruler')
    await app.close()
  }
  if (!actions.length || actions.includes('small')) {
    const app = await open(390, 844, { phone: true, fallback: true })
    for (const [width, height] of [
      [390, 844],
      [360, 640],
      [430, 932],
      [768, 1024],
      [1024, 768],
      [720, 380],
      [1280, 720],
      [1920, 1080],
    ]) {
      await app.setViewportSize({ width, height })
      await inspect(app, [0, 3, 8], width + '-')
    }
    await app.close()
  }
  if (!actions.length || actions.includes('compact')) {
    const app = await open(360, 640, { phone: true, fallback: true })
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [412, 915],
      [744, 990],
      [820, 660],
      [1120, 645],
      [1366, 768],
      [844, 390],
      [640, 360],
    ]) {
      await app.setViewportSize({ width, height })
      await inspect(app, [0, 1, 4, 5, 8], 'check' + width + '-')
      await ruler(app)
      await inspect(app, [0, 3, 4, 8], 'measure' + width + '-')
      await app.locator('#mode').tap()
    }
    await app.close()
  }
  if (!actions.length || actions.includes('mobile')) {
    const app = await open(390, 844, { phone: true, fallback: useWebKit })
    await screen(app, 'mobile')
    await app.locator('#probe-tag').tap()
    await app.waitForURL(base + '#voyager')
    await screen(app, 'mobile-probe')
    await app.locator('#mode').tap()
    await screen(app, 'mobile-close')
    await app.locator('#mode').tap()
    await ruler(app)
    await screen(app, 'mobile-measure')
    await app.close()
  }
} finally {
  server?.close()
  await browser.close()
}
assert.equal(errors.length, 0, errors.join('\n'))
