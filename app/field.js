// Local coordinates in each population's own units. We project from 3D
// before sampling sub-pixel star profiles, including on Canvas-only devices.
import { AU, LY, clamp, mix, smooth } from './scales.js'
import { LightLayer, PointBuffer } from './light-layer.js'
import { rng, loadImage } from './gpu.js'
import { offset, polar } from './camera.js'

export const TAU = Math.PI * 2
export const band = (z, a, b, c, d) => smooth(a, b, z) * (1 - smooth(c, d, z))
const url = (name) => new URL('../assets/' + name, import.meta.url)
const imageNames = ['wind0', 'wind1', 'bubble0', 'bubble1', 'dust', 'web0', 'web1', 'web2']
export const ice = '#91caff',
  fire = '#ffc07c',
  pale = '#ebf3ff',
  ember = '#ff845d'
const colors = [ice, pale, fire, ember, '#afa8ff', '#76e2dd']

function tile(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return c.getContext('2d', { willReadFrequently: true })
}
function light(color, sharp) {
  const s = sharp ? 64 : 256
  const ctx = tile(s),
    k = s / 2
  const g = ctx.createRadialGradient(k, k, 0, k, k, k)
  for (const [stop, alpha] of sharp
    ? [
        [0, 'ff'],
        [0.19, 'ff'],
        [0.37, 'b6'],
        [0.56, '4a'],
        [1, '00'],
      ]
    : [
        [0, 'ff'],
        [0.015, 'fb'],
        [0.045, 'bc'],
        [0.09, '7c'],
        [0.19, '40'],
        [0.45, '13'],
        [0.74, '05'],
        [1, '00'],
      ]) {
    g.addColorStop(stop, color + alpha)
  }
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
  return ctx.canvas
}

// Lensed background sources for the model cluster. Trace each observer ray
// through a singular isothermal sphere, in units of the Einstein radius.
function lens() {
  const n = 512,
    ctx = tile(n),
    data = ctx.createImageData(n, n)
  const sources = [
    [0.013, -0.127, 0.04, 0.023],
    [0.31, 0.11, 0.042, 0.06],
    [-0.23, 0.24, 0.029, 0.061],
    [-0.53, -0.18, 0.068, 0.02],
  ]
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n - 0.5) * 3.8,
        v = (y / n - 0.5) * 3.8
      const d = Math.hypot(u, v) + 0.0001,
        k = 1 - 1 / d
      const px = u * k - 0.069 * u,
        py = v * k + 0.069 * v
      const j = (x + n * y) * 4
      let l = 0
      for (const [a, b, c, e] of sources) {
        const r = ((px - a) / c) ** 2 + ((py - b) / e) ** 2
        if (r < 75) l += Math.exp(-r * 0.62) + 0.27 * Math.exp(-r * 0.068)
      }
      data.data.set([112, 182, 255, Math.min(255, l * 205)], j)
    }
  ctx.putImageData(data, 0, 0)
  return ctx.canvas
}

export function billboard(ctx, image, point, r, alpha, angle = 0, ratio = 1) {
  if (!image || r < 0.45 || alpha <= 0.002) return
  ctx.save()
  ctx.globalAlpha = clamp(alpha)
  ctx.translate(point[0], point[1])
  if (angle) ctx.rotate(angle)
  ctx.drawImage(image, -r, -r * ratio, 2 * r, 2 * r * ratio)
  ctx.restore()
}

