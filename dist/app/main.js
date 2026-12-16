import { Harmonics } from './sound.js'
import { Scene, layout, portrait } from './scene.js'
import { launchArc, drawRuler } from './measure.js'
import { clamp, smooth, lightTime, tracker, spanAt, progressAt, formatSpan } from './scales.js'
import { credits } from './sources.js'
import {
  journey,
  chapterAt,
  LIMIT,
  DURATION,
  TIME_SCALE,
  logSpan,
  spanKm,
  readings,
  tourPath,
  tourCaption,
} from './journey.js'
import { Transport } from './transport.js'
import { Field, billboard } from './field.js'
import { camera, dist } from './camera.js'
import { Backdrop } from './backdrop.js'
import { chart } from './chart.js'

const byId = (id) => document.getElementById(id)
const setText = (id, value) => {
  const node = byId(id)
  if (node.textContent !== value) node.textContent = value
}
const app = byId('app'),
  root = byId('viewport'),
  sky = byId('sky'),
  marks = byId('marks')
const ctx = marks.getContext('2d'),
  story = byId('story'),
  pin = byId('probe-tag')
const ruler = document.querySelector('.ruler'),
  slider = byId('slider')
const film = byId('film'),
  movie = film.querySelector('video'),
  details = byId('details')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const field = new Field(),
  back = new Backdrop(field, invalidate)
let route = journey(),
  stops = route.stops
const flight = new Transport(route)
const minZoom = flight.minimum
const saturnZ = route.items.find((s) => s.id === 'saturn').z
let view = 'map',
  lastMap = null,
  item,
  currentAnchor = -1
let scene,
  mode = 'loading',
  loaded = false,
  seconds = 0
let orbit = [0, 0],
  closeOrbit = [0, 0],
  labels = true,
  targets = []
let w = 0,
  h = 0,
  dpr = 1,
  renderRatio = 1,
  previous = null,
  raf,
  dirty = true
let lastRefresh = 0,
  lastPaint = -1000,
  lastURL = 0,
  forceUI = true
let gesture = null,
  scrub = null,
  hold = null,
  lastTap = null
const pointers = new Map()
const play = byId('tour'),
  pause = byId('pause-tour'),
  meter = byId('readout'),
  panel = byId('quantities')
