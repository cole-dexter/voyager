import test from 'node:test'
import assert from 'node:assert/strict'
import { camera, dist } from '../dist/app/camera.js'
import { EARTH, MOON, FILM_DATE, PROXIMA, ANDROMEDA, UNIVERSE, LY } from '../dist/app/scales.js'
import {
  DURATION,
  LIMIT,
  chapterAt,
  journey,
  tourPath,
  tourCaption,
  logSpan,
  spanKm,
  readings,
} from '../dist/app/journey.js'
import { Transport } from '../dist/app/transport.js'
import { planets } from '../dist/app/tracks.js'
import { zoomPath } from '../tools/zoom-film.js'

const route = journey(FILM_DATE)
const { range, items, anchors } = route
const path = tourPath(route)
const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b)

test('A single logarithmic scale spans Earth through the observable horizon', () => {
  assert.equal(anchors.length, 9)
  assert.equal(items.length, 25)
  assert.deepEqual(
    anchors.map((s) => s.id),
    route.stops.map((s) => s.id)
  )
  assert.equal(new Set(items.map((i) => i.id)).size, items.length)
  for (const [i, item] of items.entries()) {
    assert.equal(item, chapterAt(items, item.z).item)
    assert.equal(chapterAt(items, item.z).opacity, 1)
    near(logSpan(spanKm(item.z)), item.z)
    near(spanKm(item.z + Math.log10(2)) / spanKm(item.z), 2)
    near(path.at(item.t), item.z)
    near(path.inverse(item.z), item.t)
    if (i) {
      assert.ok(items[i - 1].t < item.t)
      assert.ok(items[i - 1].z < item.z)
    }
  }
  assert.equal(path.at(0), 0)
  assert.equal(path.at(DURATION), LIMIT)
  near(spanKm(LIMIT) / UNIVERSE, 1)
  assert.equal(spanKm(0), EARTH)
})

test('The two-minute route never stops between chapters or changes speed abruptly at a key', () => {
  assert.equal(DURATION, 120)
  let last = -1
  for (let i = 0; i <= DURATION * 60; i++) {
    const t = i / 60,
      z = path.at(t)
    assert.ok(z > last)
    near(path.inverse(z), t)
    last = z
  }
  const h = 1e-5
  for (const { t, z } of items) {
    const left = (z - path.at(t - h)) / h
    const right = (path.at(t + h) - z) / h
    near(left, right, 0.00001)
    if (t !== 0 && t !== DURATION) assert.ok(right > 0)
  }
})

test('Projected distances stay on a shared physical scale through every zoom and tilt', () => {
  for (const [w, h] of [
    [320, 568],
    [393, 852],
    [768, 1024],
    [1440, 900],
    [2560, 1080],
  ]) {
    for (const orbit of [
      [0, 0],
      [0.8, -0.54],
      [-2.61, 1.15],
    ]) {
      for (let i = 0; i <= 120; i++) {
        const z = (i / 120) * LIMIT
        const m = camera({ w, h, z, range, time: i, orbit })
        const measured = (object, km) => {
          const expected = km * m.scale
          const projected = dist(object, m.origin)
          near(projected, expected, Math.max(1e-9, 1e-12 * expected))
        }
        measured(m.v1, range)
        measured(m.moon, MOON)
        measured(m.proxima, PROXIMA)
        measured(m.m31, ANDROMEDA)
        measured(m.galaxy, 26000 * LY)
        measured(m.virgo, 54e6 * LY)
        measured(m.webb, 1.5e6)
        assert.deepEqual(m.v1, m.first.at(-1))
        assert.deepEqual(m.origin, m.planetPos[2])
        near((m.earthR * 2) / m.ref, 10 ** -z)
        // The Sun uses the true launch-date longitude and radius, projected
        // at the camera's inclination. Below one pixel compare absolute error.
        const radial = Math.hypot(...planets[2]) * m.scale
        const observed = dist(m.origin, m.sol)
        assert.ok(observed >= Math.cos(m.tilt) * radial - 1e-9)
        assert.ok(observed <= radial + 1e-9)
      }
    }
  }
})

test('One pixel is a physical threshold and moves with the viewport', () => {
  let previous = 0
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [1440, 900],
    [1920, 1080],
  ]) {
    const project = (z) => camera({ w, h, z, range })
    const z = logSpan(project(0).ref * range)
    assert.ok(z > previous)
    previous = z
    const gap = (z) => {
      const { v1, origin } = project(z)
      return dist(v1, origin)
    }
    near(gap(z), 1)
    assert.ok(gap(z - 0.001) > 1)
    assert.ok(gap(z + 0.001) < 1)
    const [pixel] = readings(z, project(0).ref, w)
    assert.match(pixel, /25\.95 billion km/)
  }
})

test('No camera cut during the guided tour or the vertical film', () => {
  for (const [times, seconds, film] of [
    [path, DURATION, false],
    [zoomPath, 35.6, true],
  ]) {
    let prior
    for (let i = 0; i <= seconds * 60; i++) {
      const time = i / 60
      const m = camera({ w: 1080, h: 1920, cinema: 1, z: times.at(time), film, range, time })
      if (prior) {
        assert.ok(m.z >= prior.z)
        assert.ok(m.span / prior.span < 1.062)
        assert.ok(dist(m.origin, prior.origin) / m.ref < (film ? 0.04 : 0.008))
      }
      prior = m
    }
  }
  const movieGap = (t) => {
    const m = camera({ w: 1080, h: 1920, film: true, z: zoomPath.at(t), range })
    return dist(m.origin, m.v1)
  }
  assert.ok(movieGap(16.9) > 1)
  assert.ok(movieGap(17.1) < 1)
})

