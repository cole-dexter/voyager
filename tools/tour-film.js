// Clean 16:9 edition of the interactive, uninterrupted two-minute journey.
// Work in a 1920 x 1080 coordinate system so proofs share the master layout.
import { camera } from '../dist/app/camera.js'
import { chart } from '../dist/app/chart.js'
import { Field } from '../dist/app/field.js'
import { Backdrop } from '../dist/app/backdrop.js'
import { loadImage } from '../dist/app/gpu.js'
import { journey, tourPath, LIMIT, tourCaption, chapterAt, TIME_SCALE } from '../dist/app/journey.js'
import { FILM_DATE, formatSpan, smooth, mix } from '../dist/app/scales.js'

const w = 1920,
  h = 1080
const route = journey(FILM_DATE)
const path = tourPath(route)
const gold = '#ffc17f'
const metrics = {
  earth: 'Cape Canaveral  ·  September 5, 1977',
  orbit: '35,786 km above Earth',
  moon: '384,400 km from Earth',
  l2: 'Sun–Earth L2  ·  1.5 million km',
  sun: '149.6 million km from Earth',
  jupiter: 'First gravity assist  ·  March 1979',
  saturn: 'Saturn flyby  ·  November 1980',
  kuiper: '30–50 AU from the Sun',
  voyager: route.anchors[3].metric + ' billion km from Earth',
  dark: '49 years of travel',
  proxima: 'Proxima Centauri  ·  4.246 light-years',
  'local-stars': 'Gaia  ·  5,228 nearby sources',
  bubble: 'Local Bubble  ·  1,000 light-years across',
  orion: 'Orion Arm  ·  26,000 light-years from the core',
  'milky-way': 'Milky Way  ·  100,000 light-years across',
  satellites: 'The Magellanic Clouds',
  virgo: 'Virgo Cluster  ·  54 million light-years away',
  universe: '93 billion light-years across',
}
export function tourFrame(t) {
  const z = path.at(t)
  const m = camera({ w, h, z, range: route.range, cinema: 1, time: t / TIME_SCALE })
  const chapter = chapterAt(route.items, z)
  const cue = tourCaption(route, path, t, m.ref, chapter)
  const item = route.items.find((s) => s.caption === cue.text)
  const tag = item ? (metrics[item.id] ?? item.tag) : metrics.dark
  return { m, cue, tag, item }
}

export async function prepareTour(scene) {
  const out = document.createElement('canvas')
  out.width = scene.canvas.width
  out.height = scene.canvas.height
  const s = out.width / w
  const ctx = out.getContext('2d', { alpha: false })
  const field = new Field()
  const sky = new Backdrop(field)
  const [mark] = await Promise.all([loadImage('/dist/assets/mark.svg'), field.load()])
  const vignette = ctx.createLinearGradient(0, 0, 0, h)
  for (const [k, value] of [
    [0, '#020710b8'],
    [0.16, '#02071000'],
    [0.64, '#02071000'],
    [0.83, '#01051299'],
    [1, '#01050efa'],
  ])
    vignette.addColorStop(k, value)
  function dot(x, y, r, color) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  function label(text, x, y, font, color, align = 'center', tracking = 0) {
    ctx.font = font
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.letterSpacing = tracking + 'px'
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
  }
  function track(z) {
    const left = 108,
      right = w - left,
      y = 981
    const x = mix(left, right, z / LIMIT)
    ctx.fillStyle = '#a7b5d153'
    ctx.fillRect(left, y - 1, right - left, 2)
    ctx.fillStyle = gold
    ctx.fillRect(left, y - 1, x - left, 2)
    for (const item of route.items) {
      const p = mix(left, right, item.z / LIMIT)
      const color = item.z <= z ? gold : '#b8c3db'
      if (item.i == null) {
        ctx.fillStyle = color
        ctx.fillRect(p - 1, y - 4, 2, 8)
      } else {
        dot(p, y, 6, color)
        if (p > x) dot(p, y, 4, '#0a1020')
      }
    }
    dot(x, y, 14, '#07101d')
    dot(x, y, 12, gold)
    dot(x, y, 10, '#090d1c')
    ctx.shadowColor = gold
    ctx.shadowBlur = 12 * s
    dot(x, y, 5.5, gold)
    ctx.shadowBlur = 0
  }
  return function frame(elapsed) {
    ctx.setTransform(s, 0, 0, s, 0, 0)
    const { m, cue, tag } = tourFrame(elapsed)
    const t = m.time
    sky.gpu(scene, m)
    if (t < 3.5) {
      const u = smooth(0, 3.5, t)
      const pass = smooth(1.09, 3.5, t)
      scene.subject(3, {
        x: (1267 + 224 * u + 2300 * pass) * s,
        y: (467 - 120 * u - 1290 * pass) * s,
        r: (329 + 127 * u + 925 * pass) * s,
        pitch: 0.61 + 0.056 * u,
        yaw: 1.34 - 0.43 * u,
        roll: 0.69 - 0.07 * u,
        alpha: 1,
        subtle: 0,
      })
    }
    ctx.drawImage(scene.canvas, 0, 0, w, h)
    chart(ctx, m, field, true)
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.drawImage(mark, 93, 51, 49, 49)
    label('VOYAGER', 161, 76, '650 20px Space', '#fafbff', 'left', 4.2)
    ctx.shadowColor = '#01040a'
    ctx.shadowBlur = 9 * s
    ctx.globalAlpha = smooth(2.55, 3.24, t)
    label('1 px ≈ ' + formatSpan(1 / m.scale), w - 103, 76, '400 23px Plex', '#e2eaf7', 'right')
    ctx.globalAlpha = cue.opacity
    label(tag.toUpperCase(), w / 2, 838, '400 20px Plex', gold, 'center', 3.3)
    ctx.globalAlpha = cue.opacity
    label(cue.text, w / 2, 900, '510 44px Inter', '#fbfcff', 'center', -1.2)
    ctx.restore()
    track(m.z)
    return out
  }
}
