import { GALAXY, LY, UNIVERSE, clamp, mix, smooth } from './scales.js'
import { rng, loadImage } from './gpu.js'
import { polar, offset } from './camera.js'
import { billboard, band } from './field.js'

// The web view, software renderer and movie use exactly the same list of
// opaque bodies. Gas and point markers are drawn afterward in screen space.
export function subjects(m, draw) {
  const { z, scale: s, origin, earthR, sol, moon, orbit, galaxy, galAngle, time, m31, angle } = m
  const body = (id, [x, y], r, alpha, options = {}) => {
    if (r < 0.36 || alpha < 0.001 || x < -r * 2 || x > m.w + r * 2 || y < -2 * r || y > m.h + 2 * r) return
    draw(id, { x, y, r, alpha, ...options })
  }
  if (z < 3.5) {
    body(1, moon, 1737 * s, smooth(0.38, 2.3, 1737 * s), { roll: -0.37 + angle * 0.12 })
    body(0, origin, earthR, smooth(0.55, 2, earthR), { orbit })
  }
  if (z > 2.6 && z < 6) body(2, sol, 696340 * s, smooth(0.42, 2, 696340 * s))
  const a = band(z, 11.6, 13.55, 14.79, 15.61)
  const turn = galAngle + Math.PI
  if (a > 0) {
    body(5, galaxy, 0.5 * GALAXY * s, a * (0.43 + 0.55 * smooth(12.73, 13.68, z)), {
      roll: -turn,
      spin: -time * 0.0036 + 0.16,
      tilt: 0.687 + m.tilt * 0.39,
    })
    const b = band(z, 13.23, 14.05, 14.62, 15.49)
    body(5, offset(galaxy, polar(163000 * LY * s, angle + 0.69)), 8300 * LY * s, b * 0.94, {
      roll: 0.98,
      tilt: 0.5,
    })
    body(5, offset(galaxy, polar(202000 * LY * s, angle + 0.97)), 4100 * LY * s, b * 0.94, {
      roll: -0.29,
      tilt: 0.83,
    })
  }
  const b = band(z, 14.57, 15.04, 15.9, 16.66)
  body(6, m31, 110000 * LY * s, b, { roll: 0.53 - angle * 0.28, tilt: 1.14 + m.tilt * 0.23 })
  body(5, offset(origin, polar(2.73e6 * LY * s, angle + 0.21)), 31000 * LY * s, b * 0.94, {
    roll: -0.72,
    tilt: 0.92,
  })
  body(8, origin, UNIVERSE * s * 0.5, smooth(18.22, 19.67, z), {
    orbit: [orbit[0] + 0.29 * z, orbit[1] * 0.36],
    roll: 0.32,
  })
}

export class Backdrop {
  constructor(field, onload) {
    this.field = field
    this.posters = {}
    this.requests = new Map()
    this.onload = onload
    const random = rng(1977)
    this.stars = Array.from({ length: 3000 }, () => [
      random() * 2 - 1,
      random() * 2 - 1,
      random(),
      random() ** 7,
      random(),
    ])
  }
  // High-resolution fallback surfaces are only useful when the GPU cannot
  // draw them. Keep large close-up portraits out of the initial download.
  load(keys = [0, 1, 2, 5, 6, 8]) {
    return Promise.all(
      keys.map((i) => {
        if (!this.requests.has(i)) {
          const task = loadImage(new URL('../assets/posters/' + i + '.webp', import.meta.url))
            .then((image) => {
              this.posters[i] = image
              this.onload?.()
            })
            .catch((error) => console.warn('Could not load portrait ' + i, error))
          this.requests.set(i, task)
        }
        return this.requests.get(i)
      })
    )
  }
  portrait(i) {
    if (!this.requests.has(i)) this.load([i])
    return this.posters[i]
  }
  // Device-pixel coordinates are only needed at the boundary with WebGL.
  gpu(scene, m) {
    const { w, h, z, center, orbit, time } = m
    const factor = scene.canvas.width / w
    const depth = clamp(z * 0.17 + smooth(8, 13, z) * 2.91, 0, 7)
    scene.start({
      time,
      progress: depth,
      focus: center.map((c) => c * factor),
      shift: [0.83 * Math.sin(orbit[0]), orbit[1]],
      pixel: factor * m.ui,
      dim: mix(0.94, 0.18, smooth(11, 14, z)),
      dark: 0.78 * smooth(12.1, 15.8, z),
      stars: 1 - 0.98 * smooth(12, 14, z),
    })
    subjects(m, (id, opts) => {
      scene.subject(id, { ...opts, x: opts.x * factor, y: opts.y * factor, r: opts.r * factor })
    })
  }
  // The no-WebGL path still uses the floating origin, continuous scale and
  // 3D point populations. Only the surfaces use precomputed WebGL portraits.
  canvas(ctx, m, initial, earth, skyOnly = false) {
    const { w, h, z, center, orbit } = m
    const { img, light } = this.field
    const sky = img.sky
    ctx.save()
    ctx.fillStyle = '#040816'
    ctx.fillRect(0, 0, w, h)
    const scale = Math.max(w, h * 1.36)
    const exposure = 1 - smooth(11.3, 15.65, z)
    if (sky && exposure > 0) {
      // Match the atlas's center and pixel aspect to the WebGL sky instead
      // of stretching it when a phone changes orientation.
      const depth = clamp(z * 0.17 + smooth(8, 13, z) * 2.91, 0, 7)
      const dim = scale / (2 * (0.348 + 0.017 * Math.sin(depth * 2.2)))
      const height = (dim * sky.height) / sky.width
      const tx = 0.455 + 0.073 * Math.sin(depth * 0.75 - 1.27) + 0.01 * Math.sin(orbit[0])
      const ty = 0.481 + 0.063 * Math.cos(depth * 0.55 + 0.85) + 0.012 * orbit[1]
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.52 * exposure
      ctx.drawImage(sky, 0.5 * w - dim * tx, 0.5 * h - height * ty, dim, height)
    }
    if (exposure > 0) {
      light.begin(ctx, m)
      for (const [x, y, d, f, tint] of this.stars) {
        const t = (d + 0.032 * z) % 1,
          r = scale * (1.37 - t * 0.71)
        const dx = center[0] + x * r + Math.sin(orbit[0]) * t * 15,
          dy = center[1] + y * r
        if (dx < 0 || dx > w || dy < 0 || dy > h) continue
        const size = (1.38 + f * 2.31) * m.ui
        light.add(
          dx,
          dy,
          size / 2,
          tint < 0.7 ? 0 : 1,
          band(t, 0, 0.09, 0.89, 1) * exposure * (0.27 + 0.67 * f)
        )
      }
      ctx.globalCompositeOperation = 'lighter'
      light.show(ctx, m)
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    if (!skyOnly) this.subjects(ctx, m, initial, earth)
    ctx.restore()
  }
  subjects(ctx, m, initial, earth) {
    subjects(m, (id, { x, y, r, alpha, roll }) => {
      if (id === 0 && earth) return billboard(ctx, earth, [x, y], r / 0.63, alpha)
      const pic = this.portrait(id) || (id === 0 && initial?.naturalWidth ? initial : null)
      if (!pic) return
      const rotation =
        id === 5 ? -roll - 0.285 : id === 6 ? -roll + 0.445 : id === 0 ? m.orbit[0] * 0.16 : 0
      billboard(ctx, pic, [x, y], (r * 1024) / 504, alpha, rotation, 1760 / 2048)
    })
  }
}
