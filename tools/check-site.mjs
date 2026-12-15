/**
 * Offline browser regression checks. Only checked-in files are served by the
 * route handler, and all assets are isolated from the network.
 */
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const { chromium, webkit } = createRequire(import.meta.url)('playwright')
const useWebKit = process.env.BROWSER_ENGINE === 'webkit'
const portable = process.env.PORTABLE
const base = 'https://app.invalid/'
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
const folder = (useWebKit ? '.render/wpe' : '.render/screens') + (portable ? '-portable' : '')
mkdirSync(folder, { recursive: true })
const errors = []
async function open(width, height, { fallback = false, motion = false, hash = '', phone = false } = {}) {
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
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type()) && !m.text().includes('GPU stall'))
      console.log(m.text().slice(0, 200))
  })
  if (portable && !useWebKit) await page.context().setOffline(true)
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.protocol === 'blob:' && url.origin === 'https://app.invalid') return route.continue()
    if (portable) {
      // Fulfill only the main document, including reloads. A dependency on
      // any other asset or network request fails the standalone test.
      if (url.href.split('#')[0] === base && route.request().isNavigationRequest())
        return route.fulfill({ path: portable, contentType: 'text/html; charset=utf-8' })
      errors.push('External request ' + url.href.slice(0, 150))
      return route.abort()
    }
    if (url.hostname !== 'app.invalid') return route.abort()
    const file = path.join(site, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname))
    if (!file.startsWith(site) || !existsSync(file)) {
      errors.push(url.pathname)
      return route.fulfill({ status: 404 })
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '')
    if (range && /\.(mp4|mp3)$/.test(file)) {
      const data = readFileSync(file)
      const from = Number(range[1]),
        to = Math.min(Number(range[2]) || data.length - 1, data.length - 1)
      return route.fulfill({
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes ' + from + '-' + to + '/' + data.length,
        },
        body: data.subarray(from, to + 1),
        contentType: file.endsWith('.mp4') ? 'video/mp4' : 'audio/mpeg',
      })
    }
    return route.fulfill({ path: file })
  })
  await page.goto(base + hash)
  await page.waitForSelector(fallback ? '#app.fallback' : '#app.ready')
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
      '#home',
      '#tour',
      '#span',
      '#ratio',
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
      ['#watch', '#guide'],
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

async function flow() {
  const page = await open(1280, 800, { fallback: true })
  const step = async (expected) => {
    await page.waitForFunction(
      (state) => Math.abs(document.querySelector('#slider').valueAsNumber - state) < 0.0011,
      expected
    )
  }
  const press = async (key, want) => {
    await page.keyboard.press(key)
    await step(want)
  }
  await page.locator('#probe-tag').click()
  await step(3)
  await page.waitForURL(base + '#voyager')
  assert.match(await page.locator('#value').innerText(), /billion km/)
  await page.locator('#in').click()
  await step(2)
  await page.locator('#out').click()
  await step(3)
  await press('End', 8)
  assert.ok(await page.locator('#out').isDisabled())
  await press('Home', 0)
  await press('ArrowRight', 1)
  await press('ArrowUp', 0)
  await page.mouse.move(901, 474)
  await page.mouse.wheel(0, 100)
  await step(1)
  await page.mouse.wheel(0, -100)
  await step(0)
  const bar = await page.locator('#slider').boundingBox()
  const theX = (n) => bar.x + (bar.width * n) / 8
  const y = bar.y + bar.height / 2
  await page.mouse.click(theX(3), y)
  await step(3)
  await page.locator('.stop-button').nth(5).locator('span').click()
  await step(5)
  await page.mouse.move(theX(5), y)
  await page.mouse.down()
  await page.mouse.move(theX(2.8), y, { steps: 9 })
  assert.match(await page.locator('#measure-name').textContent(), /zoom span/)
  await page.mouse.up()
  await step(3)
  await page.locator('#mode').click()
  await page.waitForURL(base + '#scale/voyager')
  await page.waitForFunction(
    () => document.querySelector('#measure-title').textContent === 'Earth to Voyager 1'
  )
  await page.mouse.click(theX(4.28), y)
  await page.waitForFunction(() => location.hash.startsWith('#scale/4.2'))
  const part = await page.locator('#slider').inputValue()
  await page.reload()
  await page.waitForSelector('#app.scale.fallback')
  assert.equal(await page.locator('#slider').inputValue(), part)
  await press('Home', 0)
  assert.ok(await page.locator('#in').isDisabled())
  await page.locator('#tour').click()
  await page.waitForFunction(() => document.querySelector('#slider').valueAsNumber > 0.03)
  await page.locator('#tour').click()
  const paused = await page.locator('#slider').inputValue()
  assert.equal(await page.locator('#tour').getAttribute('aria-pressed'), 'false')
  await page.evaluate(() => new Promise((r) => setTimeout(r, 220)))
  assert.equal(await page.locator('#slider').inputValue(), paused)
  await page.mouse.click(theX(7.78), y)
  await page.locator('#tour').click()
  await step(8)
  await page.waitForSelector('#tour[aria-pressed=false]')
  assert.equal(await page.locator('#tour').innerText(), 'Replay zoom')
  assert.ok(await page.locator('#out').isDisabled())
  await page.locator('#tour').click()
  await step(0)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#mode').getAttribute('aria-pressed'), 'false')
  await page.getByRole('button', { name: 'About this journey' }).click()
  await page.locator('#details summary').last().click()
  assert.ok((await page.locator('#credits a').count()) >= 12)
  assert.match(await page.locator('#signal').textContent(), /Horizons/)
  await screen(page, 'info')
  await page.keyboard.press('Escape')
  assert.ok(!(await page.locator('#details').isVisible()))
  await page.close()
  console.log('Passed pointer, keyboard, wheel, timeline, auto zoom, deep links and notes')
}

