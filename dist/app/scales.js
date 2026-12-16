import { samples, solarSamples } from './horizons.js'

export const AU = 149_597_870.7
export const C = 299_792.458
export const LY = C * 365.25 * 86400
export const EARTH = 12_742
export const MOON = 384_400
export const PROXIMA = 4.246 * LY
export const GALAXY = 100_000 * LY
export const ANDROMEDA = 2_500_000 * LY
export const WEB = 500_000_000 * LY
export const UNIVERSE = 93_000_000_000 * LY
export const FILM_DATE = Date.UTC(2026, 11, 15)

export const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
export const mix = (a, b, u) => a + (b - a) * u
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}

// Horizons observer quantity 20, not a straight-line extrapolation from a
// heliocentric speed. The Earth can move faster than Voyager along this axis.
function rangeAt(samples, at) {
  const origin = Date.UTC(2024, 0, 1)
  const step = 4 * 86400
  const end = origin + (samples.length / 2 - 1) * step * 1000
  const date = clamp(at, origin, end)
  const index = (date - origin) / (step * 1000)
  const i = Math.min(Math.floor(index), samples.length / 2 - 2)
  const u = index - i
  const a = samples[i * 2],
    b = samples[i * 2 + 2]
  const va = samples[i * 2 + 1],
    vb = samples[i * 2 + 3]
  const km = mix(a, b, u * u * (3 - 2 * u)) + step * u * (1 - u) * (va * (1 - u) - vb * u)
  return { km, lightSeconds: km / C, date, limited: date !== at }
}

export function voyager(at = Date.now()) {
  return rangeAt(samples, at)
}

// Compare the same two UTC instants in each frame of reference.
export function tracker(at = Date.now(), since = at - 86400000) {
  const earth = voyager(at)
  const sun = rangeAt(solarSamples, at)
  const valid = !earth.limited && !sun.limited && since < at && !voyager(since).limited
  return {
    ...earth,
    sunKm: sun.km,
    earthChange: valid ? earth.km - voyager(since).km : null,
    sunChange: valid ? sun.km - rangeAt(solarSamples, since).km : null,
  }
}

export function lightTime(seconds) {
  const m = Math.round(seconds / 60)
  if (seconds < 120) return seconds.toFixed(2) + ' s'
  if (seconds < 3600) return Math.floor(seconds / 60) + ' min ' + Math.floor(seconds % 60) + ' s'
  return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'
}

