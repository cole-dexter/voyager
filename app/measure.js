import {
  AU,
  C,
  EARTH,
  GALAXY,
  LY,
  MOON,
  PROXIMA,
  ANDROMEDA,
  UNIVERSE,
  WEB,
  clamp,
  formatSpan,
  spanAt,
  smooth,
  mix,
} from './scales.js'

const gold = '#ffc484',
  pale = '#e5eeff'
const tau = Math.PI * 2

// Project a point on the rotating Earth back into screen space. This is the
// inverse of the surface texture transform in celestial.js.
export function geoPoint(longitude, latitude, spin, tilt, roll) {
  const lon = (longitude * Math.PI) / 180 - spin * tau
  const lat = (latitude * Math.PI) / 180
  const ex = Math.cos(lat) * Math.sin(lon),
    ey = Math.sin(lat),
    ez = Math.cos(lat) * Math.cos(lon)
  const x = ex,
    y = ey * Math.cos(tilt) - ez * Math.sin(tilt)
  return [
    x * Math.cos(roll) + y * Math.sin(roll),
    -x * Math.sin(roll) + y * Math.cos(roll),
    ey * Math.sin(tilt) + ez * Math.cos(tilt),
  ]
}

function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fill()
}
function line(ctx, x, y, u, v) {
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
}
function text(ctx, msg, x, y, size = 14, color = pale, align = 'center', font = 'Inter') {
  ctx.save()
  ctx.font = (font === 'Inter' ? '490 ' : '400 ') + size + 'px ' + font + ', sans-serif'
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.shadowColor = '#02040b'
  ctx.shadowBlur = 7
  ctx.fillText(msg, x, y)
  ctx.restore()
}

export function launchArc(ctx, { w, h, frame, orbit, time, progress, pin, compact = false }) {
  const { x, y, r } = frame
  const visible = (1 - smooth(0.0, 0.21, progress)) * smooth(-0.34, -0.1, progress)
  if (visible < 0.01) {
    pin.hidden = true
    return
  }
  const small = w / h < 0.92
  const geo = geoPoint(-80.58, 28.58, -0.236 + time * 0.00055 + orbit[0] / tau, 0.34 + orbit[1], 0.13)
  const ax = x + geo[0] * r,
    ay = y - geo[1] * r
  const bx = Math.min(x + r * (small ? 0.81 : 0.925), w - (small ? 55 : 129)),
    by = y - r * (small ? 0.745 : 0.705)
  const opacity =
    visible *
    smooth(0.03, 0.25, geo[2]) *
    (1 - smooth(0.66, 1, Math.abs(orbit[0]))) *
    (1 - smooth(0.35, 0.7, Math.abs(orbit[1])))
  pin.hidden = opacity < 0.04
  if (pin.hidden) return
  pin.style.opacity = opacity
  pin.style.left = bx + 'px'
  pin.style.top = by + 'px'
  ctx.save()
  ctx.globalAlpha = opacity
  const cx = (ax + bx) / 2 - r * 0.018,
    cy = Math.min(ay, by) - r * 0.088
  const gradient = ctx.createLinearGradient(ax, ay, bx, by)
  gradient.addColorStop(0, '#ffa54aac')
  gradient.addColorStop(0.55, '#ffc383e6')
  gradient.addColorStop(1, '#ffc38388')
  ctx.strokeStyle = gradient
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.quadraticCurveTo(cx, cy, bx, by)
  ctx.lineWidth = 1.1
  ctx.setLineDash([3.3, 4.4])
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.arc(ax, ay, 6, 0, tau)
  ctx.strokeStyle = '#ffcd99bb'
  ctx.stroke()
  ctx.shadowBlur = 9
  ctx.shadowColor = '#ffc078'
  dot(ctx, ax, ay, 2.8, '#ffdfa7')
  if (!compact) {
    const p = (time * 0.193 + 0.41) % 1,
      q = 1 - p
    dot(
      ctx,
      ax * q * q + 2 * cx * p * q + bx * p * p,
      ay * q * q + 2 * cy * p * q + by * p * p,
      1.87,
      '#ffeacf'
    )
  }
  ctx.restore()
}