async function touch() {
  const page = await open(390, 844, { fallback: true, phone: true })
  const dev = await page.context().newCDPSession(page)
  const send = (type, points) =>
    dev.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  await send('touchStart', [[195, 460]])
  await send('touchMove', [[191, 332]])
  await send('touchMove', [[189, 189]])
  await send('touchEnd', [])
  await page.waitForURL(base + '#moon')
  await page.locator('#mode').tap()
  await send('touchStart', [
    [45, 395],
    [345, 395],
  ])
  await send('touchMove', [
    [131, 395],
    [259, 395],
  ])
  await send('touchEnd', [])
  await page.waitForFunction(() => location.hash.startsWith('#scale/1.7'))
  await send('touchStart', [
    [131, 395],
    [259, 395],
  ])
  await send('touchMove', [
    [45, 395],
    [345, 395],
  ])
  await send('touchEnd', [])
  await page.waitForURL(base + '#scale/moon')
  await page.locator('#home').tap()
  assert.equal(await page.locator('#slider').inputValue(), '0')
  const bar = await page.locator('#slider').boundingBox()
  const tick = (i) => [bar.x + (bar.width * i) / 8, bar.y + bar.height / 2]
  await page.touchscreen.tap(...tick(3))
  await page.waitForURL(base + '#voyager')
  await send('touchStart', [tick(3)])
  for (const n of [3.7, 4.45, 5.4, 6.1, 7.1, 7.94]) await send('touchMove', [tick(n)])
  await send('touchEnd', [])
  await page.waitForURL(base + '#universe')
  await page.locator('#about').tap()
  await screen(page, 'mobile-notes')
  await page.locator('#details summary').last().tap()
  await page.locator('#credits p').last().scrollIntoViewIfNeeded()
  await screen(page, 'mobile-credits')
  await page.locator('#details .close').tap()
  await page.waitForSelector('#details', { state: 'hidden' })
  await page.close()
  console.log('Passed swipe, two-finger pinch in both directions and touch timeline travel')
}

async function movement() {
  const page = await open(1170, 760, { motion: true })
  const frame = async () => page.screenshot({ clip: { x: 674, y: 239, width: 210, height: 214 } })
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
      performance.getEntriesByType('resource').some((e) => e.name.endsWith('voyager.mp4'))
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
  await page.getByRole('button', { name: 'Go to Observable Universe' }).locator('span').click()
  await page.waitForURL(base + '#universe')
  await page.locator('#mode').click()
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
      await page.waitForFunction((p) => document.querySelector('#slider').valueAsNumber === p, value)
      await screen(page, 'span' + width + '-' + value)
    }
  }
  await page.close()
}