const formatClock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const closest = (items, z) => items.reduce((a, b) => (Math.abs(z - b.z) < Math.abs(z - a.z) ? b : a))
const nearestAnchor = (z) => closest(route.anchors, z)
const nearestPortrait = (z) => closest(route.portraits, z)
const fmtMetric = (s) => s.value ?? s.metric + ' ' + s.unit
const railZ = (z) => clamp(z / LIMIT)
const stepList = () => (view === 'map' ? route.items : view === 'close' ? route.portraits : route.anchors)
function limit() {
  flight.minimum = view === 'scale' ? 0 : minZoom
}
function useURL() {
  const [hash, angle] = location.hash.slice(1).split('@')
  const [prefix, suffix] = hash.split('/')
  view = prefix === 'scale' ? 'scale' : prefix === 'close' ? 'close' : 'map'
  const key = suffix ?? prefix
  let z = route.items.find((s) => s.id === key)?.z ?? 0
  // Keep links from the original linear ruler usable.
  if (view === 'scale' && /^\d(\.\d+)?$/.test(key)) z = logSpan(spanAt(stops, +key))
  if (prefix === 'zoom' && /^-?\d+(\.\d+)?$/.test(key)) z = clamp(+key, minZoom, LIMIT)
  if (view === 'close') z = nearestPortrait(z).z
  orbit = closeOrbit = [0, 0]
  if (angle && view !== 'scale') {
    const [yaw, pitch] = angle.split(',').map(Number)
    if (Number.isFinite(yaw) && Number.isFinite(pitch)) {
      const restored = [yaw % (2 * Math.PI), clamp(pitch, -1.19, 1.19)]
      if (view === 'close') closeOrbit = restored
      else orbit = restored
    }
  }
  lastMap = null
  limit()
  flight.place(z)
  flight.cinema = 0
}
useURL()
// Store the settled angle at the same precision as a shared pose so a
// re-opened view uses exactly the same projection and texture sampling.
function stablePose([yaw, pitch]) {
  return [+(yaw % (Math.PI * 2)).toFixed(6), +pitch.toFixed(6)]
}
function updateURL(announce = true) {
  const { z } = flight
  const stop = stepList().find((s) => Math.abs(z - s.z) < 0.000008)
  const prefix = view === 'map' ? '' : view + '/'
  const locationKey = stop
    ? prefix + stop.id
    : view === 'scale'
      ? prefix + +progressAt(stops, spanKm(z)).toFixed(7)
      : view === 'close'
        ? 'close/' + nearestPortrait(z).id
        : 'zoom/' + +z.toFixed(7)
  const [yaw, pitch] = stablePose(view === 'close' ? closeOrbit : orbit)
  const pose = view !== 'scale' && (yaw || pitch) ? '@' + yaw + ',' + pitch : ''
  const hash = locationKey === 'earth' && !pose ? '' : '#' + locationKey + pose
  if (location.hash !== hash)
    try {
      history.replaceState(null, '', location.pathname + location.search + hash)
    } catch {}
  if (announce)
    setText(
      'announcement',
      stop
        ? stop.name + ', ' + fmtMetric(stop) + ' ' + stop.measure
        : 'View spans ' + formatSpan(spanKm(z)) + ' at the reference scale.'
    )
  lastURL = performance.now()
  return hash
}
function togglePanel(open) {
  panel.hidden = !open
  byId('share-url').hidden = true
  app.classList.toggle('comparing', open)
  meter.setAttribute('aria-expanded', String(open))
  if (open) invalidate()
}
function paintMode() {
  app.classList.toggle('map', view === 'map')
  app.classList.toggle('scale', view === 'scale')
  app.classList.toggle('closeup', view === 'close')
  byId('distance').hidden = view !== 'scale'
  const modeButton = byId('mode')
  modeButton.setAttribute('aria-pressed', String(view !== 'map'))
  modeButton.querySelector('span').textContent = view === 'map' ? 'Close-ups' : 'Back to map'
  modeButton.querySelector('use').setAttribute('href', view === 'map' ? '#planet' : '#close')
  modeButton.title = view === 'map' ? 'Inspect the nearest landmark' : 'Return to the continuous zoom'
  togglePanel(false)
  limit()
  forceUI = true
  invalidate()
}
function setView(next, index) {
  if (flight.playing || flight.checkpoint) endTour()
  if (next === 'close') {
    lastMap = flight.z
    closeOrbit = [0, 0]
    const portrait = index === 9 ? 'jupiter' : index === 10 ? 'saturn' : route.anchors[index]?.id
    flight.place((route.portraits.find((s) => s.id === portrait) ?? nearestPortrait(flight.z)).z)
  } else if (view === 'close' && lastMap != null) {
    flight.place(lastMap)
    lastMap = null
  } else flight.place(Math.max(0, flight.z))
  view = next
  paintMode()
  updateURL()
}
let restoreView = null
let lowerLabelLimit
function measureLookHint() {
  lowerLabelLimit = undefined
  if (!flight.checkpoint) return
  const top = byId('look-hint').getBoundingClientRect().top
  // Short landscape screens put the hint in the header, above the scene.
  lowerLabelLimit = top < h / 2 ? h * 0.654 : top - 12
}
function pauseControl() {
  const looking = !!flight.checkpoint
  const word = flight.checkpoint?.film ? 'Resume film' : looking ? 'Resume' : 'Pause'
  setText('play-label', word)
  pause.title = flight.checkpoint?.film ? word : word + ' journey'
  pause.querySelector('use').setAttribute('href', looking ? '#play' : '#pause')
  byId('look-hint').hidden = !looking
  app.classList.toggle('paused', looking)
  measureLookHint()
}
function endTour(focus = false, record = true) {
  restoreView = null
  flight.exit()
  pauseControl()
  app.classList.remove('touring')
  byId('cinematic').hidden = true
  forceUI = true
  if (record) updateURL()
  if (focus) play.focus({ preventScroll: true })
  invalidate()
}
function currentCamera() {
  const m = camera({ w, h, z: flight.z, time: seconds, orbit, cinema: flight.cinema, range: route.range })
  m.lowerLabelLimit = lowerLabelLimit
  return m
}
function pauseJourney(focus = false, fromFilm = false) {
  if (!flight.playing) return
  flight.pause()
  flight.checkpoint.orbit = orbit.slice()
  flight.checkpoint.film = fromFilm
  pauseControl()
  setText('announcement', 'Paused. Drag or use the arrow keys to look around. Press Space to resume.')
  if (focus) pause.focus({ preventScroll: true })
  updateURL(false)
  forceUI = true
  invalidate()
}
function beginTour(time) {
  restoreView = null
  if (view !== 'map') setView('map')
  if (flight.z < 0 && time == null) flight.place(0)
  togglePanel(false)
  flight.play(time)
  pauseControl()
  previous = null
  app.classList.add('touring')
  byId('cinematic').hidden = false
  syncUI(currentCamera(), true)
  updateURL(false)
  pause.focus({ preventScroll: true })
  invalidate()
}
// An excursion has its own zoom and orientation. Keep the tour clock and
// its caption still, then ease back to the saved pose along the shortest arc.
function advanceReturn(dt, finish = false) {
  const tr = restoreView
  const saved = flight.checkpoint
  tr.elapsed += dt
  const u = finish ? 1 : smooth(0, tr.duration, tr.elapsed)
  flight.place(tr.z + (saved.z - tr.z) * u)
  orbit = [tr.orbit[0] + tr.yaw * u, tr.orbit[1] + (saved.orbit[1] - tr.orbit[1]) * u]
  if (u >= 1) {
    orbit = saved.orbit
    beginTour(saved.t)
  }
  dirty = true
}
function resumeJourney() {
  if (restoreView) return advanceReturn(0, true)
  const saved = flight.checkpoint
  if (saved.film) {
    endTour(true)
    film.showModal()
    syncSound()
    startMovie(saved.t)
    return
  }
  flight.stop()
  const turn = saved.orbit[0] - orbit[0]
  const yaw = Math.atan2(Math.sin(turn), Math.cos(turn))
  const d = Math.abs(saved.z - flight.z) + Math.hypot(yaw, saved.orbit[1] - orbit[1]) * 0.4
  if (reduced.matches || d < 0.00001) {
    orbit = saved.orbit
    return beginTour(saved.t)
  }
  restoreView = {
    z: flight.z,
    orbit,
    yaw,
    elapsed: 0,
    duration: Math.min(4.6, 0.38 + 0.51 * d ** 0.8),
  }
  previous = null
  invalidate()
}
function takeJourney() {
  if (flight.playing) return pauseJourney(true)
  if (flight.checkpoint) return resumeJourney()
  beginTour()
}
function go(z, instant = false, seconds) {
  if (flight.playing) pauseJourney()
  restoreView = null
  const near = view === 'close' && z >= 0 ? nearestPortrait(z).z : z
  flight.travel(near, reduced.matches || instant, seconds)
  if (!flight.move && !gesture && !scrub) updateURL()
  invalidate()
}
function step(direction) {
  const next = stepList().filter((s) => direction * (s.z - flight.goal) > 0.0001)
  go(direction > 0 ? (next[0]?.z ?? LIMIT) : (next.at(-1)?.z ?? flight.minimum))
}
function zoomBy(delta) {
  if (flight.playing) pauseJourney()
  restoreView = null
  if (view === 'close') setView('map')
  flight.wheel(delta, reduced.matches)
  if (!flight.move) updateURL()
  invalidate()
}
play.onclick = takeJourney
pause.onclick = takeJourney
byId('leave-tour').onclick = () => endTour(true)
pin.onclick = () => go(route.anchors[3].z)
byId('mode').onclick = () => setView(view === 'map' ? 'close' : 'map')
byId('home').onclick = () => {
  if (flight.playing || flight.checkpoint) endTour()
  if (view !== 'map') setView('map')
  orbit = [0, 0]
  go(0)
}
meter.onclick = () => togglePanel(panel.hidden)
byId('compare').onclick = () => {
  setView('scale')
  byId('mode').focus({ preventScroll: true })
}
let copyTimer
byId('copy-link').onclick = async () => {
  const link = document.querySelector('link[rel=canonical]').href + updateURL(false)
  const button = byId('copy-link').querySelector('span')
  const fallback = byId('share-url')
  try {
    await navigator.clipboard.writeText(link)
    button.textContent = 'Copied'
    setText('announcement', 'Link to this view copied.')
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => (button.textContent = 'Copy link'), 2100)
  } catch {
    // A local file or an embedded browser may disallow the Clipboard API.
    fallback.value = link
    fallback.hidden = false
    fallback.focus()
    fallback.select()
  }
}
byId('labels').onclick = () => {
  labels = !labels
  byId('labels').setAttribute('aria-pressed', String(labels))
  byId('labels').querySelector('span').textContent = labels ? 'Labels on' : 'Labels off'
  invalidate()
}
document.addEventListener('pointerdown', (e) => {
  if (!panel.hidden && !byId('meter').contains(e.target)) togglePanel(false)
})
window.addEventListener('hashchange', () => {
  if (flight.playing || flight.checkpoint) endTour(false, false)
  useURL()
  paintMode()
  openJourneyLink()
})
const buttons = route.anchors.map((s, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'stop-button'
  b.innerHTML = '<i></i><span>' + s.label + '</span>'
  b.setAttribute('aria-label', 'Go to ' + s.name)
  b.onclick = () => go(route.anchors[i].z)
  byId('landmarks').append(b)
  return b
})
slider.max = String(LIMIT)
slider.step = 'any'
for (let i = 0; i <= 160; i++) {
  const tick = document.createElement('b')
  if (i % 8 === 0) tick.className = 'major'
  byId('ticks').append(tick)
}
const hint = byId('landmark-hint')
const ticks = route.items.map(() => {
  const mark = document.createElement('i')
  byId('waypoints').append(mark)
  return mark
})
let railWidth = 0,
  labelWidths = []
