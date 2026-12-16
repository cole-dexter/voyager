import { AU, EARTH, LY, GALAXY, MOON, PROXIMA, ANDROMEDA, smooth, mix, clamp } from './scales.js'
import { one, two, planets, visits } from './tracks.js'
import { logSpan, spanKm } from './journey.js'
import { layout } from './scene.js'

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a, b) => a.map((x, k) => x - b[k])
const unit = (a) => a.map((x) => x / Math.hypot(...a))
const earth = planets[2]
const axis = unit(sub(one.at(-1), earth))
const side = unit(
  sub(
    earth,
    axis.map((x) => x * dot(axis, earth))
  )
)
const up = axis.map((_, i) => side[(i + 1) % 3] * axis[(i + 2) % 3] - side[(i + 2) % 3] * axis[(i + 1) % 3])
const basis = [axis, side, up]
const basisPoint = (vec) => basis.map((dir) => dot(dir, vec))
const atLaunch = (vec) => basisPoint(sub(vec, earth))
const sun = atLaunch([0, 0, 0])
const primary = one.map(atLaunch),
  secondary = two.map(atLaunch)
const length = primary.at(-1)[0]
const ex = basisPoint([1, 0, 0]),
  ey = basisPoint([0, 1, 0])
// The giant planets share one diagram of their encounters on different
// dates. The inner planets begin at their launch-era longitudes.
const orbitAxes = [...planets.slice(0, 4), ...visits].map((pos) => [
  Math.hypot(...pos),
  Math.atan2(pos[1], pos[0]),
])
export const names = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']

export function rotate(angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return (x, y) => [x * c - y * s, x * s + y * c]
}
export const offset = ([x, y], [dx, dy], r = 1) => [x + r * dx, y + r * dy]
export const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)]
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// Everything is projected relative to Earth at launch, never by subtracting
// two 10^23 km GPU coordinates. Only visible local offsets reach the renderer.
export function camera({ w, h, z, range, time = 0, orbit = [0, 0], cinema = 0, film = false }) {
  const l = layout(w, h),
    narrow = l.narrow
  const span = spanKm(z)
  const ref = film ? w * 0.828 : 2 * l.r
  const scale = ref / span
  const center = film
    ? [w * 0.5, h * 0.526]
    : [mix(l.x, w * 0.5, cinema), mix(l.y, h * (narrow ? 0.409 : 0.442), cinema)]
  const tilt = 0.105 * Math.sin(z * 0.93) + orbit[1] * 0.63
  const angle = -0.545 + 0.097 * Math.sin(z * 0.72) + orbit[0]
  const rotation = rotate(angle)
  const cos = Math.cos(tilt),
    sin = Math.sin(tilt)
  const solar = ([x, y, z]) => rotation(x, y * cos + z * sin)
  // In a map of a different epoch, let the very end of the path follow
  // the current geocentric range. Preserve the measured gravity assists.
  const probeTrack = primary.map(([x, y, z]) =>
    solar([x + (range - length) * smooth(0.25, 1, x / length), y, z])
  )
  const otherTrack = secondary.map(solar)
  const axisX = solar(ex),
    axisY = solar(ey)
  const orbitAt = (a, r) =>
    offset([r * Math.cos(a) * axisX[0], r * Math.cos(a) * axisX[1]], axisY, r * Math.sin(a))
  const sunVector = solar(sun)
  const moonVector = polar(MOON, angle - 0.175 + 0.11 * Math.sin(time * 0.054))
  const v = probeTrack.at(-1)
  const proximaVector = polar(PROXIMA, angle - 0.073)
  const galAngle = angle + 0.865
  const galaxyVector = polar(0.26 * GALAXY, galAngle + Math.PI)
  const m31Vector = polar(ANDROMEDA, angle - 0.035)
  const virgoVector = polar(54e6 * LY, angle - 0.28)
  let origin = center
  // Start tracking a pair just before its second member enters the frame.
  // This is a translation only. It never changes the separation or the scale.
  function framePair(vector, distance, ratio = 0.49, wide = ratio) {
    const d = z - logSpan(distance)
    if (d < -0.55 || d > 2.5) return
    const r = ratio + (wide - ratio) * smooth(0.01, 0.5, d)
    const amount = smooth(-0.55, -0.02, d) * (1 - smooth(1.3, 2.5, d))
    const soft = (1 + 10 ** (-9 * (d + 0.04))) ** (-1 / 9)
    origin = offset(origin, vector, -scale * r * amount * soft)
  }
  framePair(moonVector, MOON)
  framePair(sunVector, AU, 0.5, 1)
  framePair(v, range, 0.47)
  framePair(proximaVector, PROXIMA)
  framePair(galaxyVector, GALAXY, 1)
  framePair(m31Vector, ANDROMEDA)
  framePair(virgoVector, 54e6 * LY, 0.42)
  const point = (entry) => offset(origin, entry, scale)
  const sol = point(sunVector)
  const planetPos = orbitAxes.map(([r, a], i) =>
    i === 2 ? origin : offset(sol, orbitAt(a + time * 0.0025 * (AU / r) ** 1.5, r), scale)
  )
  const title = film ? 2.15 : clamp(Math.min(w / 1210, h / 800), 0.9, 1.27)
  return {
    w,
    h,
    z,
    range,
    ref,
    span,
    scale,
    center,
    origin,
    orbit,
    solar,
    rotation,
    angle,
    tilt,
    narrow,
    time,
    cinema,
    film,
    ui: title,
    point,
    sol,
    moon: point(moonVector),
    v1: point(v),
    v2: point(otherTrack.at(-1)),
    first: probeTrack.map(point),
    second: otherTrack.map(point),
    orbitAt,
    axisX,
    axisY,
    planetPos,
    orbitAxes,
    proxima: point(proximaVector),
    galaxy: point(galaxyVector),
    galAngle,
    m31: point(m31Vector),
    virgo: point(virgoVector),
    earthR: (scale * EARTH) / 2,
    // L2 lies on the anti-solar axis.
    webb: offset(origin, sunVector, (-1.5e6 * scale) / Math.hypot(...sunVector)),
  }
}
