import { AU, C, EARTH, LY, MOON, clamp, mix, smooth } from './scales.js'
import { dist, names, offset, polar } from './camera.js'
import { TAU, band, billboard, ice, fire, pale, ember } from './field.js'
import { GEO, ISS } from './journey.js'

const dim = '#bbcfe9'
const worldColor = [dim, '#ffd194', ice, '#ff9467', '#ffd7ad', '#ffe8af', '#9de2ed', '#87b3ff']
const seconds = [1, 10, 60, 600, 3600, 86400]
const units = [
  '1 light-second',
  '10 light-seconds',
  '1 light-minute',
  '10 light-minutes',
  '1 light-hour',
  '1 light-day',
]
const visible = ([x, y], w, h, pad = 0) => x >= -pad && x <= w + pad && y >= -pad && y <= h + pad

function dot(ctx, [x, y], r, color, fill = true) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  if (fill) {
    ctx.fillStyle = color
    ctx.fill()
  } else {
    ctx.strokeStyle = color
    ctx.stroke()
  }
}

// Strokes live in CSS pixels. The radius and location of each orbit are
// physical, while symbols stay readable below the resolution of the view.
function path(ctx, points, color, width, alpha, dash = []) {
  if (alpha <= 0.003 || points.length < 2) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.globalAlpha = clamp(alpha)
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
  ctx.stroke()
  ctx.restore()
}
function arc(ctx, center, r, a, b, color, alpha, width = 1, ratio = 1, rotation = 0, dash = []) {
  if (alpha < 0.003 || r < 0.2) return
  ctx.save()
  ctx.globalAlpha = clamp(alpha)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.ellipse(...center, r, r * ratio, rotation, a, b)
  ctx.stroke()
  ctx.restore()
}
const sizeOf = (m, isMajor) =>
  (isMajor ? (m.film ? 15.7 : m.narrow ? 13.25 : 14.4) : m.film ? 13.4 : m.narrow ? 11.6 : 12.7) * m.ui
const boxGap = (a, b) => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3])

