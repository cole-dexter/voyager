// The camera's only distance coordinate is the base-10 logarithm of how
// many Earth diameters fit in our reference span. A 0.30103 step doubles it.
import {
  AU,
  C,
  EARTH,
  LY,
  MOON,
  PROXIMA,
  GALAXY,
  ANDROMEDA,
  WEB,
  UNIVERSE,
  clamp,
  mix,
  smooth,
  landmarks,
  formatSpan,
} from './scales.js'

export const logSpan = (km) => Math.log10(km / EARTH)
export const spanKm = (z) => EARTH * 10 ** z
export const LIMIT = logSpan(UNIVERSE)
export const DURATION = 120
// The original camera choreography uses a score with thirty three-second
// measures. Scale its beats, including the pixel reveal, with the duration.
export const TIME_SCALE = DURATION / 90
export const GEO = 42164
export const ISS = EARTH / 2 + 410
export const V_SPEED = 17
const year = 86400 * 365.25
const compact = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })
export function amount(n) {
  for (const [scale, suffix] of [
    [1e18, ' quintillion'],
    [1e15, ' quadrillion'],
    [1e12, ' trillion'],
    [1e9, ' billion'],
    [1e6, ' million'],
  ]) {
    if (n >= scale) return compact.format(n / scale) + suffix
  }
  return compact.format(n)
}
export function interval(s) {
  for (const [unit, suffix] of [
    [year, 'yr'],
    [86400, 'd'],
    [3600, 'h'],
    [60, 'min'],
    [1, 's'],
    [0.001, 'ms'],
    [1e-6, 'μs'],
  ]) {
    if (s >= unit) return amount(s / unit) + ' ' + suffix
  }
  return '< 1 μs'
}
export function readings(z, ref, screen) {
  const km = spanKm(z) / ref
  const across = km * screen
  return [
    formatSpan(km),
    formatSpan(across),
    interval(across / C),
    interval(km / V_SPEED),
    amount(across / EARTH),
    amount(spanKm(z) / EARTH) + '×',
  ]
}

