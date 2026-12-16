// Re-sample the rendered words at the master frame rate so captions remain
// aligned to the viewport-dependent crossing as the camera curve evolves.
import { writeFileSync, mkdirSync } from 'node:fs'
import { tourFrame } from './tour-film.js'
import { DURATION } from '../dist/app/journey.js'
import assert from 'node:assert/strict'

const fps = 30
const lines = []
for (let i = 0; i < DURATION * fps; i++) {
  const t = i / fps
  const { cue, tag } = tourFrame(t)
  const last = lines.at(-1)
  if (last?.text === cue.text) continue
  if (last) last.to = t
  lines.push({ from: t, to: DURATION, tag, text: cue.text })
}
const stamp = (sec) => new Date(Math.round(sec * 1000)).toISOString().slice(11, 23)
const vtt = lines.map(({ from, to, tag, text }, i) => {
  assert.ok(to - from > 1.9)
  const music = i === 0 ? '[Instrumental music] ' : tag.includes('billion km') ? '[Radio tones] ' : ''
  return stamp(from) + ' --> ' + stamp(to) + '\n' + music + tag + '\n' + text + '\n'
})
mkdirSync('.render', { recursive: true })
writeFileSync('.render/journey.vtt', 'WEBVTT\n\n' + vtt.join('\n'))
console.log('Generated ' + lines.length + ' timed cues spanning ' + DURATION + ' seconds.')