function sizeRail() {
  railWidth = ruler.clientWidth
  ticks.forEach((mark, i) => {
    const s = route.items[i]
    mark.style.left = railZ(s.z) * 100 + '%'
    mark.className = s.i != null ? 'anchor' : s.id === 'jupiter' || s.id === 'saturn' ? 'giant' : ''
  })
  buttons.forEach((b, i) => (b.style.left = railZ(route.anchors[i].z) * 100 + '%'))
  labelWidths = buttons.map((b) => b.querySelector('span').getBoundingClientRect().width)
  forceUI = true
}
function railLabels(active) {
  const extents = []
  const order = new Set([active, 0, 8, 3, 5, 2, 4, 6, 7, 1])
  const visible = new Set()
  for (const i of order) {
    const width = labelWidths[i] || 60
    let left = railZ(route.anchors[i].z) * railWidth - width * 0.5
    if (w <= 619 && i === 0) left = -6
    if (w <= 619 && i === 8) left = railWidth + 6 - width
    const right = left + width
    const margin = w < 620 ? 12 : 7
    if (extents.some(([a, b]) => a - margin < right && left < b + margin)) continue
    if (w < 620 && i !== active && i !== 0 && i !== 8 && i !== 3) continue
    extents.push([left, right])
    visible.add(i)
  }
  buttons.forEach((b, j) => {
    b.setAttribute('aria-current', String(j === active))
    b.classList.toggle('hide-label', !visible.has(j))
  })
}
function syncUI(m, force = forceUI) {
  const { z, goal, playing } = flight
  const anchor = nearestAnchor(z)
  const chapter = chapterAt(route.items, z)
  const { item: current, opacity } = chapter
  const next = view === 'map' ? current : view === 'close' ? nearestPortrait(z) : anchor
  const isMoving = playing || flight.move || scrub || hold?.started || gesture?.action === 'zoom'
  if (next !== item || force) {
    item = next
    if (view === 'map') byId('mode').title = 'Inspect ' + nearestPortrait(z).name
    setText('title', item.name)
    setText('region', item.tag)
    setText('value', fmtMetric(item))
    setText('measure-name', item.measure)
    setText(
      'copy',
      view === 'close' && item.id === 'jupiter'
        ? 'Voyager 1 discovered active volcanoes on Jupiter’s moon Io. Jupiter’s gravity also gave the probe the speed it needed to reach Saturn.'
        : item.copy
    )
    story.dataset.subject = item.id
    refreshDistance()
    const l = item.name.length
    story.dataset.length = l > 12 ? 'long' : l > 9 ? 'wide' : l > 5 ? 'medium' : 'short'
    document
      .querySelector('.stat use')
      .setAttribute('href', [0, 5, 7, 8].includes(item.i) ? '#dimension' : '#range')
  }
  const merged = m.range * m.scale < 1
  if (view === 'map') {
    if (item.id === 'dark') {
      setText(
        'copy',
        merged
          ? 'Earth and Voyager 1 are now less than a pixel apart. Even a year of travel at light speed falls short of the nearest star.'
          : item.copy
      )
    }
    story.style.opacity = playing || flight.checkpoint ? 0 : isMoving ? Math.max(0.42, opacity) : 1
    if (playing || flight.checkpoint) {
      const cue = tourCaption(route, flight.path, flight.t, m.ref, chapter)
      const away = flight.checkpoint && Math.abs(z - flight.checkpoint.z) > 0.00001
      setText('caption', away ? item.name + '  ·  1 px ≈ ' + formatSpan(1 / m.scale) : cue.text)
      byId('caption').style.opacity = playing ? cue.opacity : 1
    }
    const stats = readings(z, m.ref, w)
    const keys = ['pixel', 'extent', 'light-crossing', 'one-pixel', 'earth-count', 'zoom-factor']
    for (let i = 0; i < (panel.hidden ? 1 : 6); i++) setText(keys[i], stats[i])
    root.setAttribute(
      'aria-label',
      item.name +
        '. One pixel represents ' +
        stats[0] +
        (merged ? '. Earth and Voyager 1 share one pixel.' : '')
    )
  } else {
    story.style.opacity = 1
    root.setAttribute(
      'aria-label',
      view === 'scale' ? 'A measured ruler spanning ' + formatSpan(m.span) : 'Close-up of ' + next.name
    )
  }
  if (playing || flight.checkpoint) setText('elapsed', formatClock(flight.t))
  const action =
    goal >= LIMIT - 1e-5 ? 'Replay journey' : z <= 0.00001 ? 'Take the journey' : 'Resume journey'
  if (play.querySelector('span').textContent !== action) play.querySelector('span').textContent = action
  byId('in').disabled = goal <= flight.minimum + 0.00001
  byId('out').disabled = goal >= LIMIT - 0.00001
  if (anchor.i !== currentAnchor || force) {
    currentAnchor = anchor.i
    railLabels(anchor.i)
  }
  const u = railZ(z)
  buttons.forEach((b, i) => b.classList.toggle('passed', route.anchors[i].z < z - 0.00001))
  ruler.classList.toggle('between', Math.abs(u - railZ(anchor.z)) * railWidth > 15)
  ruler.style.setProperty('--pos', u * 100 + '%')
  slider.value = String(Math.max(0, z))
  slider.setAttribute('aria-valuetext', item.name + ', ' + formatSpan(m.span))
  forceUI = false
}

