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
  const { cue, tag, item } = tourFrame(t)
  const last = lines.at(-1)
  if (last?.text === cue.text) continue
  if (last) last.to = t
  const title = item?.id === 'dark' ? 'One pixel' : item?.i != null ? item.name : null
  lines.push({ from: t, to: DURATION, tag, text: cue.text, title })
}
const stamp = (sec) => new Date(Math.round(sec * 1000)).toISOString().slice(11, 23)
const vtt = lines.map(({ from, to, tag, text }, i) => {
  assert.ok(to - from > 1.9)
  const music = i === 0 ? '[Instrumental music] ' : tag.includes('billion km') ? '[Radio tones] ' : ''
  return stamp(from) + ' --> ' + stamp(to) + '\n' + music + tag + '\n' + text + '\n'
})
mkdirSync('.render', { recursive: true })
writeFileSync('.render/journey.vtt', 'WEBVTT\n\n' + vtt.join('\n'))
// Embed the nine main landmarks and the lead-in to the pixel crossing. Key
// each jump to the first frame of its caption, before the camera reaches it.
const chapters = lines.filter((line) => line.title)
assert.equal(chapters.length, 10)
const metadata = chapters.map(({ title, from }, i) => {
  const to = chapters[i + 1]?.from ?? DURATION
  const start = Math.round(1000 * from)
  const end = Math.round(1000 * to)
  return ['[CHAPTER]', 'TIMEBASE=1/1000', 'START=' + start, 'END=' + end, 'title=' + title].join('\n')
})
writeFileSync('.render/journey.ffmeta', ';FFMETADATA1\n' + metadata.join('\n') + '\n')
console.log('Generated ' + lines.length + ' cues and ' + chapters.length + ' chapters.')