function randomSet(seed, count, fn) {
  const rnd = rng(seed)
  const out = []
  for (let i = 0; i < count; i++) fn(out, rnd, i)
  return Float32Array.from(out)
}
function ring(seed, count, inner, outer, thickness) {
  return randomSet(seed, count, (arr, rnd) => {
    const a = rnd() * TAU
    const r = mix(inner, outer, rnd())
    const h = (rnd() + rnd() + rnd() - 1.5) * thickness * r
    arr.push(Math.cos(a) * r, Math.sin(a) * r, h, rnd() ** 4, rnd())
  })
}
function shell(seed, count, inner, outer, thickness) {
  return randomSet(seed, count, (arr, rnd) => {
    const a = rnd() * TAU
    const r = inner * (outer / inner) ** rnd()
    const v = rnd() * 2 - 1
    const f = r * Math.sqrt(1 - v * v)
    arr.push(Math.cos(a) * f, Math.sin(a) * f, r * v * thickness, rnd() ** 6, rnd())
  })
}
function galaxyField() {
  const rnd = rng(92121),
    out = []
  const gaussian = () => rnd() + rnd() + rnd() - 1.5
  for (let group = 0; group < 360; group++) {
    const a = rnd() * TAU,
      r = 1.85 * 80 ** rnd(),
      h = (rnd() - 0.5) * 0.64
    const count = group === 0 ? 760 : 5 + Math.floor(42 * rnd() ** 1.7)
    for (let i = 0; i < count; i++) {
      const t = group === 0 ? 2.9 : Math.min(0.88 * r, 5)
      const dx = gaussian() * t,
        dy = gaussian() * t,
        dz = gaussian() * t
      const x = group === 0 ? dx : Math.cos(a) * r + dx
      const y = group === 0 ? dy : Math.sin(a) * r + dy
      // The Local Group includes many small satellites. Gradually approach
      // cluster sizes instead of removing galaxies within a chosen radius.
      const size = group ? smooth(0.4, 5.1, Math.hypot(x, y)) : 1
      const radius = mix(0.002, 0.007, size) + mix(0.008, 0.078, size) * rnd() ** 3
      out.push(x, y, dz + h * r, radius, rnd(), rnd(), rnd(), +(group === 0))
    }
  }
  return Float32Array.from(out)
}