function invalidate() {
  dirty = true
  if (raf == null && !document.hidden) raf = requestAnimationFrame(tick)
}
function resize() {
  w = Math.max(1, root.clientWidth)
  h = Math.max(1, root.clientHeight)
  measureLookHint()
  dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt((mode === 'live' ? 4200000 : 1480000) / (w * h)))
  renderRatio = Math.min(dpr, Math.sqrt((mode === 'software' ? 1280000 : 3900000) / (w * h)))
  marks.width = Math.round(w * dpr)
  marks.height = Math.round(h * dpr)
  sky.width = Math.round(w * renderRatio)
  sky.height = Math.round(h * renderRatio)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  sizeRail()
  invalidate()
}

const preview = {
  frame: [1, 1],
  subject(k, { x, y, r, alpha }) {
    billboard(ctx, back.portrait(k), [x, y], (r * 1024) / 504, alpha, 0, 1760 / 2048)
  },
  glow() {},
}
// SwiftShader can take longer to paint a full WebGL frame than the motion
// lasts. Cache only the spinning Earth and keep the map on the same fast
// projection during motion and at rest. No switches to a different scene.
let cachedEarth
function updateEarth(m) {
  if (mode !== 'software' || m.earthR < 29 || !scene) return
  const phi = m.orbit[0],
    beta = m.orbit[1]
  if (cachedEarth && Math.abs(cachedEarth.phi - phi) < 0.001 && Math.abs(cachedEarth.beta - beta) < 0.001)
    return
  if (!cachedEarth && !phi && !beta) return
  const size = Math.min(sky.width, sky.height, 1024)
  const gl = scene.gl
  gl.viewport(0, 0, size, size)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  scene.time = 0
  scene.frame = [size, size]
  scene.subject(0, { x: size / 2, y: size / 2, r: size * 0.315, orbit: m.orbit })
  const image = cachedEarth?.image || document.createElement('canvas')
  image.width = image.height = size
  image.getContext('2d').drawImage(sky, 0, sky.height - size, size, size, 0, 0, size, size)
  cachedEarth = { image, phi, beta }
}
// These magnified views are accessible only by explicitly inspecting a
// landmark. The map never follows this transition or changes its scale.
function inspect(scene, z, progress) {
  const [sun, probe] = route.anchors.slice(2, 4)
  if (z <= sun.z || z >= probe.z) return portrait(scene, { progress, orbit: closeOrbit })
  const list = route.portraits.filter((p) => p.z >= sun.z && p.z <= probe.z)
  const i = list.findIndex((p) => p.z >= z)
  const fraction = (z - list[i - 1].z) / (list[i].z - list[i - 1].z)
  const { x, y, r } = layout(...scene.frame)
  const ease = smooth(0, 1, fraction)
  for (const j of [i - 1, i]) {
    const k = [2, 9, 10, 3][j]
    const amount = j === i ? ease : 1 - ease
    if (amount < 0.001) continue
    const size = [0.87, 0.89, 0.74, 1.06][j]
    scene.subject(k, { x, y, r: r * size * (0.72 + 0.28 * amount), alpha: amount, orbit: closeOrbit })
  }
}
// The map does not need the full spacecraft mesh. The distant matter
// simulation is only visible near the end. Start loading it several decades
// of zoom ahead so it is ready without competing with the first view.
function detailReady(m) {
  const needsProbe = view === 'close' && m.z > saturnZ && m.z < route.anchors[4].z
  const needsWeb = view === 'map' ? m.z > 18.22 : m.z > route.anchors[6].z
  const request = (key, task) => {
    if (scene[key]) return
    scene[key] = task()
      .catch((error) => console.warn('Using the rendered portrait.', error))
      .then(invalidate)
  }
  if (
    view === 'close' &&
    Math.max(flight.goal, m.z) > route.anchors[2].z &&
    Math.min(flight.goal, m.z) < route.anchors[4].z
  ) {
    request('probeTask', () => scene.load(['probe']))
  }
  if (Math.max(m.z, flight.goal) > 11) request('webTask', () => scene.deep.load())
  return (!needsProbe || !!scene.probe) && (!needsWeb || !!scene.deep.webVAO)
}
function render(m) {
  targets = []
  ctx.clearRect(0, 0, w, h)
  const gpu = mode === 'live' || (mode === 'software' && view === 'close' && !flight.move && !scrub)
  const primary =
    gpu &&
    detailReady(m) &&
    (loaded || (view === 'map' && (m.z < 0.84 || (m.z < 11 && !!scene.images.moon && !!scene.images.sun))))
  app.classList.toggle('scrubbing', !primary)
  field.light = primary && view === 'map' ? field.gpu : field.cpu
  if (view === 'map') {
    if (primary) back.gpu(scene, m)
    else {
      updateEarth(m)
      back.canvas(ctx, m, byId('initial'), cachedEarth?.image)
    }
    targets = chart(ctx, m, field, labels).targets
  } else {
    const progress = m.z < 0 ? m.z : progressAt(stops, m.span)
    const scaling = view === 'scale'
    if (primary) {
      scene.start({
        time: seconds,
        progress,
        dark: scaling ? 0.49 : 0,
        dim: scaling ? 0.31 : 1,
        stars: scaling ? 0.62 : 1,
        pixel: renderRatio,
      })
    }
    if (!primary) {
      back.canvas(ctx, { ...m, z: Math.min(m.z, 10) }, null, null, true)
      if (scaling) {
        ctx.fillStyle = '#010614a9'
        ctx.fillRect(0, 0, w, h)
      }
    }
    preview.frame = [w, h]
    if (scaling) {
      const result = drawRuler(ctx, primary ? scene : preview, {
        w,
        h,
        stops,
        progress,
        dpr: primary ? renderRatio : 1,
        time: seconds,
      })
      setText('measure-title', result.title)
      setText('span', result.label)
      setText('ratio', result.ratio)
    } else inspect(primary ? scene : preview, m.z, progress)
  }
  if (view === 'map' && labels && m.z < 0.31 && !flight.playing && flight.cinema < 0.16) {
    launchArc(ctx, {
      w,
      h,
      frame: { x: m.origin[0], y: m.origin[1], r: m.earthR },
      orbit: primary || mode === 'software' ? orbit : [0, 0],
      time: primary ? seconds : 0,
      progress: m.z * 0.7,
      pin,
      compact: reduced.matches,
    })
  } else pin.hidden = true
}
function tick(now) {
  raf = null
  if (document.hidden || film.open || details.open) {
    previous = null
    return
  }
  const dt = previous === null ? 0 : Math.max(0, (now - previous) / 1000)
  previous = now
  if (now - lastRefresh > 60000) {
    const atProbe = Math.abs(flight.z - route.anchors[3].z) < 0.000001 && !flight.move && !flight.playing
    route = journey()
    stops = route.stops
    flight.path = tourPath(route)
    if (atProbe && !flight.checkpoint) flight.place(route.anchors[3].z)
    sizeRail()
    dirty = true
    lastRefresh = now
  }
  const wasPlaying = flight.playing
  if (hold?.started) {
    flight.place(flight.z + hold.dir * dt * 0.47)
    dirty = true
  }
  if (restoreView) advanceReturn(dt)
  else if (flight.tick(dt, reduced.matches)) {
    if (wasPlaying) endTour(true)
    else if (!scrub && !gesture) updateURL()
    dirty = true
  }
  if (flight.playing && now - lastURL > 950) updateURL(false)
  const moving =
    flight.move ||
    flight.playing ||
    restoreView ||
    (!flight.checkpoint && flight.cinema !== 0) ||
    hold?.started
  if (!reduced.matches && !flight.checkpoint)
    seconds += Math.min(dt, 0.08) / (flight.playing ? TIME_SCALE : 1)
  const animate =
    !flight.checkpoint && !reduced.matches && (mode === 'live' || view === 'map' || view === 'scale')
  if (dirty || moving || (animate && now - lastPaint >= 1000 / (mode === 'live' ? 36 : 24))) {
    const m = currentCamera()
    if (dirty || moving || forceUI) syncUI(m)
    render(m)
    updateSound(m.z)
    lastPaint = now
    dirty = false
  }
  // Returning to the tour can invalidate the view from inside this tick.
  // Let that request drive the next frame so resumes never fork the loop.
  if (moving || animate) {
    if (raf == null) raf = requestAnimationFrame(tick)
  } else previous = null
}
function fallback(reason) {
  mode = 'fallback'
  loaded = false
  cachedEarth = null
  app.classList.add('fallback')
  app.classList.remove('ready')
  mapReady(back.load())
  resize()
  console.warn('Using Canvas projection.', reason.message)
  invalidate()
}
async function boot() {
  try {
    const current = (scene = new Scene(sky, { compact: w < 900, transparent: true }))
    const driver = scene.gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = driver && scene.gl.getParameter(driver.UNMASKED_RENDERER_WEBGL)
    const software = /swiftshader|llvmpipe|software/i.test(gpu)
    if (software) current.compact = true
    const surfaces = software ? back.load() : Promise.resolve()
    mapReady(surfaces)
    await Promise.all([current.init({ probe: false }), surfaces])
    if (scene !== current || mode === 'fallback') return
    const rest = scene.rest({ web: false })
    if (flight.z > 0.01) await rest
    if (scene !== current || mode === 'fallback') return
    if (!software) field.attach(current.gl)
    mode = software ? 'software' : 'live'
    app.classList.add('ready')
    resize()
    openJourneyLink()
    await rest
    if (scene !== current || mode === 'fallback') return
    loaded = true
    invalidate()
  } catch (e) {
    fallback(e)
  }
}
sky.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  fallback(new Error('Graphics context lost'))
})
sky.addEventListener('webglcontextrestored', () => {
  mode = 'loading'
  app.classList.remove('fallback')
  boot()
})
window.addEventListener('resize', resize)
// Store only a local timestamp. A reload during a visit keeps the previous
// comparison available. Private browsing can disable storage altogether.
function previousVisit(now) {
  const key = 'voyager.visits'
  try {
    const [last, earlier] = JSON.parse(localStorage.getItem(key) || '[]')
    const previous = now - last >= 1800000 ? last : earlier
    localStorage.setItem(key, JSON.stringify([now, previous]))
    return Number.isFinite(previous) && previous < now ? previous : null
  } catch {
    return null
  }
}
const priorVisit = previousVisit(Date.now())
const kmText = (km) => Math.round(km).toLocaleString('en-US') + ' km'
const dateText = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
function refreshDistance(notes = details.open) {
  const onTracker = item?.id === 'earth' || item?.id === 'voyager'
  const progress = byId('visit-progress')
  if (!onTracker) progress.hidden = true
  if (!notes && !onTracker) return
  const now = Date.now()
  const since = priorVisit && tracker(now, priorVisit).sunChange
  if (onTracker) {
    progress.hidden = !since
    if (since) setText('visit-km', '+' + kmText(since))
  }
  const v = tracker(now)
  const day = dateText.format(v.date)
  const distance = kmText(v.km)
  const delay = lightTime(v.lightSeconds)
  const solar = kmText(v.sunKm)
  const change = v.sunChange == null ? '' : kmText(v.sunChange)
  if (item?.id === 'earth' && !v.limited) {
    setText(
      'copy',
      'Voyager 1 left Earth on September 5, 1977. It’s now an estimated ' + distance + ' away.'
    )
  } else if (item?.id === 'voyager') {
    setText('region', (v.limited ? 'Estimate' : 'Live estimate') + ' · ' + day)
    setText('value', distance)
    setText(
      'copy',
      solar +
        ' from the Sun\n' +
        (change ? '+' + change + ' in the last 24 h\n' : '') +
        'Signal to Earth · ' +
        delay
    )
  }
  if (!notes) return
  const stamp = new Date(v.date).toISOString().slice(11, 19)
  setText('epoch', 'Estimate · ' + day + ' · ' + stamp + ' UTC')
  setText('earth-km', distance)
  setText('sun-km', solar)
  setText('delay', delay)
  const direction = v.earthChange < 0 ? ' closer to Earth' : ' farther from Earth'
  setText(
    'daily',
    change
      ? 'Over the last 24 hours, Voyager moved ' +
          change +
          ' farther from the Sun and ' +
          kmText(Math.abs(v.earthChange)) +
          direction +
          '.'
      : 'Showing the nearest available prediction.'
  )
  byId('returning').hidden = !since
  if (since)
    setText(
      'returning',
      'Since your last visit on ' +
        dateText.format(priorVisit) +
        ', Voyager has moved another ' +
        kmText(since) +
        ' away from the Sun.'
    )
}
setInterval(() => {
  if (!document.hidden && !film.open) refreshDistance()
}, 1000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    lastRefresh = -Infinity
    refreshDistance()
  }
  previous = null
  syncSound()
  invalidate()
})
reduced.addEventListener('change', invalidate)
setInterval(() => {
  if (!document.hidden && performance.now() - lastRefresh >= 60000) invalidate()
}, 60000)