const f = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })
export function factor(n) {
  for (const [d, u] of [
    [1e12, 'trillion'],
    [1e9, 'billion'],
    [1e6, 'million'],
  ]) {
    if (n >= d) return f.format(n / d) + ' ' + u
  }
  return f.format(n)
}
export function relativeSpan(km, voyager) {
  const n = km / voyager
  if (Math.abs(Math.log(n)) < 0.001)
    return factor(km / EARTH) + ' Earth diameters · ' + factor(km / AU) + ' AU'
  if (n < 1) return 'Voyager 1 is ' + factor(1 / n) + ' ruler lengths from Earth'
  return factor(n) + ' × the distance from Earth to Voyager 1'
}

// The ruler is linear in kilometers. Its placement adapts to the display and
// to the switch between radial distances and diameters, but its length always
// represents exactly the reported span.
export function rulerGeometry(w, h, progress, stops) {
  const span = spanAt(stops, progress)
  const compact = w / h < 0.92
  const y = h * (compact ? 0.51 : 0.526)
  const maxWidth = w * (compact ? 0.73 : 0.685)
  const disk = Math.max(
    1 - smooth(0.03, 0.76, progress),
    smooth(4.18, 4.93, progress) * (1 - smooth(5, 5.82, progress)),
    smooth(6.25, 7, progress)
  )
  const width = mix(maxWidth, Math.min(h * 0.298, w * 0.645), disk)
  const left = (w - width) / 2
  const galactic = smooth(4.12, 4.95, progress) * (1 - smooth(5, 5.7, progress))
  const center = mix(0, 0.5, disk) + 0.26 * galactic
  const earth = left + width * center
  const scale = width / span
  const baseline =
    y + Math.max(0.112 * h, 0.5 * EARTH * scale + 19, Math.min(0.175 * h, width * 0.55) * disk)
  return { span, scale, left, right: left + width, earth, y, baseline, width, compact, galactic, disk }
}