export class Field {
  constructor() {
    this.img = {}
    this.cpu = this.light = new LightLayer(colors)
    this.cpu.picture = billboard
    this.sparks = colors.map((color) => light(color, true))
    this.halos = colors.map((color) => light(color, false))
    this.belt = ring(77, 1850, 2.07, 3.32, 0.105)
    this.kuiper = ring(79, 3300, 30, 50, 0.189)
    this.inner = shell(111, 5000, 2000, 18000, 0.28)
    this.outer = shell(137, 8200, 12500, 99000, 1)
    this.disc = shell(38, 12500, 62, 39000, 0.51)
    this.galaxies = galaxyField()
    this.distant = randomSet(4719, 3200, (a, rnd) => {
      const depth = 2 * 140 ** rnd()
      a.push((rnd() - 0.5) * 2 * depth, (rnd() - 0.5) * 2 * depth, depth, rnd() ** 3, rnd())
    })
  }
  attach(gl) {
    this.gpu = new PointBuffer(gl, colors)
  }
  async load() {
    await Promise.all([
      ...imageNames.map(
        async (key) => (this.img[key] = await loadImage(url('images/' + key + '.webp'), 'low'))
      ),
      ...['sky', 'spiral'].map(
        async (key) => (this.img[key] = await loadImage(url('images/compact/' + key + '.jpg')))
      ),
      this.loadStars(),
    ])
    this.img.lens = lens()
    const photo = this.img.spiral
    const ctx = tile(256)
    ctx.drawImage(photo, 0, 0, 256, 256)
    const map = ctx.getImageData(0, 0, 256, 256)
    for (let i = 0; i < map.data.length; i += 4) {
      const r = Math.hypot(((i / 4) % 256) - 128, Math.floor(i / 1024) - 128)
      map.data[i + 3] = 255 * (1 - smooth(92, 126, r))
    }
    ctx.putImageData(map, 0, 0)
    this.img.mini = ctx.canvas
  }
  async loadStars() {
    const response = await fetch(url('models/near.bin'))
    if (!response.ok) throw new Error('Stellar catalog unavailable')
    const data = new DataView(await response.arrayBuffer())
    const stars = []
    // The first entry is Proxima, drawn separately at full precision.
    for (let i = 8; i < data.byteLength; i += 8) {
      stars.push(
        data.getInt16(i, true) / 400,
        data.getInt16(i + 2, true) / 400,
        data.getInt16(i + 4, true) / 400,
        0.06 + 1.36 * (data.getUint8(i + 7) / 255) ** 2,
        data.getUint8(i + 6) / 255
      )
    }
    this.near = Float32Array.from(stars)
  }
  // Additive-light layers at different depths. The shell remains centered
  // on its parent as the camera passes beyond the next layer.
  cloud(ctx, m, key, center, r, alpha, turn = 0, strength = 0.06) {
    if (alpha <= 0.001) return
    for (let j = 0; j < 2; j++) {
      const side = 2 * j - 1,
        angle = side * strength * (m.tilt + 0.3 * Math.sin(0.5 * m.z))
      const p = offset(center, polar(r * angle, turn))
      this.light.picture(ctx, this.img[key + j], p, r * 1.43 * (1 + side * strength), alpha, turn + angle)
    }
  }
  project(ctx, m, points, base, scale, alpha, mode) {
    if (alpha < 0.003 || !points) return
    const { w, h, angle, ui, tilt, ref, time } = m
    const debris = mode === 'belt',
      stars = mode === 'stars',
      solar = mode === 'oort' || debris
    const ax = solar ? m.axisX : polar(1, angle - 0.073)
    const a = angle - 0.073
    const yaw = tilt + 0.104 * Math.sin(m.z * 1.7)
    const ay = solar ? m.axisY : polar(Math.cos(yaw), a + TAU / 4)
    const az = solar ? m.solar([0, 0, 1]) : polar(Math.sin(yaw), a + TAU / 4)
    const far = 1.95 * ref
    const xs = ax[0],
      ys = ax[1],
      xt = ay[0],
      yt = ay[1],
      xu = az[0],
      yu = az[1]
    const speed = solar ? 0 : 0.15,
      sx = base[0],
      sy = base[1]
    const ratio = (scale * speed) / ref
    const light = this.light
    for (let j = 0; j < points.length; j += 5) {
      const u = points[j],
        v = points[j + 1],
        q = points[j + 2]
      const depth = q * ratio
      const k = scale / (1 + depth)
      if (k <= 0 || Math.abs(depth) > 1.3) continue
      const x = sx + (xs * u + xt * v + xu * q) * k
      if (x < -6 || x > w + 6) continue
      const y = sy + (ys * u + yt * v + yu * q) * k
      if (y < -6 || y > h + 6) continue
      const farEdge = (Math.max(Math.abs(u), Math.abs(v), Math.abs(q)) * scale) / far
      const b = points[j + 3],
        c = points[j + 4]
      const rel = farEdge * 1.95
      const radius = Math.hypot(x - sx, y - sy) / ref
      const gain =
        alpha *
        (1 - smooth(0.68, 1.33, farEdge)) *
        smooth(0.0, 0.085, rel) *
        (stars ? 0.14 + 0.86 * smooth(0.028, 0.27, radius) : 1)
      const col = stars
        ? c < 0.19
          ? 0
          : c < 0.58
            ? 1
            : 2
        : debris
          ? c > 0.64
            ? 2
            : 1
          : c > 0.88
            ? 2
            : c > 0.56
              ? 1
              : 0
      if (gain <= 0.005) continue
      const glint = stars ? 0.93 + 0.07 * Math.sin(c * 149 + time * 1.18) : 1
      const size =
        (stars ? 1.29 + b * 2.58 : debris ? 1.16 + b * 1.68 : 1.65 + b * 2.03) *
        ui *
        clamp(0.47 + 1.12 * Math.sqrt(rel), 0.49, 2.2)
      const power = clamp(gain * (stars ? 0.38 + 0.56 * b : 0.52 + 0.48 * b) * glint)
      if (stars && b > 0.49) {
        const radius = size * (1.97 + 2.83 * b)
        light.add(x, y, radius, col, power * 0.46, true)
      }
      light.add(x, y, size * 0.5, col, power)
    }
    ctx.globalAlpha = 1
  }
  // A more distant population remains visible behind the Local Group.
  // Perspective compresses its depth. It has a slower apparent angular
  // motion than the nearby galaxies, even when panning back toward home.
  background(ctx, m) {
    const {
      z,
      scale,
      ui,
      angle,
      ref,
      w,
      h,
      tilt,
      origin: [cx, cy],
    } = m
    const opacity = band(z, 12.64, 13.86, 15.91, 17.21)
    if (!opacity) return
    const unit = scale * 1e6 * LY
    const points = this.distant,
      c = Math.cos(angle),
      s = Math.sin(angle)
    for (let i = 0; i < points.length; i += 5) {
      const u = points[i] + tilt * 0.32 * points[i + 2],
        v = points[i + 1],
        depth = (points[i + 2] * unit) / ref
      const k = unit / (1 + 0.51 * depth)
      const x = cx + (u * c - v * s) * k,
        y = cy + (u * s + v * c) * k
      if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue
      const light = points[i + 3],
        tone = points[i + 4]
      const a = opacity * (0.19 + 0.49 * light) * smooth(0.37, 1.72, depth)
      if (a < 0.004) continue
      const r = ui * (0.78 + 1.54 * light) * (0.93 + 0.71 / (1 + depth * 0.24))
      const tint = tone < 0.32 ? 0 : tone < 0.61 ? 1 : 2
      this.light.add(x, y, r, tint, a, false, 0.74)
      if (light > 0.69) this.light.add(x, y, 5 * r, tint, 0.46 * a, true)
    }
    ctx.globalAlpha = 1
  }
  cluster(ctx, m) {
    const { z, w, h, ui, ref, scale, virgo, origin, angle, tilt } = m
    const a = band(z, 14.03, 15.53, 17.15, 17.81)
    if (!a) return
    const points = this.galaxies,
      unit = scale * 1e6 * LY
    const c = Math.cos(angle),
      s = Math.sin(angle)
    for (let i = 0; i < points.length; i += 8) {
      const [cx, cy] = points[i + 7] ? virgo : origin
      const depth = (points[i + 2] * unit) / ref
      if (Math.abs(depth) > 1.65) continue
      const k = unit / (1 + 0.14 * depth)
      const u = points[i] + points[i + 2] * 0.42 * tilt,
        v = points[i + 1]
      const x = cx + (u * c - v * s) * k,
        y = cy + (u * s + v * c) * k
      const size = points[i + 3] * k,
        rad = Math.max(ui * 1.5, size)
      if (x < -rad || x > w + rad || y < -rad || y > h + rad) continue
      const gain =
        a *
        (1 - smooth(0.7, 1.65, Math.abs(depth))) *
        clamp(0.13 + size / (3 * ui), 0.14, 0.89) *
        (0.23 + 0.77 * smooth(0.004, 0.16, Math.hypot(x - cx, y - cy) / ref))
      const tint = points[i + 4] < 0.45 ? 0 : 2
      const radius = rad * 2.38
      if (rad > ui * 11) this.light.picture(ctx, this.halos[tint], [x, y], radius, gain)
      else this.light.add(x, y, radius, tint, gain, true)
      const detail = this.img.mini && points[i + 5] > 0.24 ? smooth(3.5, 6.1, size / ui) : 0
      if (detail)
        this.light.picture(
          ctx,
          this.img.mini,
          [x, y],
          size,
          gain * 0.93 * detail,
          points[i + 6] * TAU + angle,
          0.18 + points[i + 5] * 0.8
        )
      if (detail < 1) {
        this.light.add(x, y, rad, tint, 0.8 * gain * (1 - detail), false, 0.8)
      }
    }
    ctx.globalAlpha = 1
    const b = band(z, 16.28, 16.61, 16.97, 17.35)
    if (b) {
      const point = offset(virgo, polar(1.62 * unit, angle + 1))
      const r = unit * 4.6
      this.light.picture(ctx, this.img.lens, point, r, b * 0.86, angle)
      this.light.picture(ctx, this.halos[2], point, r * 0.86, b)
      this.light.picture(ctx, this.halos[1], point, r * 0.21, b * 0.84)
    }
  }
  draw(ctx, m) {
    const { z, scale, origin, sol, angle, tilt } = m
    const au = scale * AU,
      ly = scale * LY
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const exposure = z > 4.15 && z < 17.81
    if (exposure || this.light === this.gpu) this.light.begin(ctx, m)
    this.project(ctx, m, this.belt, sol, au, band(z, 4.15, 4.61, 5.16, 5.88) * 0.74, 'belt')
    this.project(ctx, m, this.kuiper, sol, au, band(z, 5.17, 5.68, 6.21, 6.98) * 0.65, 'belt')
    this.cloud(ctx, m, 'wind', sol, 121.6 * au, band(z, 5.29, 6.2, 6.65, 7.9) * 0.62, angle * 0.52)
    this.project(ctx, m, this.inner, sol, au, band(z, 6.98, 7.68, 8.61, 9.47) * 0.92, 'oort')
    this.project(ctx, m, this.outer, sol, au, band(z, 7.81, 8.64, 9.28, 10.15) * 0.89, 'oort')
    if (z > 6.5 && z < 13.65) {
      this.light.picture(
        ctx,
        this.img.dust,
        sol,
        26500 * au,
        band(z, 6.52, 7.62, 8.04, 9.12) * 0.26,
        angle + 0.97,
        0.63
      )
      this.light.picture(
        ctx,
        this.img.dust,
        origin,
        3.45 * ly,
        band(z, 8, 8.89, 9.41, 10.2) * 0.26,
        angle + 0.32
      )
      this.light.picture(
        ctx,
        this.img.dust,
        origin,
        149 * ly,
        band(z, 9.31, 10.52, 10.93, 11.84) * 0.31,
        angle - 1.03
      )
      this.cloud(
        ctx,
        m,
        'bubble',
        origin,
        500 * ly,
        band(z, 10.51, 11.67, 12.12, 12.8) * 0.48,
        angle - 0.65,
        0.094
      )
      this.light.picture(
        ctx,
        this.img.dust,
        origin,
        8940 * ly,
        band(z, 11.51, 12.66, 13.12, 13.65) * 0.5,
        angle + 0.72
      )
    }
    this.project(ctx, m, this.near, origin, ly, band(z, 8.74, 9.79, 10.72, 11.45), 'stars')
    this.project(ctx, m, this.disc, origin, ly, band(z, 10.24, 11.16, 13.1, 13.95), 'stars')
    this.background(ctx, m)
    const local = band(z, 12.96, 14.04, 15.7, 16.76)
    if (local) {
      this.light.picture(ctx, this.img.dust, m.galaxy, 1.8e6 * ly, local * 0.096, angle - 0.38, 0.76)
      this.light.picture(ctx, this.img.dust, origin, 9.3e6 * ly, local * 0.087, angle + 1.92)
    }
    this.cluster(ctx, m)
    if (exposure) this.light.show(ctx, m)
    for (const [j, size] of [840e6, 4.9e9, 25e9].entries()) {
      const r = size * 0.5 * ly
      const u = Math.log10(m.span / (size * LY))
      const a = band(u, -1.71, -0.43, -0.12, 0.87)
      if (a > 0)
        this.light.picture(
          ctx,
          this.img['web' + j],
          origin,
          r,
          a * (j === 0 ? 0.87 : 0.68),
          angle + j * 2.94 + tilt * 0.25
        )
    }
    ctx.restore()
  }
}