app.addEventListener(
  'wheel',
  (e) => {
    if (film.open || details.open || panel.contains(e.target)) return
    e.preventDefault()
    const v = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    const amount = v * (e.deltaMode === 1 ? 27 : e.deltaMode === 2 ? 450 : 1)
    const n = clamp(amount * (e.ctrlKey ? 0.0062 : 0.00165), -0.57, 0.57)
    if (n) zoomBy(n)
  },
  { passive: false }
)

function holdZoom(el, dir) {
  const finish = (e) => {
    if (!hold || hold.id !== e.pointerId) return
    clearTimeout(hold.timer)
    const started = hold.started
    hold = null
    if (started) updateURL()
    else if (e.type === 'pointerup') step(dir)
    invalidate()
  }
  el.onpointerdown = (e) => {
    if (hold || e.button !== 0) return
    restoreView = null
    el.setPointerCapture(e.pointerId)
    hold = {
      id: e.pointerId,
      dir,
      started: false,
      timer: setTimeout(() => {
        if (view === 'close') setView('map')
        flight.stop()
        hold.started = true
        previous = null
        invalidate()
      }, 320),
    }
  }
  el.onpointerup = el.onpointercancel = el.onlostpointercapture = finish
  el.onclick = (e) => {
    if (!e.detail) step(dir)
  }
}
holdZoom(byId('in'), -1)
holdZoom(byId('out'), 1)
function toRail(e) {
  const u = clamp((e.clientX - scrub.left) / scrub.width)
  return u * LIMIT
}
// Labels preview the actual destination of a click. Scrubbing always
// follows the pointer exactly, even across closely spaced landmarks.
function snap(z, width) {
  const item = closest(stepList(), z)
  return view === 'close' || (Math.abs(z - item.z) * width) / LIMIT < 13 ? item : null
}
function hideHint() {
  hint.hidden = true
}
function showHint(e) {
  if (e.pointerType !== 'mouse' || flight.playing || !panel.hidden) return hideHint()
  const { left, width } = slider.getBoundingClientRect()
  const item = snap(clamp((e.clientX - left) / width) * LIMIT, width)
  if (!item) return hideHint()
  setText('landmark-hint', item.name)
  hint.style.left = railZ(item.z) * 100 + '%'
  hint.hidden = false
  const half = hint.offsetWidth / 2
  const x = railZ(item.z) * width
  hint.style.setProperty('--nudge', clamp(x, half, width - half) - x + 'px')
}
slider.onpointerleave = hideHint
slider.onblur = hideHint
slider.onpointerdown = (e) => {
  if (e.button !== 0 || scrub) return
  e.preventDefault()
  hideHint()
  slider.focus({ preventScroll: true })
  if (flight.playing) pauseJourney()
  restoreView = null
  flight.stop()
  const { left, width } = slider.getBoundingClientRect()
  scrub = { id: e.pointerId, x: e.clientX, left, width, dragged: false }
  slider.setPointerCapture(e.pointerId)
}
slider.onpointermove = (e) => {
  if (!scrub) return showHint(e)
  if (e.pointerId !== scrub?.id) return
  if (!scrub.dragged && Math.abs(e.clientX - scrub.x) < 3) return
  scrub.dragged = true
  if (view === 'close') setView('map')
  flight.place(toRail(e))
  invalidate()
}
function releaseRail(e) {
  if (e.pointerId !== scrub?.id) return
  const { dragged, width } = scrub
  const z = e.type === 'pointerup' ? toRail(e) : flight.z
  scrub = null
  if (dragged) {
    go(z, true)
    return
  }
  go(snap(z, width)?.z ?? z)
}
slider.onpointerup = slider.onpointercancel = slider.onlostpointercapture = releaseRail
slider.oninput = () => {
  if (!scrub) go(+slider.value, true)
}
function spread() {
  const [a, b] = pointers.values()
  return Math.max(4, dist(a, b))
}
function hit(x, y) {
  return targets.find(
    ({ box: [l, t, r, b], p }) =>
      (x >= l - 7 && x <= r + 7 && y >= t - 8 && y <= b + 8) || dist(p, [x, y]) < 11
  )
}
// The scene handles taps and drags via pointer events. Suppress the native
// fling recognizer here so the next tap can reach Resume or Exit immediately.
root.addEventListener(
  'touchstart',
  (event) => {
    if (flight.checkpoint && event.cancelable) event.preventDefault()
  },
  { passive: false }
)
root.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || scrub) return
  const pauseOnly = flight.playing || flight.move?.kind === 'glide'
  if (flight.playing) pauseJourney()
  restoreView = null
  flight.stop()
  pointers.set(e.pointerId, [e.clientX, e.clientY])
  root.setPointerCapture(e.pointerId)
  app.classList.add('drag')
  const pinch = pointers.size > 1
  if (pinch && view === 'close') setView('map')
  gesture = {
    x: e.clientX,
    y: e.clientY,
    z: flight.z,
    pauseOnly,
    pinch,
    distance: pinch ? spread() : 0,
    sampledAt: e.timeStamp,
    velocity: 0,
    action: pinch ? 'zoom' : null,
    start: (view === 'close' ? closeOrbit : orbit).slice(),
  }
})
root.addEventListener('pointermove', (e) => {
  const g = gesture
  if (!g || !pointers.has(e.pointerId)) {
    if (e.pointerType === 'mouse')
      root.classList.toggle('target', !flight.checkpoint && !!hit(e.clientX, e.clientY))
    return
  }
  pointers.set(e.pointerId, [e.clientX, e.clientY])
  if (g.pinch) {
    if (pointers.size >= 2) flight.place(g.z - Math.log10(spread() / g.distance))
  } else {
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y
    if (!g.action && Math.hypot(dx, dy) > 5) {
      g.action =
        !flight.checkpoint && (view === 'scale' || Math.abs(dy) > Math.abs(dx) * 1.08) ? 'zoom' : 'rotate'
      if (g.action === 'zoom' && view === 'close') {
        setView('map')
        g.z = flight.z
      }
    }
    if (g.action === 'zoom') {
      const delta = view === 'scale' && Math.abs(dx) > Math.abs(dy) ? dx : -dy
      const prevZ = flight.z
      flight.place(g.z + delta / Math.min(360, h * 0.39))
      const dt = Math.max(1, e.timeStamp - g.sampledAt) / 1000
      const speed = (flight.z - prevZ) / dt
      // Smooth input samples over roughly 40 ms, independent of event rate.
      g.velocity += (speed - g.velocity) * (1 - Math.exp(-dt * 24))
      g.sampledAt = e.timeStamp
    } else if (g.action === 'rotate') {
      const r = Math.max(110, layout(w, h).r)
      const a = g.start[0] - (dx / r) * (view === 'map' ? 0.62 : 1),
        b = clamp(g.start[1] + dy / r, -1.19, 1.19)
      if (view === 'close') closeOrbit = [a, b]
      else orbit = [a, b]
    }
  }
  invalidate()
})
function release(e) {
  pointers.delete(e.pointerId)
  if (pointers.size || !gesture) return
  const g = gesture
  gesture = null
  app.classList.remove('drag')
  if (
    e.type === 'pointerup' &&
    e.pointerType === 'touch' &&
    view === 'map' &&
    g.action === 'zoom' &&
    !g.pinch
  ) {
    const freshness = clamp(1 - (e.timeStamp - g.sampledAt) / 100)
    flight.glide(g.velocity * freshness, reduced.matches)
    if (flight.move) previous = null
  }
  if (g.action === 'rotate') {
    if (view === 'close') closeOrbit = stablePose(closeOrbit)
    else orbit = stablePose(orbit)
  }
  if (!g.action && !g.pauseOnly && e.type === 'pointerup') {
    const target = !flight.checkpoint && hit(e.clientX, e.clientY)
    if (target) setView('close', target.index)
    else if (
      lastTap &&
      e.timeStamp - lastTap.time < 370 &&
      dist([e.clientX, e.clientY], lastTap.point) < 24
    ) {
      orbit = closeOrbit = [0, 0]
      lastTap = null
    } else lastTap = { time: e.timeStamp, point: [e.clientX, e.clientY] }
  }
  if (!flight.move) updateURL()
  invalidate()
}
root.onpointerup = root.onpointercancel = root.onlostpointercapture = release
root.ondblclick = () => {
  orbit = closeOrbit = [0, 0]
  updateURL()
  invalidate()
}
window.addEventListener('keydown', (e) => {
  if (
    details.open ||
    film.open ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    (e.target.id === 'share-url' && e.key !== 'Escape')
  )
    return
  if (flight.checkpoint && e.key.startsWith('Arrow')) {
    e.preventDefault()
    restoreView = null
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    orbit = stablePose([orbit[0] - dx * 0.13, clamp(orbit[1] + dy * 0.09, -1.19, 1.19)])
    updateURL(false)
    invalidate()
    return
  }
  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowDown':
    case 'PageDown':
    case '-':
    case '_':
      step(1)
      break
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'PageUp':
    case '=':
    case '+':
      step(-1)
      break
    case 'Home':
      go(0)
      break
    case 'End':
      go(LIMIT)
      break
    case ' ':
      if (e.target.closest('button') && !flight.playing) return
      takeJourney()
      break
    case 'Escape':
      if (flight.playing || flight.checkpoint) endTour(true)
      else if (!panel.hidden) {
        togglePanel(false)
        meter.focus()
      } else if (view !== 'map') setView('map')
      else {
        orbit = [0, 0]
        updateURL()
        invalidate()
      }
      break
    default:
      return
  }
  e.preventDefault()
})

