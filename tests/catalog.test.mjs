import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { one, two, visits, planets } from '../dist/app/tracks.js'
import { AU, PROXIMA, LY } from '../dist/app/scales.js'
import { tourFrame } from '../tools/tour-film.js'

test('Both sampled flight paths retain the planetary encounters and escape the heliopause', () => {
  const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]))
  assert.equal(planets.length, 8)
  assert.equal(visits.length, 4)
  // Voyager 1's launch sample is shortly after liftoff. The two missions
  // leave from different places along Earth's orbit, weeks apart.
  assert.ok(distance(planets[2], one[0]) < 10_000)
  assert.ok(distance(one[0], two[0]) > 0.2 * AU)
  for (const [index, position] of visits.entries()) {
    const track = index < 2 ? one : two
    assert.ok(Math.min(...track.map((p) => distance(p, position))) < 0.05 * AU)
  }
  const v1 = Math.hypot(...one.at(-1)) / AU
  const v2 = Math.hypot(...two.at(-1)) / AU
  assert.ok(v1 > 172 && v1 < 174)
  assert.ok(v2 > 144 && v2 < 146)
})

test('The packed Gaia sample begins with Proxima and lies within 25 parsecs', () => {
  const data = readFileSync(new URL('../dist/assets/models/near.bin', import.meta.url))
  assert.equal(data.length, 5228 * 8)
  const distances = []
  for (let pos = 0; pos < data.length; pos += 8) {
    const [x, y, z] = [0, 2, 4].map((i) => data.readInt16LE(pos + i) / 400)
    if (!pos) {
      assert.ok(Math.abs(x - PROXIMA / LY) < 0.002)
      assert.equal(y, 0)
      assert.equal(z, 0)
    }
    distances.push(Math.hypot(x, y, z))
  }
  assert.equal(Math.min(...distances), distances[0])
  assert.ok(Math.max(...distances) < 25 * 3.261564 + 0.0025)
})

test('The widescreen master uses the same distance as the map and each cue has time to be read', () => {
  let text,
    last = 0,
    prior = -1,
    count = 0
  for (let i = 0; i <= 120 * 30; i++) {
    const { m, cue, tag } = tourFrame(i / 30)
    assert.ok(m.z > prior)
    prior = m.z
    assert.ok(tag && cue.text)
    if (cue.text.includes('one pixel')) assert.ok(m.scale * m.range < 1)
    if (cue.text === text) continue
    if (text) assert.ok(i - last >= 78)
    text = cue.text
    last = i
    count++
  }
  assert.ok(3600 - last >= 78)
  assert.equal(count, 26)
})
