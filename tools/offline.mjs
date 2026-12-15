// The film renderer uses an isolated, deterministic asset set. All requests
// come from the checkout; no network connection or local server is needed.
import { createRequire } from 'node:module'
import { existsSync, promises as fs } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')
const project = fileURLToPath(new URL('../', import.meta.url))

export async function openRenderer(w, h) {
  const executablePath =
    process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage',
    ],
  })
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.on('pageerror', (err) => console.error('Render error:', err))
  page.on('console', (msg) => {
    if (!msg.text().includes('GPU stall')) console.log('Render:', msg.text())
  })
  await page.route('**/*', async (route) => {
    const target = new URL(route.request().url())
    if (target.hostname !== 'render.invalid') return route.abort()
    if (target.pathname === '/stage')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><canvas></canvas>',
      })
    const file = path.join(project, decodeURIComponent(target.pathname))
    if (!file.startsWith(project) || !existsSync(file)) return route.fulfill({ status: 404 })
    return route.fulfill({ path: file })
  })
  try {
    await page.goto('https://render.invalid/stage')
    await page.evaluate(
      async ({ w, h }) => {
        const canvas = (window.canvas = document.querySelector('canvas'))
        canvas.width = w
        canvas.height = h
        const { Scene, portrait } = await import('/dist/app/scene.js')
        const scene = (window.scene = new Scene(canvas, { capture: true }))
        window.portrait = portrait
        await scene.init()
        await scene.rest()
      },
      { w, h }
    )
    return { page, browser }
  } catch (e) {
    await browser.close()
    throw e
  }
}

export async function writeFrame(page, expression, props, name) {
  const uri = await page.evaluate(expression, props)
  if (!/^data:image\/(?:png|jpeg);base64,/.test(uri)) throw new Error('The renderer returned no image')
  const file = path.resolve(name)
  await fs.mkdir(path.dirname(file), { recursive: true })
  // A stopped job should never leave a half-written image for --resume.
  const temp = file + '.' + process.pid + '.part'
  await fs.writeFile(temp, Buffer.from(uri.split(',')[1], 'base64'))
  await fs.rename(temp, file)
}