export function landmarks(at) {
  const v = voyager(at)
  const ratio = Math.round(PROXIMA / v.km / 10) * 10
  const hours = Math.floor(Math.round(v.lightSeconds / 60) / 60)
  const minutes = Math.round(v.lightSeconds / 60) % 60
  const atEarthScale = Math.round((v.km / GALAXY) * EARTH * 1e5)
  const across = Math.round(UNIVERSE / v.km / 1e12)
  return [
    {
      id: 'earth',
      label: 'Earth',
      name: 'Earth',
      tag: 'Our home planet',
      metric: '12,742',
      unit: 'km',
      measure: 'mean diameter',
      km: EARTH,
      copy: 'On September 5, 1977, Voyager 1 left this blue planet. Nothing built by humans has ever traveled farther.',
      note: 'Voyager 1 launched from Cape Canaveral, Florida. Its first destinations were Jupiter and Saturn.',
    },
    {
      id: 'moon',
      label: 'Moon',
      name: 'The Moon',
      tag: 'Natural satellite',
      metric: '384,400',
      unit: 'km',
      measure: 'from Earth on average',
      km: MOON,
      copy: 'Fit 30 Earths side by side and you’d almost reach the Moon. A radio signal makes the trip in 1.28 seconds.',
      note: 'The Moon’s orbit is an ellipse. This is the mean distance between the centers of Earth and the Moon.',
    },
    {
      id: 'sun',
      label: 'Sun',
      name: 'The Sun',
      tag: 'Our nearest star',
      metric: '149.6',
      unit: 'million km',
      measure: 'from Earth on average',
      km: AU,
      copy:
        'The sunlight on your face left the Sun 8 minutes and 19 seconds ago. Voyager 1 is about ' +
        Math.round(v.km / AU) +
        ' times farther away.',
      note: 'One astronomical unit (AU) is exactly 149,597,870.7 km, approximately the average Earth–Sun distance.',
    },
    {
      id: 'voyager',
      label: 'Voyager 1',
      name: 'Voyager 1',
      tag: 'Interstellar space',
      metric: (v.km / 1e9).toFixed(2),
      unit: 'billion km',
      measure: 'from Earth',
      km: v.km,
      copy:
        'Even at the speed of light, a signal from the most distant human-made object takes ' +
        hours +
        (minutes === 0 ? ' hours' : ' hours and ' + minutes + (minutes === 1 ? ' minute' : ' minutes')) +
        ' to reach Earth.',
      note: 'Voyager 1 crossed the heliopause in 2012. It is traveling at about 17 km/s relative to the Sun. Earth’s orbit changes our distance to it throughout the year.',
    },
    {
      id: 'proxima',
      label: 'Proxima',
      name: 'Proxima Centauri',
      tag: 'Closest star beyond the Sun',
      metric: '4.25',
      unit: 'light-years',
      measure: 'from Earth',
      km: PROXIMA,
      copy:
        'Our closest stellar neighbor beyond the Sun is about ' +
        ratio.toLocaleString('en-US') +
        ' times farther away than Voyager 1.',
      note: 'At 17 km/s it would take roughly 75,000 years to cover that distance. Voyager 1 is headed in a different direction.',
    },
    {
      id: 'milky-way',
      label: 'Milky Way',
      name: 'Milky Way',
      tag: 'Our home galaxy',
      metric: '100,000',
      unit: 'light-years',
      measure: 'across',
      km: GALAXY,
      copy:
        'Shrink the Milky Way to the size of Earth. On that scale, Voyager 1 would be just ' +
        atEarthScale +
        ' centimeters from home.',
      note: 'The Sun is one of hundreds of billions of stars in this galaxy. Its stellar disk has no sharp edge. We use its approximate diameter and place the Sun about 26,000 light-years from the center.',
    },
    {
      id: 'andromeda',
      label: 'Andromeda',
      name: 'Andromeda',
      tag: 'The Local Group',
      metric: '2.5',
      unit: 'million ly',
      measure: 'from Earth',
      km: ANDROMEDA,
      copy: 'The light we see from our nearest large galactic neighbor began its journey before modern humans existed.',
      note: 'Andromeda (M31) and the Milky Way are the two largest members of a family of galaxies known as the Local Group.',
    },
    {
      id: 'cosmic-web',
      label: 'Cosmic Web',
      name: 'Cosmic Web',
      tag: 'Large-scale structure',
      metric: '500',
      unit: 'million ly',
      measure: 'shown across',
      km: WEB,
      copy: 'Gravity gathers galaxies into filaments around immense voids. A single wall of galaxies can span this entire view.',
      note: 'This is an illustrative region. Its width is comparable to the Coma Wall. The web itself stretches throughout the observable universe.',
    },
    {
      id: 'universe',
      label: 'Universe',
      name: 'Observable Universe',
      tag: 'The cosmic horizon',
      metric: '93',
      unit: 'billion ly',
      measure: 'across',
      km: UNIVERSE,
      copy:
        'That’s about ' +
        across +
        ' trillion times the distance to Voyager 1. How far the universe extends beyond our view is unknown.',
      note: 'Space has expanded during the 13.8 billion years since the Big Bang. The sphere shows how large our observable region is today. Its rim marks how far we can see. An observer elsewhere would have a different horizon.',
    },
  ]
}

export const LAST = 8

// Convert between physical spans and the original nine ruler/portrait keys.
// The continuous timeline uses logSpan instead. Keep old #scale links valid.
export function spanAt(stops, progress) {
  const p = clamp(progress, 0, stops.length - 1)
  const i = Math.min(Math.floor(p), stops.length - 2)
  return stops[i].km * (stops[i + 1].km / stops[i].km) ** (p - i)
}
export function progressAt(stops, distance) {
  if (distance <= stops[0].km) return 0
  const i = stops.findIndex((s) => s.km >= distance)
  if (i < 0) return stops.length - 1
  return i - 1 + Math.log(distance / stops[i - 1].km) / Math.log(stops[i].km / stops[i - 1].km)
}

const digits = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 })
export function formatSpan(km) {
  if (km < 100_000) return Math.round(km).toLocaleString('en-US') + ' km'
  for (const [factor, name] of [
    [1e9 * LY, 'billion ly'],
    [1e6 * LY, 'million ly'],
    [0.1 * LY, 'ly'],
    [1e12, 'trillion km'],
    [1e9, 'billion km'],
    [1e6, 'million km'],
    [0, 'km'],
  ]) {
    if (km >= factor) return digits.format(km / (name === 'ly' ? LY : factor || 1)) + ' ' + name
  }
}
