import { openRenderer, writeFrame } from './offline.mjs'
import { filmLength } from './film.js'
import { DURATION } from '../dist/app/journey.js'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    width: { type: 'string' },
    fps: { type: 'string', default: '30' },
    start: { type: 'string', default: '0' },
    end: { type: 'string' },
    folder: { type: 'string' },
    resume: { type: 'boolean', default: false },
    flybys: { type: 'boolean', default: false },
    tour: { type: 'boolean', default: false },
    png: { type: 'boolean', default: false },
  },
})
if (args.tour && args.flybys) throw new Error('Choose one film edition.')
const w = Number(args.width ?? (args.tour ? 1920 : 1080)),
  h = Math.round(w * (args.tour ? 9 / 16 : 16 / 9))
const length = args.tour ? DURATION : filmLength
const fps = Number(args.fps),
  start = Number(args.start),
  end = Number(args.end ?? length)
const target = resolve(
  args.folder ??
    (args.tour ? '.render/journey-frames' : args.flybys ? '.render/flyby-frames' : '.render/frames')
)
if (
  !Number.isInteger(w) ||
  w < 100 ||
  !Number.isFinite(fps) ||
  fps <= 0 ||
  !Number.isFinite(start) ||
  !Number.isFinite(end) ||
  positionals.map(Number).some((t) => !Number.isFinite(t) || t < 0 || t > length) ||
  end > length ||
  start < 0 ||
  end <= start
)
  throw new Error('Choose a positive frame size and a valid time range between 0 and ' + length + '.')
mkdirSync(target, { recursive: true })
const { page, browser } = await openRenderer(w, h)
try {
  await page.evaluate(
    async ({ flybys, tour }) => {
      const { prepareFilm } = await import('/tools/film.js')
      window.paintFilm = await prepareFilm(scene, { flybys, tour })
    },
    { flybys: args.flybys, tour: args.tour }
  )
  const times = positionals.length
    ? positionals.map(Number)
    : Array.from({ length: Math.round((end - start) * fps) }, (_, i) => start + i / fps)
  let written = 0
  const then = Date.now()
  for (const t of times) {
    const nr = Math.round(t * fps)
    const name = resolve(target, 'f' + String(nr).padStart(5, '0') + (args.png ? '.png' : '.jpg'))
    if (args.resume && existsSync(name)) continue
    await writeFrame(
      page,
      ({ t, png }) => {
        const frame = paintFilm(t)
        return png ? frame.toDataURL('image/png') : frame.toDataURL('image/jpeg', 0.989)
      },
      { t, png: args.png },
      name
    )
    written++
    if (written % 20 === 0 || positionals.length || written === 1)
      console.log(
        't=' + t.toFixed(3),
        'frame=' + nr,
        'elapsed=' + ((Date.now() - then) / 1000).toFixed(1) + 's'
      )
  }
  console.log('Rendered ' + written + ' frames to ' + target)
} finally {
  await browser.close()
}