// Fixed leaders: as labels approach, the secondary label eases out rather
// than jumping to another side or obscuring the primary marker.
class Names {
  constructor(ctx, m) {
    this.ctx = ctx
    this.m = m
    this.pending = []
    this.drawn = []
    this.targets = []
  }
  add(label, p, dx, dy, color, alpha = 1, order = 3, index = null, detail = 0) {
    if (!label || alpha < 0.002 || !visible(p, this.m.w, this.m.h, 3)) return
    this.pending.push({ label, p, dx, dy, color, alpha, order, index, detail })
  }
  paint() {
    const { ctx, m } = this
    const { ui, w, h, film, narrow, cinema } = m
    const scale = ui * (narrow && !film ? 0.74 : 1)
    const left = film ? w * 0.055 : mix(narrow ? 13 : w * 0.43, 20, cinema)
    const right = film ? w * 0.91 : w - (narrow ? 12 : 30)
    const top = film ? h * 0.266 : Math.min(h * 0.18, narrow ? 68 : 92)
    const bottom = film
      ? h * 0.758
      : Math.min(m.lowerLabelLimit ?? h, h * mix(narrow ? 0.5 : 0.784, narrow ? 0.677 : 0.695, cinema))
    const reserved = film
      ? []
      : [
          [
            w - (narrow ? 58 : Math.min(118, w * 0.089)),
            h * (narrow ? 0.307 : 0.468) - 58,
            w,
            h * (narrow ? 0.307 : 0.468) + 58,
          ],
        ]
    ctx.save()
    ctx.textBaseline = 'middle'
    ctx.lineCap = 'round'
    const entries = this.pending.sort((a, b) => a.order - b.order)
    for (const { label, p, dx, dy, color, alpha, order, index, detail } of entries) {
      const [x, y] = p
      const primary = order < 2
      const fs = sizeOf(m, primary)
      ctx.font = (primary ? '540 ' : '460 ') + fs + 'px Inter, sans-serif'
      const width = ctx.measureText(label).width
      const anchor = dx < 0 ? 1 : dx === 0 ? 0.5 : 0
      const baseX = x + dx * scale - width * anchor,
        baseY = y + dy * scale
      const extraH = fs * 1.31 * detail
      const lx = clamp(baseX, left, right - width),
        ly = clamp(baseY, top + fs * 0.51, bottom - fs * 0.51 - extraH)
      const box = [lx, ly - fs * 0.6, lx + width, ly + fs * 0.6 + extraH]
      const over = Math.max(Math.abs(baseX - lx), Math.abs(baseY - ly))
      let k = alpha * (1 - smooth(4, primary ? 104 : 44, over / ui))
      const px = clamp(x, lx, lx + width)
      const distance = Math.hypot(px - x, ly - y)
      k *= smooth(9, 19, distance / ui)
      for (const other of reserved) k *= smooth(-4, 8, boxGap(box, other))
      for (const { box: other, k: weight } of this.drawn)
        k *= 1 - smooth(0.06, 0.84, weight) * (1 - smooth(-3, 8, boxGap(box, other)))
      if (k < 0.006) continue
      const a = Math.atan2(ly - y, px - x)
      const len = Math.min(distance * 0.28, (primary ? 10 : 5) * ui)
      const b = offset(p, polar(len, a)),
        e = offset([px, ly], polar(-Math.min(distance * 0.34, 9 * ui), a))
      if (distance > 18 * ui) path(ctx, [b, e], color, 0.82 * ui, k * 0.65)
      ctx.globalAlpha = clamp(k)
      ctx.shadowColor = '#020610'
      ctx.shadowBlur = 6 * ui
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#030713ac'
      ctx.lineWidth = 2.85 * ui
      ctx.strokeText(label, lx, ly)
      ctx.fillStyle = color
      ctx.fillText(label, lx, ly)
      if (detail > 0.001) {
        const comparison = 'Less than 1 px apart'
        ctx.textAlign = 'center'
        ctx.font = '460 ' + fs * 0.895 + 'px Inter, sans-serif'
        ctx.globalAlpha *= detail
        ctx.strokeText(comparison, lx + width / 2, ly + fs * 1.31)
        ctx.fillStyle = pale
        ctx.fillText(comparison, lx + width / 2, ly + fs * 1.31)
        ctx.textAlign = 'start'
      }
      ctx.shadowBlur = 0
      this.drawn.push({ box, k, label })
      if (index !== null && k > 0.36) this.targets.push({ box, index, p })
    }
    ctx.restore()
    return this.targets
  }
}

function beacon(ctx, field, m, p, col, r, intensity, ring = false, halo = 27) {
  if (intensity < 0.003 || !visible(p, m.w, m.h, halo)) return
  const tone = [ice, pale, fire, ember, '#afa8ff', '#76e2dd'][col]
  const u = m.ui
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  billboard(ctx, field.halos[col], p, halo * u, intensity * 0.76)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = clamp(intensity)
  if (ring) dot(ctx, p, (r + 0.9) * u, '#071329c0')
  dot(ctx, p, r * u, tone)
  ctx.restore()
  if (ring) {
    const wave = (0.53 + m.time * 0.42) % 1
    arc(ctx, p, 7.6 * u, 0, TAU, tone, 0.89 * intensity, 1.07 * u)
    arc(ctx, p, (7.65 + wave * 12.5) * u, 0, TAU, tone, (1 - wave) ** 2 * intensity, 0.87 * u)
  }
}