export function drawRuler(ctx, scene, { w, h, stops, progress, dpr, time }) {
  const g = rulerGeometry(w, h, progress, stops)
  const { scale, span, earth, y, left, right, width, baseline, compact } = g
  const voyager = stops[3].km
  const fontsize = compact ? 12.5 : 14
  const bodies = [
    { distance: 0, label: 'Earth', size: EARTH, id: 0 },
    { distance: MOON, label: 'Moon', size: 3475, id: 1 },
    { distance: AU, label: 'Sun', size: 1_392_700, id: 2 },
    { distance: 3600 * C, label: '1 light-hour', ref: true },
    { distance: 30.1 * AU, label: compact ? '30 AU' : '30 AU · Neptune’s orbit', ref: true },
    { distance: voyager, label: 'Voyager 1', primary: true },
    { distance: 0.1 * LY, label: '0.1 light-year', ref: true },
    { distance: LY, label: '1 light-year', ref: true },
    { distance: PROXIMA, label: compact ? 'Proxima' : 'Proxima Centauri', size: 214_000, id: 4 },
    { distance: ANDROMEDA, label: 'Andromeda', size: 200_000 * LY, id: 6 },
  ]
  const draw = (k, x, y, r, alpha) => {
    if (scene)
      scene.subject(k, { x: x * dpr, y: y * dpr, r: r * dpr, tilt: 0, roll: 0, alpha, flare: 0.55 })
    else {
      ctx.save()
      ctx.globalAlpha = alpha
      const grad = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, 0, x, y, r)
      grad.addColorStop(0, k === 0 ? '#5793da' : '#dbbf99')
      grad.addColorStop(1, '#081323')
      dot(ctx, x, y, r, grad)
      ctx.restore()
    }
  }
  const backdrop = (b, x, k, km) => {
    const radius = km * scale * 0.5
    // The next layer fills the view before its edges fit on the screen.
    // Keep this scaled correctly even during the transition.
    const reveal = 0.56 * smooth(3.45, 0.26, radius / h) + 0.44 * smooth(1.15, 0.206, radius / h)
    const alpha = reveal * (1 - smooth(b + 0.22, b + 0.89, progress))
    if (alpha < 0.001) return
    draw(k, x, y, radius, alpha)
  }
  // In the galactic disk the Sun is about 26,000 ly from the center.
  backdrop(5, earth - 0.26 * GALAXY * scale, 5, GALAXY)
  backdrop(7, earth, 7, WEB)
  backdrop(8, earth, 8, UNIVERSE)
  ctx.save()
  // Over the luminous web, shade the ruler as its backdrop passes behind it.
  const veil =
    smooth(6.45, 6.81, progress) * (1 - smooth(6.87, 7, progress)) +
    smooth(7.42, 7.78, progress) * (1 - smooth(7.88, 8, progress))
  if (veil > 0.001) {
    ctx.save()
    ctx.globalAlpha = veil
    const shade = ctx.createLinearGradient(0, baseline - 36, 0, baseline + 62)
    shade.addColorStop(0, '#02050c00')
    shade.addColorStop(0.32, '#02050c9c')
    shade.addColorStop(0.66, '#02050cb4')
    shade.addColorStop(1, '#02050c00')
    ctx.fillStyle = shade
    ctx.fillRect(0, baseline - 36, w, 98)
    ctx.restore()
  }
  ctx.strokeStyle = '#c8d8f268'
  ctx.lineWidth = 1
  ctx.beginPath()
  line(ctx, left, baseline, right, baseline)
  for (let i = 0; i <= 20; i++) {
    const x = left + (width * i) / 20
    const l = i === 0 || i === 20 ? 10 : i % 5 ? 3.5 : 6
    line(ctx, x, baseline - l, x, baseline + l)
  }
  ctx.stroke()
  text(
    ctx,
    '1 px ≈ ' + formatSpan(1 / scale),
    w / 2,
    baseline + (compact ? 23 : 28),
    compact ? 12 : 14,
    gold,
    'center',
    'Plex'
  )
  const length = voyager * scale
  if (length > 1.8 && length <= width * 1.25) {
    ctx.beginPath()
    ctx.strokeStyle = '#ffb76c'
    line(ctx, earth, baseline, Math.min(right, earth + length), baseline)
    ctx.stroke()
  }
  const guide = (x, from, to, color) => {
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.setLineDash([2, 4])
    line(ctx, x, from, x, to)
    ctx.stroke()
    ctx.setLineDash([])
  }
  // Once the entire distance shrinks below one screen pixel, a single
  // annotated point replaces both locations. It never changes their scale.
  const merged = length < 1
  const visible = []
  for (const body of bodies) {
    const d = body.distance * scale
    const x = earth + d,
      r = (body.size ?? 0) * scale * 0.5
    if (body.distance > 0 && (x > right + 0.25 || d < 1)) continue
    if (body.ref && (d < width * 0.08 || d > width * 0.94)) continue
    if (body.distance && d < 9 && !body.primary) continue
    if (r > 1.6) draw(body.id, x, y, r, 1)
    visible.push({ ...body, x, r, d })
  }

  // A dimmed extension line and parallel guides keep the endpoint legible
  // even when the planets themselves have shrunk below a pixel.
  if (progress > 0.17 && progress < 6.6) {
    const start = earth + (EARTH * scale) / 2
    const end = visible.at(-1)
    const final = end.x - end.r
    const fraction = progress % 1
    const next = stops[Math.ceil(progress)]
    if (
      fraction > 0.071 &&
      fraction < 0.926 &&
      next &&
      next.km > span * 1.03 &&
      final < right - width * 0.27
    ) {
      ctx.save()
      ctx.globalAlpha = smooth(0.07, 0.21, fraction) * (1 - smooth(0.75, 0.93, fraction))
      ctx.strokeStyle = '#d6e5ff60'
      ctx.beginPath()
      ctx.setLineDash([2.4, 7])
      line(ctx, Math.max(start, end.x + end.r), y, right, y)
      ctx.stroke()
      ctx.setLineDash([])
      const nextLabel = next.label + ' · ' + factor(next.km / span) + '×'
      ctx.font = '490 ' + (fontsize - 1) + 'px Inter, sans-serif'
      // Keep the upcoming landmark clear of the Earth/Voyager marker and
      // planet captions, including the off-center Sun in the Milky Way.
      const labelLeft = right - ctx.measureText(nextLabel).width
      if (labelLeft > end.x + Math.max(end.r + 10, merged ? 78 : 48)) {
        text(ctx, nextLabel, right, y - 26, fontsize - 1, '#bdc7db', 'right')
      }
      ctx.restore()
    }
    if (final > start + 1) {
      ctx.save()
      ctx.beginPath()
      ctx.strokeStyle = '#acbfd176'
      ctx.setLineDash([3, 5])
      line(ctx, start, y, final, y)
      ctx.stroke()
      ctx.restore()
    }
    if (length < width * 1.06 && length > 4) {
      const signal = (time * 0.169) % 1
      const px = earth + length * (1 - signal)
      dot(ctx, px, y, 2.1, gold)
    }
  }
  const occupied = []
  const atGalaxy = progress > 4.84 && progress < 5.35
  for (const b of visible.sort(
    (a, b) => (b.primary ? 2 : !b.distance ? 1 : 0) - (a.primary ? 2 : !a.distance ? 1 : 0)
  )) {
    const { x, r, d, ref, primary } = b
    if (ref && visible.some((o) => o !== b && Math.abs(o.x - x) < (compact ? 24 : 40))) continue
    if (
      b.distance &&
      !primary &&
      (d < width * 0.052 || visible.some((o) => o.primary && Math.abs(o.x - x) < 20))
    )
      continue
    const color = primary ? gold : ref ? '#8897aa' : pale
    let caption = b.label
    if (!b.distance && merged) caption = 'Earth + Voyager 1'
    if (!b.distance && atGalaxy) caption = 'Solar system'
    if (!b.distance && progress < 0.17) caption = 'Earth'
    if ((!b.distance && progress > 0.04 && !merged) || b.distance)
      guide(x, y + Math.max(4, r + 4), baseline - 4, primary ? '#ffc082cc' : '#c9daef66')
    if (r < 1.65) {
      ctx.shadowBlur = 12
      ctx.shadowColor = color
      dot(ctx, x, y, ref ? 1.8 : primary ? 3.2 : 2.8, color)
      ctx.shadowBlur = 0
      if (primary || (!b.distance && merged)) {
        ctx.beginPath()
        ctx.strokeStyle = primary ? '#ffc071b8' : '#c9deffab'
        ctx.arc(x, y, 7.5, 0, tau)
        ctx.stroke()
      }
    }
    ctx.font = '490 ' + (ref ? fontsize - 1 : fontsize) + 'px Inter, sans-serif'
    const textWidth = ctx.measureText(caption).width + 12
    const tx = clamp(x, textWidth * 0.5 + 4, w - textWidth * 0.5 - 4)
    const crowded = occupied.some((o) => Math.abs(o.x - tx) < (o.w + textWidth) * 0.5)
    let ty = y - Math.max(32, r + 19)
    if (!b.distance && merged) ty = y - 35
    if (crowded && (b.distance || ref)) continue
    if (crowded) ty = y + Math.max(33, r + 18)
    if (!crowded) occupied.push({ x: tx, w: textWidth })
    if (r < 2 && !ref) {
      ctx.beginPath()
      ctx.strokeStyle = primary ? '#ffbd797b' : '#bed0e770'
      const sign = ty < y ? -1 : 1
      line(ctx, x, y + sign * 11, x, ty - sign * 11)
      ctx.stroke()
    }
    if (!b.distance && progress < 0.36) ty = y
    if (!b.distance && merged) {
      ctx.fillStyle = '#030915c9'
      ctx.beginPath()
      ctx.roundRect(tx - textWidth * 0.5, ty - 13, textWidth, 26, 8)
      ctx.fill()
    }
    text(ctx, caption, tx, ty, ref ? fontsize - 1 : fontsize, color)
    if (!b.distance && merged && progress < 4.72 && baseline - y >= 60) {
      const hint = 'Less than 1 px apart'
      const x0 = clamp(x, compact ? 69 : 77, w - (compact ? 69 : 77))
      text(ctx, hint, x0, y + 29, fontsize - 1, gold)
    }
  }
  ctx.restore()
  const labels = [
    'Earth’s diameter',
    'Earth to the Moon',
    'Earth to the Sun',
    'Earth to Voyager 1',
    'Earth to Proxima Centauri',
    'Milky Way diameter',
    'Earth to Andromeda',
    'Cosmic web sample',
    'Observable universe diameter',
  ]
  const title =
    Math.abs(progress - Math.round(progress)) < 0.00001 ? labels[Math.round(progress)] : 'Ruler span'
  return { span, title, label: formatSpan(span), ratio: relativeSpan(span, voyager) }
}