// Each story is attached to an extent of the map. None of the stories
// controls which bodies are drawn or resets the camera.
export function journey(at) {
  const stops = landmarks(at)
  const range = stops[3].km
  const items = []
  const stop = (i, t, km, caption) => {
    items.push({ ...stops[i], i, t, z: logSpan(km ?? stops[i].km), caption })
  }
  const add = (id, t, km, name, tag, value, measure, copy, caption, note = copy) => {
    items.push({ id, t, z: logSpan(km), name, tag, value, measure, copy, note, caption })
  }
  stop(0, 0, EARTH, 'In 1977, Voyager 1 left Earth.')
  add(
    'orbit',
    5,
    99000,
    'Earth orbit',
    'Above the atmosphere',
    '35,786 km',
    'above Earth',
    'Weather satellites at this height keep pace with Earth’s spin. Far below them, the space station circles home every 90 minutes.',
    'It flew beyond geostationary orbit.',
    'The International Space Station flies about 400 km above the surface. A circular equatorial orbit 35,786 km up takes one sidereal day, keeping a satellite over one longitude.'
  )
  stop(1, 9, MOON, 'The Moon is just 1.28 light-seconds away.')
  add(
    'l2',
    12.5,
    3200000,
    'Beyond the Moon',
    'Sun–Earth L2',
    '1.5 million km',
    'from Earth',
    'The James Webb Space Telescope loops around L2. From there, the Sun, Earth and Moon stay on the same side of its sunshield.',
    'Even Webb’s distant orbit soon fits inside a dot.'
  )
  add(
    'light-minute',
    16,
    60 * C,
    'A light-minute',
    'The speed of a signal',
    '18 million km',
    'in 60 seconds',
    'Light could circle Earth more than seven times in a second. In a full minute it still covers only a fraction of the way to the Sun.',
    'In one minute, light travels 18 million km.'
  )
  stop(2, 20, AU, 'Sunlight takes 8 minutes to reach us.')
  add(
    'jupiter',
    24,
    13 * AU,
    'Jupiter',
    'First gravity assist',
    'March 1979',
    'flyby',
    'Jupiter bent Voyager 1’s path toward Saturn. Look for the turn in the gold track just beyond the asteroid belt.',
    'Jupiter bent Voyager’s path toward Saturn.',
    'The March 5, 1979 gravity assist changed the spacecraft’s speed and direction relative to the Sun. The two paths show NASA’s reconstructed flights. Planets are shown in illustrative motion from launch-era positions.'
  )
  add(
    'saturn',
    27.5,
    47 * AU,
    'Saturn',
    'Above the planets',
    'November 1980',
    'flyby',
    'A close pass by Titan sent Voyager 1 north of the planets’ orbital plane. Voyager 2 continued to Uranus and Neptune.',
    'Saturn sent it out of the plane of the planets.'
  )
  add(
    'kuiper',
    30.5,
    104 * AU,
    'Kuiper Belt',
    'A ring of ice',
    '30–50 AU',
    'from the Sun',
    'Thousands of icy worlds orbit beyond Neptune. Both Voyagers have passed the main belt and the edge of the solar wind.',
    'Past Neptune. Past the icy Kuiper Belt.'
  )
  stop(
    3,
    35,
    range,
    'A radio signal from Voyager 1 takes ' + (range / C >= 86400 ? 'over' : 'nearly') + ' a day.'
  )
  add(
    'heliosphere',
    39,
    620 * AU,
    'Heliosphere',
    'Interstellar space',
    '121.6 AU',
    'at the crossing',
    'Voyager 1 crossed the heliopause in 2012. It left the bubble carved by the solar wind, while still deep inside the Sun’s gravitational reach.',
    'Both Voyagers are now in interstellar space.',
    'Voyager 1 crossed the heliopause 121.6 AU from the Sun in August 2012. Voyager 2 crossed at 119.0 AU in November 2018. The blue shell shows an approximate boundary that changes with direction and solar activity.'
  )
  add(
    'oort',
    43,
    8500 * AU,
    'Oort Cloud',
    'A distant reservoir',
    '2,000–5,000 AU',
    'inner edge',
    'Voyager 1 may take another 300 years to reach this hypothesized swarm of icy bodies. Crossing it could take 30,000 years.',
    'It may take 30,000 years to cross the Oort Cloud.',
    'Models place the inner edge around 2,000 to 5,000 AU and the outer edge around 10,000 to 100,000 AU. Its population, shape and extent are uncertain.'
  )
  add(
    'dark',
    47,
    1.1 * LY,
    'One light-year',
    'Between stars',
    '9.46 trillion km',
    'in a light-year',
    'In a year, light covers about ' +
      Math.round(LY / range) +
      ' times the distance from Earth to Voyager 1.',
    'Watch the gap between Earth and Voyager vanish.'
  )
  stop(4, 51, PROXIMA, 'The nearest star beyond the Sun is ' + amount(PROXIMA / range) + ' times farther.')
  add(
    'local-stars',
    55,
    62 * LY,
    'Nearby stars',
    'Our stellar neighborhood',
    '25 parsecs',
    'catalog radius',
    'Gaia measured the positions of thousands of nearby stars. Our Sun is just one point among them.',
    'Our Sun becomes one star among thousands.',
    'The nearby field uses Gaia DR3 directions and parallaxes for 5,228 sources within 25 parsecs, or about 82 light-years. Brightness and colors are enhanced. The catalog is incomplete, especially for bright stars and close pairs.'
  )
  add(
    'bubble',
    59,
    1100 * LY,
    'Local Bubble',
    'A cavity in the gas',
    '1,000 ly',
    'roughly across',
    'Ancient supernovae swept away much of the gas around us. New stars form in dense clouds along the walls of this vast cavity.',
    'Ancient supernovae carved a cavity around us.'
  )
  add(
    'orion',
    63,
    14500 * LY,
    'Orion Arm',
    'Our address in the galaxy',
    '26,000 ly',
    'from the core',
    'The Sun lies along a small spiral feature between two great arms of the Milky Way. Follow the blue point through the dust.',
    'We live on a small spur of the Milky Way.'
  )
  stop(
    5,
    67,
    GALAXY,
    'An Earth-sized Milky Way puts Voyager ' + Math.round((range / GALAXY) * EARTH * 1e5) + ' cm from home.'
  )
  add(
    'satellites',
    70,
    525000 * LY,
    'Magellanic Clouds',
    'Satellite galaxies',
    '163,000 ly',
    'to the Large Cloud',
    'Two neighbors shine in the southern sky. The larger of these small galaxies is about a sixth as wide as the Milky Way.',
    'Smaller galaxies surround our own.'
  )
  stop(6, 73, ANDROMEDA, 'Andromeda’s light has traveled for 2.5 million years.')
  add(
    'group',
    76,
    10500000 * LY,
    'Local Group',
    'A family of galaxies',
    '10 million ly',
    'roughly across',
    'The Milky Way, Andromeda and Triangulum share a neighborhood with dozens of smaller galaxies held together by gravity.',
    'Together, we belong to the Local Group.'
  )
  add(
    'virgo',
    79,
    97000000 * LY,
    'Virgo Cluster',
    'A nearby giant',
    '54 million ly',
    'from Earth',
    'Over a thousand galaxies gather in Virgo. The gravity of a massive cluster can bend the light of more distant galaxies into arcs.',
    'Gravity gathers galaxies into clusters.'
  )
  stop(7, 82, WEB, 'Clusters trace enormous filaments around empty space.')
  Object.assign(items.at(-1), {
    tag: 'Laniakea and beyond',
    note: 'Laniakea is a region of galaxies that share a pattern of motion. A width of 500 million light-years gives a sense of its scale. The web illustrates gravitational clustering by simulating matter in a periodic volume.',
    copy: 'Our supercluster, Laniakea, spans roughly 500 million light-years. At this scale, entire clusters trace the threads of a cosmic web.',
  })
  add(
    'voids',
    85,
    5.7e9 * LY,
    'Cosmic voids',
    'Large-scale structure',
    'Hundreds of millions',
    'of light-years',
    'Most of this space lies between the bright strands. These enormous voids contain very few galaxies.',
    'Every thread contains countless galaxies.'
  )
  stop(
    8,
    90,
    UNIVERSE,
    'The observable universe spans ' + Math.round(UNIVERSE / range / 1e12) + ' trillion Voyager distances.'
  )
  for (const key of items) key.t *= TIME_SCALE
  const anchors = items.filter((s) => s.i != null)
  const portraits = items.filter((s) => s.i != null || s.id === 'jupiter' || s.id === 'saturn')
  return { items, stops, range, anchors, portraits }
}