function nearEarth(ctx, m, labels, field) {
  const { z, origin, ui, scale, time, angle, moon, webb, earthR } = m
  const close = band(z, 0.055, 0.27, 0.82, 1.37)
  if (close > 0) {
    const a = angle - 0.18
    const r = ISS * scale
    arc(ctx, origin, r, 0, TAU, ice, 0.35 * close, 0.95 * ui)
    const point = offset(origin, polar(r, a + time * 0.13))
    beacon(ctx, field, m, point, 1, 1.83, close, false, 14)
    labels.add('ISS', point, 19, -27, pale, close, 2)
    const low = GEO * scale
    const geo = band(z, 0.47, 0.81, 1.21, 1.66)
    arc(ctx, origin, low, 0, TAU, ice, 0.45 * geo, ui, 0.684, 0.166)
    for (let i = 0; i < 25; i++) {
      const t = (i * TAU) / 25 + time * 0.014
      const off = [low * Math.cos(t), low * 0.684 * Math.sin(t)]
      const pos = offset(origin, polar(Math.hypot(...off), Math.atan2(off[1], off[0]) + 0.166))
      beacon(ctx, field, m, pos, 0, i % 6 ? 0.95 : 1.79, geo * 0.91, false, 8)
      if (i === 17) labels.add('Geostationary orbit', pos, 0, -28, ice, geo, 3)
    }
  }
  const fade = band(z, 0.83, 1.35, 1.82, 2.97)
  path(ctx, [origin, moon], ice, 0.93 * ui, fade * 0.51, [2 * ui, 5 * ui])
  const r = MOON * scale
  arc(ctx, origin, r, angle - 2.48, angle + 1.21, dim, 0.245 * fade, 1 * ui, 1, 0, [2 * ui, 4 * ui])
  const visibleMoon = band(z, 0.98, 1.32, 2.57, 3.31)
  beacon(ctx, field, m, moon, 1, 2.01, visibleMoon * (1 - smooth(1.26, 3.5, 1737 * scale)), false, 24)
  labels.add('Moon', moon, -16, -34, pale, visibleMoon, 1, 1)
  const webbAlpha = band(z, 1.94, 2.28, 2.95, 3.59)
  if (webbAlpha) {
    arc(ctx, webb, scale * 410000, 0, TAU, dim, webbAlpha * 0.51, 0.93 * ui, 0.35, angle, [2 * ui, 4 * ui])
    const t = time * 0.067
    const pos = offset(
      webb,
      offset(
        polar(410000 * scale * Math.cos(t), angle),
        polar(144000 * scale * Math.sin(t), angle + TAU / 4)
      )
    )
    beacon(ctx, field, m, pos, 1, 1.68, webbAlpha, false, 18)
    labels.add('Webb · L2', pos, 14, -23, pale, webbAlpha, 2)
  }
  if (z < 4.2 && z > 1.39) {
    // A light-time graticule remains meaningful through the relatively
    // empty stretch between the Moon and the innermost planet.
    for (let j = 0; j < 4; j++) {
      const radius = seconds[j] * C * scale,
        frac = radius / m.ref
      const k = band(frac, 0.048, 0.18, 0.47, 0.79) * band(z, 1.48, 2, 3.58, 4.13)
      if (!k) continue
      arc(ctx, origin, radius, 0, TAU, ice, 0.258 * k, ui)
      for (let i = 0; i < 60; i++) {
        const a = angle + (i * TAU) / 60
        const len = i % 5 ? 2 : 6
        path(
          ctx,
          [offset(origin, polar(radius, a)), offset(origin, polar(radius - len * ui, a))],
          ice,
          ui,
          k * (i % 5 ? 0.25 : 0.51)
        )
      }
      const q = offset(origin, polar(radius, angle - 0.58))
      labels.add(units[j], q, 18, -13, ice, k * 0.98, 4)
    }
  }
}