const ambient = byId('ambience')
ambient.volume = 0.54
let sound = false,
  harmonics
function updateSound(z) {
  if (sound) harmonics?.at(z, route.anchors[3].z)
}
function syncSound() {
  byId('sound').setAttribute('aria-pressed', String(sound))
  byId('sound').querySelector('.sound-label').textContent = sound ? 'Sound on' : 'Sound off'
  byId('sound').title = 'Turn sound ' + (sound ? 'off' : 'on')
  byId('sound').setAttribute('aria-label', sound ? 'Sound on' : 'Sound off')
  const active = sound && !film.open && !document.hidden
  if (active && !harmonics && window.AudioContext && window.StereoPannerNode) {
    try {
      harmonics = new Harmonics()
    } catch {}
  }
  harmonics?.setActive(active)
  if (active) {
    updateSound(flight.z)
    ambient.play().catch((e) => {
      if (e.name === 'AbortError') return
      sound = false
      syncSound()
      byId('announcement').textContent = 'Sound could not start on this device.'
    })
  } else ambient.pause()
}
byId('sound').onclick = () => {
  sound = !sound
  syncSound()
}
function filmError() {
  byId('film-status').hidden = false
}
movie.querySelector('source').addEventListener('error', filmError)
movie.addEventListener('error', filmError)
movie.addEventListener('playing', () => {
  byId('film-status').hidden = true
})
const filmAsset = (name) => String(new URL('../assets/' + name, import.meta.url))
const films = {
  journey: {
    name: 'journey.mp4',
    poster: 'journey.jpg',
    captions: 'journey.vtt',
    download: 'Voyager-Journey.mp4',
    label: 'A two-minute journey from Earth to the observable universe',
  },
  zoom: {
    name: 'voyager.mp4',
    poster: 'cover.jpg',
    captions: 'captions.vtt',
    download: 'Voyager-1.mp4',
    label: 'From Earth to the observable universe',
  },
  flybys: {
    name: 'flybys.mp4',
    poster: 'flybys.jpg',
    captions: 'flybys.vtt',
    download: 'Voyager-Flybys.mp4',
    label: 'Voyager 1 flybys',
  },
}
// A full-width 16:9 picture can make the on-screen words smaller than 8 px
// on a phone. Use the same timed text at reading size beneath the picture.
const smallPicture = matchMedia('(max-width: 700px) and (max-aspect-ratio: 5/6) and (min-height: 460px)')
function updateFilmCue() {
  const slot = byId('film-cue')
  slot.hidden = !smallPicture.matches || film.dataset.film !== 'journey'
  if (slot.hidden) return
  const track = movie.querySelector('track').track
  const cue = track.activeCues?.[0] ?? (movie.ended ? track.cues?.[track.cues.length - 1] : null)
  const [metric, line] = cue?.text.split('\n') || []
  setText('film-metric', metric?.replace(/^\[[^\]]+\]\s*/, '') || '')
  setText('film-line', line || '')
}
function prepareFilmCue() {
  if (!film.open) return
  const track = movie.querySelector('track').track
  track.oncuechange = updateFilmCue
  if (film.dataset.film === 'journey' && smallPicture.matches && track.mode === 'disabled')
    track.mode = 'hidden'
  updateFilmCue()
}
smallPicture.addEventListener('change', prepareFilmCue)
movie.addEventListener('seeked', updateFilmCue)
movie.addEventListener('ended', updateFilmCue)
function startMovie(at = 0) {
  // A poster downloads even when a video with preload="none" is hidden.
  if (!movie.poster) movie.poster = filmAsset(films[film.dataset.film].poster)
  if (movie.error) movie.load()
  movie.currentTime = at
  prepareFilmCue()
  movie.play().catch((e) => {
    // The native controls remain available if the browser requires a second tap.
    if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') filmError()
  })
}
function chooseFilm(key) {
  if (film.dataset.film === key) return
  const selected = films[key]
  movie.pause()
  film.dataset.film = key
  for (const id of Object.keys(films)) byId(id + '-film').setAttribute('aria-pressed', String(id === key))
  byId('film-status').hidden = true
  byId('look-film').hidden = key !== 'journey'
  setText('film-format', key === 'journey' ? 'Widescreen · 2 min' : 'Portrait · 36 sec')
  const source = filmAsset(selected.name)
  movie.querySelector('source').src = source
  movie.poster = filmAsset(selected.poster)
  const prev = movie.querySelector('track')
  const mode = prev.track.mode
  const track = prev.cloneNode()
  track.src = filmAsset(selected.captions)
  prev.replaceWith(track)
  track.track.mode = mode
  movie.setAttribute('aria-label', selected.label)
  film.querySelectorAll('a[download]').forEach((a) => {
    a.href = source
    a.download = selected.download
  })
  movie.load()
}
for (const key of Object.keys(films))
  byId(key + '-film').onclick = () => {
    if (film.dataset.film === key) return
    chooseFilm(key)
    startMovie()
  }