// This is a real-time run. It also covers the final transition into Replay.
async function autoZoom() {
  const app = await open(390, 844, { phone: true, fallback: true, hash: '#scale/earth' })
  const names = [
    'earth',
    'moon',
    'sun',
    'voyager',
    'proxima',
    'milky-way',
    'andromeda',
    'cosmic-web',
    'universe',
  ]
  await app.locator('#tour').tap()
  for (const [i, name] of names.entries()) {
    await app.waitForURL(base + '#scale/' + name)
    assert.equal(await app.locator('#slider').inputValue(), String(i))
    const title = await app.locator('#measure-title').textContent()
    assert.notEqual(title, 'Ruler span')
    console.log('Measured', title, await app.locator('#span').textContent())
  }
  await app.waitForSelector('#tour[aria-pressed=false]')
  assert.equal(await app.locator('#tour').innerText(), 'Replay zoom')
  assert.ok(await app.locator('#out').isDisabled())
  await app.close()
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
    if (violations.length) errors.push(state + ' accessibility ' + JSON.stringify(violations))
    console.log('Accessibility', state, violations.length, 'violations')
  }
  await check('Earth')
  await app.locator('#probe-tag').click()
  await app.locator('#mode').click()
  await check('Ruler')
  await app.setViewportSize({ width: 360, height: 640 })
  await app.locator('#mode').click()
  await check('Mobile')
  await app.locator('#about').click()
  await app.locator('#details summary').last().click()
  await check('Field notes')
  await app.close()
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
  assert.ok(await ambience.evaluate((a) => a.paused))
  assert.ok(await app.locator('#film-status').isHidden())
  const summary = await app.locator('video').evaluate((video) => {
    video.pause()
    video.textTracks[0].mode = 'hidden'
    return [video.duration, video.videoWidth, video.videoHeight]
  })
  assert.ok(Math.abs(summary[0] - 36) < 0.05)
  assert.equal(summary[1] / summary[2], 9 / 16)
  await app.waitForFunction(() => document.querySelector('video').textTracks[0].cues?.length === 12)
  await app.locator('video').evaluate((video) => {
    video.currentTime = 10.45
  })
  await app.waitForFunction(
    () => document.querySelector('video').readyState >= 2 && !document.querySelector('video').seeking
  )
  await screen(app, 'playing')
  // Chromium's native download manager skips page routing, so a download
  // from app.invalid cannot resolve its hostname. Read the real anchor URL
  // through this page and compare the entire response with the packaged MP4.
  const link = app.locator('#film a.save')
  assert.ok(await link.isVisible())
  assert.equal(await link.getAttribute('download'), 'Voyager-1.mp4')
  if (portable) {
    const [download] = await Promise.all([app.waitForEvent('download'), link.tap()])
    assert.equal(download.suggestedFilename(), 'Voyager-1.mp4')
    assert.equal(await download.failure(), null)
    assert.ok(
      readFileSync(await download.path()).equals(readFileSync(path.join(site, 'assets/voyager.mp4')))
    )
    console.log('Verified native offline MP4 download')
  } else assert.equal(await link.getAttribute('href'), 'assets/voyager.mp4')
  const hash = await link.evaluate(async (a) => {
    const data = await fetch(a.href)
    if (!data.ok) throw new Error('Film download failed with status ' + data.status)
    const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer())
    return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
  })
  const expected = createHash('sha256')
    .update(readFileSync(path.join(site, 'assets/voyager.mp4')))
    .digest('hex')
  assert.equal(hash, expected)
  await app.locator('#film .close').tap()
  await app.waitForSelector('#film', { state: 'hidden' })
  await app.waitForFunction(() => !document.querySelector('#ambience').paused)
  assert.equal(await app.locator('#sound').getAttribute('aria-pressed'), 'true')
  await app.locator('#sound').tap()
  assert.ok(await ambience.evaluate((a) => a.paused))
  assert.equal(await app.locator('#sound').getAttribute('aria-pressed'), 'false')
  await app.close()
  console.log('Passed audio, film decoding, caption loading, seeking and download checksum', summary)
}

try {
  const actions = process.argv.slice(2)
  // The Chromium suite also exercises the CDP gesture driver and GPU loss.
  if (useWebKit && !actions.length) actions.push('flow', 'accessibility', 'mobile', 'small')
  if (actions.includes('tour')) await autoZoom()
  if (!actions.length || actions.includes('accessibility')) await accessibility()
  if (!actions.length || actions.includes('flow')) await flow()
  if (!actions.length || actions.includes('touch')) await touch()
  if (!actions.length || actions.includes('movement')) await movement()
  if (!actions.length || actions.includes('spans')) await spans()
  if (!actions.length || actions.includes('media')) await media()
  if (!actions.length || actions.includes('desktop')) {
    const app = await open(1440, 900)
    await screen(app, 'earth')
    await inspect(app, [3, 4, 5, 7, 8], 'wide')
    await app.locator('#mode').click()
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
      await app.locator('#mode').tap()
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
    await screen(app, 'mobile-measure')
    await app.close()
  }
} finally {
  await browser.close()
}
assert.equal(errors.length, 0, errors.join('\n'))