test('Momentum is independent of frame rate, reverses and settles at the intended scale', () => {
  const step = (h) => {
    const f = new Transport(route, 3)
    f.wheel(0.36)
    for (let i = 0; i < h; i++) f.tick(0.125 / h)
    return f
  }
  const a = step(3),
    b = step(18)
  near(a.z, b.z)
  near(a.velocity, b.velocity)
  a.wheel(-0.73)
  for (let i = 0; i < 80; i++) a.tick(1 / 60)
  near(a.z, 2.63)
  assert.equal(a.move, null)
  a.wheel(-25, true)
  near(a.z, a.minimum)
  a.wheel(30, true)
  near(a.z, LIMIT)
  a.travel(5)
  a.tick(0.29)
  const interrupted = a.z
  a.wheel(0.035, true)
  near(a.z, interrupted + 0.035)
})

test('Pause and resume keep the exact position, including between landmarks', () => {
  const flight = new Transport(route)
  flight.play()
  flight.tick(34.442)
  flight.stop()
  const z = flight.z
  near(path.at(34.442), z)
  for (let i = 0; i < 150; i++) flight.tick(1 / 60)
  assert.equal(flight.z, z)
  near(flight.cinema, 0)
  flight.play()
  near(flight.t, 34.442)
  flight.tick(0.12)
  near(flight.z, path.at(34.562))
  assert.equal(flight.tick(DURATION - 34), true)
  near(flight.z, LIMIT)
  assert.equal(flight.playing, false)
  flight.play()
  near(flight.t, 0)
  flight.tick(4.1)
  flight.wheel(0.3)
  assert.equal(flight.playing, false)
  near(flight.goal, path.at(4.1) + 0.3)
})

test('The guided reveal agrees with the one-pixel crossing on phones and large displays', () => {
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [640, 360],
    [1200, 800],
    [1440, 900],
    [1920, 1080],
    [3840, 2160],
    [7680, 4320],
  ]) {
    const { ref } = camera({ w, h, z: 0, range })
    const crossing = path.inverse(logSpan(range * ref))
    let visible = 0
    for (let i = 54 * 60; i < 74 * 60; i++) {
      const t = i / 60,
        z = path.at(t)
      const cue = tourCaption(route, path, t, ref, chapterAt(items, z))
      if (cue.text.includes('one pixel') && cue.opacity > 0.5) {
        assert.ok((range * ref) / spanKm(z) < 1)
        visible++
      }
      if (cue.text.startsWith('Watch')) assert.ok(t < crossing)
    }
    assert.ok(visible >= 125, 'Too little time to read the reveal at ' + w + 'px')
    assert.ok(tourCaption(route, path, crossing, ref, chapterAt(items, path.at(crossing))).opacity < 1e-5)
  }
})

test('Swipe momentum preserves release speed and stops predictably at any display rate', () => {
  for (const hz of [24, 30, 60, 90, 120]) {
    for (const speed of [-3, 1.4]) {
      const tr = new Transport(route, 7)
      tr.glide(speed)
      tr.tick(1e-7)
      near((tr.z - 7) / 1e-7, speed, 1e-5)
      for (let i = 0; i < hz; i++) tr.tick(1 / hz)
      near(tr.z, 7 + (0.57 * speed) / 3)
      assert.equal(tr.move, null)
    }
  }
  const tr = new Transport(route, 1)
  tr.glide(0.25)
  assert.equal(tr.move, null)
  tr.glide(4, true)
  assert.equal(tr.move, null)
  tr.glide(4)
  tr.tick(0.1)
  tr.stop()
  const pos = tr.z
  tr.tick(0.5)
  assert.equal(tr.z, pos)
  tr.place(LIMIT - 0.02)
  tr.glide(4)
  tr.tick(1)
  near(tr.z, LIMIT)
})

test('Pausing freezes the camera framing and keeps an independent playhead during exploration', () => {
  const flight = new Transport(route)
  flight.play(64.11)
  flight.tick(0.62)
  const saved = { t: flight.t, z: flight.z, cinema: flight.cinema }
  flight.pause()
  assert.equal(flight.playing, false)
  flight.wheel(-0.7)
  for (let i = 0; i < 240; i++) flight.tick(1 / 60)
  near(flight.z, saved.z - 0.7)
  assert.equal(flight.cinema, saved.cinema)
  assert.equal(flight.t, saved.t)
  flight.play()
  near(flight.z, saved.z)
  near(flight.t, saved.t)
  flight.tick(0.25)
  near(flight.z, path.at(saved.t + 0.25))
  flight.pause()
  flight.place(12)
  flight.exit()
  flight.play()
  near(flight.t, path.inverse(12))
  flight.play(119.99)
  flight.pause()
  flight.play()
  near(flight.t, 119.99)
  assert.equal(flight.tick(0.1), true)
})