function planets(ctx, m, labels, field) {
  const { z, orbitAt, orbitAxes, planetPos, sol, scale, ui } = m
  if (z < 1.45 || z > 7.45) return
  for (let i = 0; i < orbitAxes.length; i++) {
    let r = scale * orbitAxes[i][0]
    if (i !== 2 && r > m.ref * 4) continue
    const a =
      (i === 2 ? smooth(1.45, 2.2, z) : 1 - smooth(3.3, 4, r / m.ref)) *
      smooth(6, 28, r / ui) *
      (1 - smooth(6.35, 7.32, z))
    if (!a) continue
    // An affine projection preserves the orbit ellipse. For very wide
    // orbits only draw the short arc close to the observer.
    const extent = Math.min(Math.PI, (3 * Math.max(m.w, m.h)) / r)
    const n = Math.ceil(24 + Math.min(232, 2.7 * extent * Math.sqrt(r)))
    const coords = []
    for (let j = 0; j <= n; j++) {
      const t = orbitAxes[i][1] + extent * ((2 * j) / n - 1)
      coords.push(offset(sol, orbitAt(t, r)))
    }
    path(ctx, coords, i === 2 ? ice : dim, ui * (i === 2 ? 1.13 : 0.84), a * (i === 2 ? 0.56 : 0.31))
    if (i === 2) continue
    const pos = planetPos[i]
    const opacity = a * band(z, i < 4 ? 3.35 : 4.15, i < 4 ? 3.88 : 4.69, 6.2, 7.1)
    const size = ui * (i < 4 ? 2.13 : i === 4 ? 3.91 : i === 5 ? 3.34 : 2.51)
    if (!visible(pos, m.w, m.h, 50)) continue
    ctx.save()
    ctx.globalAlpha = opacity
    if (i === 5) arc(ctx, pos, size * 1.99, 0, TAU, fire, opacity * 0.93, ui, 0.348, -0.46)
    dot(ctx, pos, size, worldColor[i])
    ctx.restore()
    billboard(ctx, field.halos[i < 6 ? 2 : 0], pos, size * 5, opacity * 0.63)
    const align = [[-19, 25], [19, -21], [], [-23, 27], [-30, -29], [-28, 31], [24, 24], [21, -26]][i]
    labels.add(
      names[i],
      pos,
      ...align,
      pale,
      opacity * smooth(15, 62, r / ui),
      i === 4 || i === 5 ? 2 : 4,
      i === 4 ? 9 : i === 5 ? 10 : null
    )
  }
  const sunAlpha = band(z, 3.51, 4.04, 5.94, 7.12)
  const star = clamp((5.79 - z) * 0.44)
  if (sunAlpha) {
    beacon(ctx, field, m, sol, 2, 2.3 + star * 2, sunAlpha, false, 63 + 75 * star)
    beacon(ctx, field, m, sol, 1, 1.56 + star * 1.57, sunAlpha, false, 18 + 32 * star)
    labels.add('Sun', sol, -18, -38, fire, sunAlpha * smooth(8, 29, dist(sol, m.origin) / ui), 2, 2)
  }
}

function travelPoint(line, center, r) {
  for (let i = 1; i < line.length; i++) {
    if (dist(center, line[i]) < r) continue
    const a = line[i - 1],
      b = line[i]
    const ax = a[0] - center[0],
      ay = a[1] - center[1],
      dx = b[0] - a[0],
      dy = b[1] - a[1]
    const s = ax * dx + ay * dy,
      l = dx * dx + dy * dy
    const t = clamp((Math.sqrt(Math.max(0, s * s + l * (r * r - ax * ax - ay * ay))) - s) / (l || 1))
    return [a[0] + t * dx, a[1] + t * dy]
  }
  return line.at(-1)
}

