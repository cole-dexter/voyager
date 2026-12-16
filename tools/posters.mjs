// Render transparent fallback portraits directly from the site's 3D engine.
import { openRenderer, writeFrame } from './offline.mjs'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

mkdirSync('dist/assets/posters', { recursive: true })
const { page, browser } = await openRenderer(2048, 1760)
try {
  await page.evaluate(async () => {
    const { Scene } = await import('/dist/app/scene.js')
    const c = document.createElement('canvas')
    c.width = canvas.width
    c.height = canvas.height
    c.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    })
    const render = (window.render = new Scene(c, { capture: true }))
    await render.init()
    await render.rest()
  })
  for (const key of process.argv.length > 2
    ? process.argv.slice(2).map(Number)
    : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const file = '.render/posters/' + key + '.png'
    await writeFrame(
      page,
      (k) => {
        const { gl } = render
        const w = canvas.width,
          h = canvas.height
        render.frame = [w, h]
        render.time = 0
        render.pixel = 1.6
        gl.viewport(0, 0, w, h)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        render.subject(k, { x: w / 2, y: h / 2, r: 504 })
        const data = new Uint8Array(w * h * 4)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data)
        const out = document.createElement('canvas')
        out.width = w
        out.height = h
        const ctx = out.getContext('2d')
        const pic = ctx.createImageData(w, h)
        const u = pic.data
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const i = ((h - 1 - y) * w + x) * 4
            const j = (y * w + x) * 4
            let a = Math.max(...data.subarray(i, i + 4))
            const edge = Math.min(x, w - x - 1, y, h - y - 1)
            if (!a) continue
            u[j] = (255 * data[i]) / a
            u[j + 1] = (255 * data[i + 1]) / a
            u[j + 2] = (255 * data[i + 2]) / a
            u[j + 3] = a * Math.min(1, edge / 65)
          }
        ctx.putImageData(pic, 0, 0)
        return out.toDataURL()
      },
      key,
      file
    )
    execFileSync('magick', [
      file,
      '-quality',
      key === 0 ? '93' : '90',
      '-define',
      'webp:method=5',
      'dist/assets/posters/' + key + '.webp',
    ])
    console.log('Rendered portrait', key)
  }
} finally {
  await browser.close()
}