byId('watch').onclick = () => {
  if (flight.playing || flight.checkpoint) endTour()
  chooseFilm('journey')
  film.showModal()
  syncSound()
  startMovie()
}
byId('look-film').onclick = () => {
  const time = clamp(movie.currentTime || 0, 0, DURATION - 1 / 30)
  movie.pause()
  film.close()
  orbit = [0, 0]
  seconds = time / TIME_SCALE
  flight.cinema = 1
  beginTour(time)
  pauseJourney(true, true)
}
byId('about').onclick = () => {
  if (flight.playing) pauseJourney()
  const s = item
  byId('entry').textContent = s.name
  byId('entry-text').textContent = s.note
  refreshDistance(true)
  byId('credits').innerHTML = credits
  details.showModal()
  details.querySelector('.sheet').scrollTop = 0
}
for (const modal of [film, details]) {
  modal.querySelector('[data-close]').onclick = () => modal.close()
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.close()
  })
  modal.addEventListener('close', () => {
    previous = null
    movie.pause()
    syncSound()
    invalidate()
  })
}
const fsButton = byId('fullscreen')
if (!document.fullscreenEnabled) fsButton.hidden = true
fsButton.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    fsButton.hidden = true
  }
}
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement
  fsButton.querySelector('use').setAttribute('href', full ? '#shrink' : '#expand')
  fsButton.title = full ? 'Exit fullscreen' : 'Enter fullscreen'
  fsButton.setAttribute('aria-label', fsButton.title)
})

// Draw the measured map as soon as its first assets arrive. Surface textures
// and dense catalogs progressively replace the initial static Earth.
const atlas = field
  .load()
  .catch((error) => console.warn(error))
  .then(invalidate)
byId('initial')
  .decode()
  .then(invalidate)
  .catch(() => {})
// A shared tour link waits for the sky and rendering path. Respect
// reduced motion and leave the play button in control on those devices.
function openJourneyLink() {
  if (location.hash !== '#journey' || reduced.matches || flight.playing || film.open || details.open) return
  if (!app.classList.contains('mapped') || mode === 'loading') return
  if (!flight.move && !gesture && !scrub && !hold && flight.z === 0 && view === 'map') takeJourney()
}
function mapReady(surfaces) {
  Promise.all([surfaces, atlas]).then(() => {
    app.classList.add('mapped')
    openJourneyLink()
    invalidate()
  })
}
resize()
paintMode()
document.fonts.ready.then(() => {
  sizeRail()
  invalidate()
})
requestAnimationFrame(boot)