function paths(ctx, m, labels, field) {
  const { z, origin, ui, ref, time, first, second, v1, v2, range, scale } = m
  if (z < 0.14 || z > 9.6) return
  const a = band(z, 0.14, 0.54, 7.55, 8.66)
  const b = band(z, 4.51, 4.99, 6.89, 7.69)
  if (a) {
    const r = ref * 0.344
    const tip = travelPoint(first, origin, r)
    const end = first.findIndex((p) => dist(origin, p) > ref * 3.21)
    const track = end < 0 ? first : first.slice(0, end + 1)
    // Horizons begins just above the limb. Connect the first sample to
    // Earth's apparent edge, and never draw this stub over the planet.
    const initial = dist(origin, first[0])
    if (initial > m.earthR && initial > 1) {
      const limb = offset(origin, [first[0][0] - origin[0], first[0][1] - origin[1]], m.earthR / initial)
      path(ctx, [limb, first[0]], fire, 1.2 * ui, 0.95 * a, [2.1 * ui, 2.3 * ui])
    }
    path(ctx, track, fire, 3.91 * ui, 0.12 * a)
    path(ctx, track, fire, 1.29 * ui, 0.94 * a)
    const shot = (time * 0.177 + 0.14) % 1
    const head = travelPoint(first, origin, shot * Math.min(ref * 0.89, range * scale))
    beacon(ctx, field, m, head, 2, 2.12, a * Math.sin(Math.PI * shot), false, 23)
    const labelAlpha = a * (1 - smooth(5.77, 6.05, z))
    if (labelAlpha > 0) {
      labels.add('Voyager 1 path', tip, -16, 26, fire, labelAlpha, 2, 3)
      beacon(ctx, field, m, tip, 2, 1.72, labelAlpha, false, 14)
    }
  }
  if (b) {
    path(ctx, second, '#c3d9ff', 1.14 * ui, b * 0.78, [4 * ui, 4 * ui])
    beacon(ctx, field, m, v2, 1, 2.11, b, true, 27)
    labels.add('Voyager 2', v2, 24, 27, pale, b, 2)
  }
  const gap = range * scale
  const shown = smooth(1, 1.44, gap)
  const arrived = band(z, 5.79, 6.12, 9.28, 9.59)
  if (arrived) {
    // Three wavefronts travel back toward Earth along the direct radio path.
    const active = arrived * smooth(36, 110, gap)
    if (active) {
      const a = Math.atan2(origin[1] - v1[1], origin[0] - v1[0])
      for (let i = 0; i < 3; i++) {
        const phase = m.film ? (time - 12.37) / 2.25 : time * 0.227
        const t = (phase + i / 3 + 10) % 1
        const r = gap * t
        const len = Math.min(0.49, (43 * ui) / r)
        arc(ctx, v1, r, a - len, a + len, fire, 0.91 * active * Math.sin(t * Math.PI), 1.36 * ui)
      }
    }
    beacon(ctx, field, m, v1, 2, 2.99, shown * arrived, true, 41)
    labels.add('Voyager 1', v1, -13, -43, fire, shown * arrived, 0, 3)
  }
}

function beyond(ctx, m, labels, field) {
  const { z, proxima, origin, m31, galaxy, virgo, scale, ui, angle } = m
  if (z < 6.38) return
  const edge = offset(m.sol, polar(121.6 * AU * scale, angle + 2.26))
  labels.add('Heliopause', edge, -19, 29, ice, band(z, 6.37, 6.56, 6.95, 7.38), 3)
  const inner = polar(3400 * AU * scale, angle - 0.32)
  labels.add('Inner Oort Cloud', offset(origin, inner), 18, -25, ice, band(z, 7.65, 7.93, 8.34, 8.83), 3)
  const outer = polar(36300 * AU * scale, angle + 1.42)
  labels.add('Outer Oort Cloud', offset(origin, outer), -26, 28, ice, band(z, 8.55, 8.96, 9.25, 9.71), 3)
  const near = band(z, 9.06, 9.35, 10.68, 11.41)
  if (near) {
    beacon(ctx, field, m, proxima, 3, 3.16, near, false, 75)
    beacon(ctx, field, m, proxima, 1, 1.11, 0.98 * near, false, 14)
    labels.add('Proxima Centauri', proxima, -16, -36, '#ffc39b', near, 1, 4)
  }
  if (z > 9.45 && z < 11.31 && field.near) {
    const p = field.near
    for (const [i, name] of [
      [0, 'Barnard’s Star'],
      [3, 'Sirius B'],
      [8, 'Epsilon Eridani'],
    ]) {
      const pitch = m.tilt + 0.104 * Math.sin(z * 1.7)
      const q = p[i * 5 + 2],
        r = (LY * scale) / (1 + (q * 0.15 * LY * scale) / m.ref)
      if (r <= 0 || Math.abs((q * 0.15 * LY * scale) / m.ref) > 1.3) continue
      const point = offset(
        offset(origin, polar(p[i * 5] * r, angle - 0.073)),
        polar((p[i * 5 + 1] * Math.cos(pitch) + q * Math.sin(pitch)) * r, angle - 0.073 + TAU / 4)
      )
      const gain = band(z, 9.62, 10.04, 10.52, 11.31)
      beacon(ctx, field, m, point, 1, 1.74, gain, false, 19)
      labels.add(name, point, 19, -22, dim, gain, 3)
    }
  }
  const core = band(z, 13, 13.48, 14.84, 15.8)
  if (core) {
    billboard(ctx, field.halos[2], galaxy, 22 * ui, core)
    const wide = smooth(14.17, 14.43, z)
    labels.add('Galactic center', galaxy, -22, 33, pale, core * (1 - wide), 2, 5)
    labels.add('Milky Way', galaxy, 12, -36, pale, core * wide, 2, 5)
    const lmc = offset(galaxy, polar(163000 * LY * scale, angle + 0.69))
    labels.add('Large Magellanic Cloud', lmc, -11, 23, dim, band(z, 14.18, 14.51, 14.71, 14.99), 4)
  }
  const neighbor = band(z, 14.72, 15.21, 16.04, 16.91)
  if (neighbor) {
    billboard(ctx, field.halos[0], m31, 18 * ui, neighbor)
    labels.add('Andromeda', m31, -23, -39, pale, neighbor, 1, 6)
    const tri = offset(origin, polar(2.73e6 * LY * scale, angle + 0.21))
    labels.add('Triangulum', tri, 17, 27, dim, neighbor, 4)
  }
  labels.add('Virgo Cluster', virgo, -24, -36, fire, band(z, 16.28, 16.69, 17.55, 18.36), 1)
}