export function chapterAt(items, z) {
  const i = items.findIndex((s, i) => i === items.length - 1 || z < 0.5 * (s.z + items[i + 1].z))
  const a = items[i - 1],
    b = items[i],
    c = items[i + 1]
  const before = a ? (z - a.z) / (b.z - a.z) : 1
  const after = c ? (c.z - z) / (c.z - b.z) : 1
  return { item: b, opacity: smooth(0.5, 0.62, Math.min(before, after)) }
}

// Shape-preserving cubic interpolation. Zero end speeds, a shared nonzero
// speed on either side of every interior key, no holds between chapters.
export function curve(points) {
  const slopes = points.slice(1).map(([t, z], i) => (z - points[i][1]) / (t - points[i][0]))
  const v = points.map((_, i) => {
    const l = slopes[i - 1],
      r = slopes[i]
    return !l || !r || l * r <= 0 ? 0 : (2 * l * r) / (l + r)
  })
  const end = points.at(-1)
  const at = (t) => {
    if (t <= points[0][0]) return points[0][1]
    if (t >= end[0]) return end[1]
    const i = points.findIndex(([key]) => key > t) - 1
    const [start, x] = points[i],
      [finish, y] = points[i + 1]
    const dt = finish - start,
      u = (t - start) / dt
    return mix(x, y, u * u * (3 - 2 * u)) + dt * u * (1 - u) * ((1 - u) * v[i] - u * v[i + 1])
  }
  const inverse = (z) => {
    if (z <= points[0][1]) return points[0][0]
    if (z >= end[1]) return end[0]
    let a = points[0][0],
      b = end[0]
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2
      if (at(m) < z) a = m
      else b = m
    }
    return (a + b) / 2
  }
  return { at, inverse }
}
export function tourPath({ items }) {
  return curve(items.map(({ t, z }) => [t, z]))
}

// The same distance occupies a different number of pixels in each viewport.
// Time the reveal to the crossing itself, even if it falls between chapters.
export function tourCaption(route, path, t, ref, chapter) {
  t /= TIME_SCALE
  const { item, opacity } = chapter
  const fallback = { text: item.caption, opacity }
  if (t < 41.5 || t > 54.5) return fallback
  const crossing = path.inverse(logSpan(route.range * ref)) / TIME_SCALE
  const start = Math.min(44.77, crossing - 2.35)
  const late = crossing > 49.18
  const finish = late ? Math.max(53.17, crossing + 2.05) : Math.max(49.16, crossing + 2.22)
  const fade = (dt) => smooth(0, 0.36, dt)
  if (t < start || t > finish)
    return { ...fallback, opacity: Math.min(opacity, fade(Math.max(start - t, t - finish))) }
  const text =
    t >= crossing
      ? 'Earth and Voyager 1 now fit inside one pixel.'
      : late
        ? route.anchors[4].caption
        : 'Watch the gap between Earth and Voyager vanish.'
  return { text, opacity: fade(Math.min(t - start, Math.abs(t - crossing), finish - t)) }
}