// Paint physical layers underneath the markers. The marker radius represents
// the visibility limit, never the diameter of a spacecraft or a star.
export function chart(ctx, m, field, showNames = true) {
  const labels = new Names(ctx, m)
  const { origin, z, range, scale, earthR } = m
  ctx.save()
  ctx.lineJoin = 'round'
  field.draw(ctx, m)
  nearEarth(ctx, m, labels, field)
  planets(ctx, m, labels, field)
  paths(ctx, m, labels, field)
  beyond(ctx, m, labels, field)
  const gap = range * scale
  const merged = 1 - smooth(1, 1.44, gap)
  const earth = smooth(0.275, 0.73, z)
  const halo = 1 - smooth(3, 13, earthR)
  beacon(ctx, field, m, origin, 0, 2.74, halo * (1 - merged), true, 35)
  if (merged > 0) {
    const unit = m.ui
    const pulse = 1 - smooth(0.22, 1, gap)
    arc(ctx, origin, (8 + 20 * pulse) * unit, 0, TAU, fire, 0.85 * Math.sin(pulse * Math.PI), 1.26 * unit)
    billboard(ctx, field.halos[0], origin, 39 * unit, merged * 0.69)
    arc(ctx, origin, 7.86 * unit, 0, TAU, '#050d24', merged * 0.88, 3.64 * unit)
    arc(ctx, origin, 7.86 * unit, -2.1, 0.97, fire, merged, 1.83 * unit)
    arc(ctx, origin, 7.86 * unit, 1.05, 4.09, ice, merged, 1.83 * unit)
    ctx.save()
    ctx.globalAlpha = merged
    dot(ctx, origin, 3.75 * unit, '#071329d9')
    dot(ctx, origin, 2.91 * unit, ice)
    ctx.restore()
  }
  if (earth > 0) {
    const labelR = clamp(earthR, 0, 130)
    labels.add('Earth', origin, 15, 36 + labelR / m.ui, ice, earth * (1 - merged), 0, 0)
    const detail = m.film ? 0 : (1 - smooth(0.7, 1, gap)) * (1 - smooth(10, 10.6, z))
    labels.add('Earth + Voyager 1', origin, 0, 39, ice, merged, 0, 3, detail)
  }
  const targets = showNames ? labels.paint() : []
  ctx.restore()
  return { gap, merged, targets, drawn: labels.drawn }
}
