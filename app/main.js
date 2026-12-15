import { Scene, layout, portrait } from './scene.js'
import { launchArc, drawRuler } from './measure.js'
import { LAST, clamp, mix, smooth, landmarks, lightTime, voyager, spanAt, formatSpan } from './scales.js'
import { credits } from './sources.js'

const byId = (id) => document.getElementById(id)
const app = byId('app'),
  root = byId('viewport'),
  sky = byId('sky'),
  marks = byId('marks')
const ctx = marks.getContext('2d'),
  story = byId('story'),
  pin = byId('probe-tag')
const ruler = document.querySelector('.ruler'),
  slider = byId('slider'),
  poster = byId('posters')
const film = byId('film'),
  movie = film.querySelector('video'),
  details = byId('details')
const controlsCopy = byId('instructions').textContent
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let stops = landmarks()
let scale = false,
  p = 0,
  target = 0,
  selected = -1,
  transition = null
let spin = [0, 0],
  drift = [0, 0],
  driftGoal = [0, 0]
let w = 0,
  h = 0,
  dpr = 1,
  renderRatio = 1,
  trackWidth = 0
let scene,
  mode = 'loading',
  seconds = 0,
  dirty = true,
  loaded = false
let previous = 0,
  lastPaint = 0,
  raf,
  settleTimer,
  lastRefresh = 0
const pointers = new Map()
let gesture = null,
  lastTap = null,
  movingSlider = false,
  scrubStart = null,
  tour = null
let motionP = p,
  velocity = 0,
  lastTransition = 0

const playZoom = byId('tour')
function displayTour() {
  const label = tour ? 'Pause zoom' : p >= LAST ? 'Replay zoom' : 'Auto zoom'
  playZoom.hidden = !scale
  playZoom.setAttribute('aria-pressed', String(!!tour))
  playZoom.querySelector('span').textContent = label
  playZoom.querySelector('use').setAttribute('href', tour ? '#pause' : '#play')
}
function pauseTour() {
  if (!tour) return
  tour = null
  target = p
  displayTour()
}
function advanceTour(dt) {
  // Stop at each measured landmark, then multiply the span continuously.
  tour.elapsed += dt
  const u = clamp((tour.elapsed - tour.hold) / tour.duration)
  p = target = mix(tour.from, tour.to, smooth(0, 1, u))
  if (u >= 1) {
    if (p >= LAST) {
      pauseTour()
    } else {
      tour = { from: p, to: p + 1, elapsed: 0, hold: 1.6, duration: 4.6 }
    }
  }
  updateStory()
  if (u >= 1) recordLocation()
  dirty = true
}
playZoom.onclick = () => {
  clearTimeout(settleTimer)
  transition = null
  if (tour) {
    pauseTour()
    recordLocation()
    return
  }
  if (p >= LAST - 0.0001) go(0, { instant: true })
  const to = Math.floor(p) + 1
  tour = { from: p, to, elapsed: 0, hold: p % 1 === 0 ? 0.82 : 0, duration: Math.max(0.6, 4.6 * (to - p)) }
  displayTour()
  invalidate()
}
function selectLocation() {
  const hash = location.hash.slice(1)
  scale = hash.startsWith('scale/')
  const key = scale ? hash.slice(6) : hash
  if (scale && /^\d(?:\.\d+)?$/.test(key)) p = clamp(Number(key), 0, LAST)
  else
    p = Math.max(
      0,
      stops.findIndex((s) => s.id === key)
    )
  target = p
}
selectLocation()

const buttons = stops.map((s, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'stop-button'
  b.style.left = (i / LAST) * 100 + '%'
  b.innerHTML = '<i></i><span>' + s.label + '</span>'
  b.setAttribute('aria-label', 'Go to ' + s.name)
  b.addEventListener('click', () => go(i))
  byId('landmarks').append(b)
  return b
})
for (let i = 0; i <= 16 * LAST; i++) {
  const tick = document.createElement('b')
  if (i % 16 === 0) tick.className = 'stop'
  else if (i % 4 === 0) tick.className = 'major'
  byId('ticks').append(tick)
}

function announce(i) {
  const s = stops[i]
  byId('announcement').textContent =
    scale && !Number.isInteger(p)
      ? 'Ruler span ' + formatSpan(spanAt(stops, p))
      : s.name + ', ' + s.metric + ' ' + s.unit + ' ' + s.measure
}
const setText = (id, text) => {
  const el = byId(id)
  if (el.textContent !== text) el.textContent = text
}
function updateStory(force = false) {
  const i = clamp(Math.round(p), 0, LAST)
  if (selected !== i || force) {
    selected = i
    displayTour()
    const s = stops[i]
    byId('title').textContent = s.name
    byId('region').textContent = s.tag
    byId('copy').textContent = s.copy
    story.dataset.length =
      s.name.length > 12 ? 'long' : s.name.length > 9 ? 'wide' : s.name.length > 5 ? 'medium' : 'short'
    document
      .querySelector('.stat use')
      .setAttribute('href', [1, 2, 3, 4, 6].includes(i) ? '#range' : '#dimension')
    if (!scale) root.setAttribute('aria-label', 'View of ' + s.name + ' in space')
    buttons.forEach((b, j) => {
      b.setAttribute('aria-current', String(j === i))
      b.classList.toggle('passed', j < i)
      b.classList.toggle('hide-label', j !== i && Math.abs(j - i) === 1 && (w < 620 || i % 2 === 1))
    })
  }
  byId('in').disabled = target <= (scale ? 0 : -0.33)
  byId('out').disabled = target >= LAST
  const delta = Math.max(p, 0) - i
  const dragging = movingSlider && !scale
  if (scale) {
    root.setAttribute('aria-label', 'A measured scale spanning ' + formatSpan(spanAt(stops, p)))
  } else if (p > 0 && Math.abs(delta) > 0.12 && dragging) {
    setText('value', formatSpan(spanAt(stops, p)))
    setText('measure-name', 'zoom span')
  } else {
    setText('value', stops[i].metric + ' ' + stops[i].unit)
    setText('measure-name', stops[i].measure)
  }
  const fade = smooth(0.24, 0.505, Math.abs(delta))
  if (!scale) {
    story.style.opacity = 1 - fade * (dragging ? 0.19 : 0.85)
    story.style.transform = 'translateY(' + -delta * 21 * fade + 'px)'
  }
  const normalized = clamp(p / LAST)
  ruler.classList.toggle('between', p > 0 && (Math.abs(delta) * trackWidth) / LAST > 16)
  ruler.style.setProperty('--pos', normalized * 100 + '%')
  if (!movingSlider) slider.value = normalized * LAST
  slider.setAttribute('aria-valuetext', scale ? formatSpan(spanAt(stops, p)) : stops[i].name)
}
function updateMode() {
  app.classList.toggle('scale', scale)
  byId('mode').setAttribute('aria-pressed', String(scale))
  byId('mode')
    .querySelector('use')
    .setAttribute('href', scale ? '#planet' : '#measure')
  byId('mode').querySelector('span').textContent = scale ? 'Close-ups' : 'True scale'
  byId('distance').hidden = !scale
  displayTour()
  updateStory(true)
  invalidate()
}
function recordLocation() {
  const id = scale && !Number.isInteger(p) ? +p.toFixed(6) : stops[selected].id
  const hash = scale ? '#scale/' + id : selected ? '#' + id : ''
  try {
    history.replaceState(null, '', location.pathname + location.search + hash)
  } catch {}
  announce(selected)
}
function go(to, { instant = false, duration, absolute = false } = {}) {
  clearTimeout(settleTimer)
  pauseTour()
  const next = clamp(to, scale ? 0 : -0.34, LAST)
  const distance = Math.abs(p - next)
  target = next
  if (Math.abs(p - next) > 0.08 && !absolute) {
    spin = [0, 0]
  }
  const start = performance.now()
  const ms = duration ?? (scale ? 740 + distance * 300 : 970 + distance * 390)
  if (reduced.matches || instant || distance < 0.0001) {
    p = next
    transition = null
    updateStory(true)
    if (!movingSlider && !absolute) recordLocation()
  } else {
    transition = { from: p, to: next, start, duration: ms, absolute }
  }
  byId('in').disabled = next <= (scale ? 0 : -0.33)
  byId('out').disabled = next >= LAST
  invalidate()
}
function step(dir) {
  if (dir < 0 && target <= 0.01) go(scale ? 0 : -0.34)
  else go(dir > 0 ? Math.floor(target + 0.001) + 1 : Math.ceil(target - 0.001) - 1)
}
function changeMode() {
  scale = !scale
  go(scale ? Math.max(0, p) : Math.round(p), { instant: true })
  updateMode()
}
byId('mode').onclick = changeMode
byId('home').onclick = () => {
  spin = [0, 0]
  if (scale) {
    scale = false
    updateMode()
  }
  go(0)
}
byId('in').onclick = () => step(-1)
byId('out').onclick = () => step(1)
pin.onclick = () => go(3)
window.addEventListener('hashchange', () => {
  pauseTour()
  spin = [0, 0]
  selectLocation()
  go(target, { instant: true })
  updateMode()
})

// Load the appropriate fallback portrait immediately, even while a high
// resolution WebGL texture or the spacecraft geometry is still decoding.
const posters = new Map([[0, byId('initial')]])
function getPoster(k, priority = 'auto') {
  if (!posters.has(k)) {
    const el = new Image()
    el.alt = ''
    el.fetchPriority = priority
    el.style.display = 'none'
    el.src = 'assets/posters/' + k + '.webp'
    posters.set(k, el)
    poster.appendChild(el)
  }
  return posters.get(k)
}
const preview = {
  frame: [1, 1],
  subject(k, { x, y, r, alpha }) {
    const img = getPoster(k)
    const width = (r * 2048) / 504
    img.style.display = 'block'
    img.style.width = width + 'px'
    img.style.height = (r * 1760) / 504 + 'px'
    img.style.opacity = alpha
    img.style.left = x + 'px'
    img.style.top = y + 'px'
  },
  glow() {},
}
function posterFrame() {
  for (const img of posters.values()) if (img.style.display !== 'none') img.style.display = 'none'
  if ((mode === 'fallback' || mode === 'software') && selected >= 0) {
    if (selected < LAST) getPoster(selected + 1, 'low')
    if (selected > 0) getPoster(selected - 1, 'low')
  }
  if (scale) return
  preview.frame = [w, h]
  portrait(preview, { progress: p, orbit: spin, drift })
}

function resize() {
  w = root.clientWidth
  h = root.clientHeight
  trackWidth = ruler.clientWidth
  dpr = Math.min(devicePixelRatio || 1, 2)
  renderRatio = Math.min(dpr, Math.sqrt(3_900_000 / (w * h)))
  if (mode === 'software') renderRatio = Math.min(renderRatio, Math.sqrt(1_350_000 / (w * h)))
  marks.width = Math.round(w * dpr)
  marks.height = Math.round(h * dpr)
  sky.width = Math.round(w * renderRatio)
  sky.height = Math.round(h * renderRatio)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  updateStory(true)
  invalidate()
}
function invalidate() {
  dirty = true
  if (raf == null && !document.hidden) raf = requestAnimationFrame(tick)
}
function tick(now) {
  raf = null
  if (document.hidden || film.open || details.open) {
    previous = 0
    return
  }
  const dt = previous ? Math.min(0.115, Math.max(0.001, (now - previous) / 1000)) : 0
  if (!reduced.matches) {
    seconds += dt
    const factor = 1 - Math.exp(-dt * 5)
    drift = drift.map((v, i) => mix(v, driftGoal[i], factor))
  }
  previous = now
  if (tour) advanceTour(dt)
  if (transition) {
    const a = transition
    const u = clamp((now - a.start) / a.duration)
    const ease = a.absolute ? 1 - (1 - u) ** 3 : smooth(0, 1, u)
    p = mix(a.from, a.to, ease)
    if (u >= 1) {
      transition = null
      p = a.to
    }
    updateStory()
    if (!transition && !a.absolute && !movingSlider) {
      displayTour()
      recordLocation()
    }
    dirty = true
  }
  if (now - lastRefresh > 60000) {
    stops = landmarks()
    lastRefresh = now
    updateStory(true)
  }
  const signalInView = scale && p > 2.96 && p < 4.1
  const motion = !reduced.matches && (mode === 'live' || signalInView)
  const interval = 1000 / 36
  if (dirty || (motion && now - lastPaint >= interval)) {
    const elapsed = Math.max(1, now - lastPaint)
    const difference = Math.abs(p - motionP)
    motionP = p
    const inTransit = Math.sin(Math.PI * Math.max(p, 0)) ** 2
    velocity = mix(velocity, clamp((difference / elapsed) * 850), 1 - Math.exp(-elapsed / 105))
    if (difference > 0.001) lastTransition = now
    if (now - lastTransition > 450) velocity = 0
    const speed = scale || reduced.matches ? 0 : inTransit * (0.08 + 0.65 * velocity)
    lastPaint = now
    ctx.clearRect(0, 0, w, h)
    // A CPU-rendered WebGL frame can block input for hundreds of milliseconds.
    // Use the matching pre-rendered portraits while traveling on these devices.
    const fastPreview =
      (mode === 'software' &&
        (scale || !!transition || movingSlider || gesture?.action === 'zoom' || gesture?.pinch)) ||
      (!loaded && p > 0.01)
    const live = (mode === 'live' || mode === 'software') && !fastPreview
    app.classList.toggle('scrubbing', Boolean(fastPreview))
    if (!live) {
      posterFrame()
    } else {
      const l = layout(sky.width, sky.height)
      scene.start({
        time: seconds,
        progress: p,
        shift: drift,
        focus: [l.x, l.y],
        speed,
        dark: scale ? 0.49 : 0,
        dim: scale ? 0.31 : 1,
        stars: scale ? 0.62 : 1,
        pixel: Math.max(0.9, Math.min(renderRatio, sky.height / 855)),
      })
      if (!scale) portrait(scene, { progress: p, orbit: spin, drift })
    }
    if (scale) {
      const result = drawRuler(ctx, live ? scene : preview, {
        w,
        h,
        stops,
        progress: p,
        dpr: live ? renderRatio : 1,
        time: seconds,
      })
      setText('measure-title', result.title)
      setText('span', result.label)
      setText('ratio', result.ratio)
    } else if (p < 0.215) {
      const l = layout(w, h)
      l.x += l.r * drift[0] * 0.024
      l.y += l.r * drift[1] * 0.024
      if (p < 0) l.r *= Math.exp(-p * 1.75)
      launchArc(ctx, {
        w,
        h,
        frame: l,
        orbit: live ? spin : [0, 0],
        time: live ? seconds : 0,
        progress: p,
        pin,
        compact: reduced.matches,
      })
    } else pin.hidden = true
    dirty = false
  }
  if (motion || transition || tour || dirty) raf = requestAnimationFrame(tick)
}
function fallback(err) {
  mode = 'fallback'
  loaded = false
  spin = [0, 0]
  seconds = 0
  app.classList.add('fallback')
  app.classList.remove('ready')
  byId('instructions').textContent =
    'Scroll, pinch or swipe to zoom. Use the buttons, timeline or arrow keys to visit landmarks. This device is displaying still views from the 3D scenes.'
  console.warn('Using pre-rendered portraits.', err.message)
  invalidate()
}
async function boot() {
  try {
    const current = (scene = new Scene(sky, { compact: matchMedia('(max-width:900px)').matches }))
    await current.init()
    if (scene !== current || mode === 'fallback') return
    const driver = scene.gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = driver && scene.gl.getParameter(driver.UNMASKED_RENDERER_WEBGL)
    const available = /swiftshader|llvmpipe|software/i.test(gpu) ? 'software' : 'live'
    const rest = scene.rest()
    if (p >= 0.01) await rest
    if (scene !== current || mode === 'fallback') return
    mode = available
    setText('instructions', controlsCopy)
    resize()
    invalidate()
    requestAnimationFrame(() => {
      if (mode !== 'fallback') app.classList.add('ready')
    })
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
  app.classList.remove('fallback')
  mode = 'loading'
  boot()
})
window.addEventListener('resize', resize)
document.addEventListener('visibilitychange', () => {
  previous = 0
  invalidate()
  syncSound()
})
// Static views may go many minutes without a repaint.
setInterval(() => {
  if (!document.hidden && performance.now() - lastRefresh > 59000) invalidate()
}, 60000)
reduced.addEventListener('change', invalidate)
function resetIdle(dir) {
  clearTimeout(settleTimer)
  settleTimer = setTimeout(() => {
    if (scale) {
      if (Math.abs(target - Math.round(target)) < 0.038) go(Math.round(target), { duration: 160 })
      else recordLocation()
      return
    }
    let dest = Math.round(target)
    if (target < -0.075) dest = -0.34
    else if (dir > 0 && target - dest > 0.145) dest++
    else if (dir < 0 && dest - target > 0.145) dest--
    go(dest, { duration: 460 + 380 * Math.abs(p - dest) })
  }, 175)
}
app.addEventListener(
  'wheel',
  (e) => {
    if (film.open || details.open) return
    e.preventDefault()
    const amount =
      (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) *
      (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 500 : 1)
    if (!amount) return
    const n = clamp(amount * (e.ctrlKey ? 0.009 : scale ? 0.00125 : 0.00236), -0.51, 0.51)
    const dir = Math.sign(n)
    if (
      !scale &&
      Math.abs(amount) >= 80 &&
      Math.abs(amount) <= 140 &&
      Number.isInteger(amount) &&
      !e.ctrlKey
    ) {
      step(dir)
      return
    }
    if (!scale) spin = [0, 0]
    go(target + n, { absolute: true, duration: 180 })
    resetIdle(dir)
  },
  { passive: false }
)

// Native range drag events differ across engines, particularly for touch
// input. Map the actual pointer position onto the same rail we draw.
function railPosition(event) {
  const { left, width } = scrubStart
  return Math.round(clamp((event.clientX - left) / width) * LAST * 1000) / 1000
}
slider.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || movingSlider) return
  e.preventDefault()
  slider.focus({ preventScroll: true })
  pauseTour()
  movingSlider = true
  const { left, width } = slider.getBoundingClientRect()
  scrubStart = { id: e.pointerId, pointer: e.clientX, left, width, dragging: false }
  spin = [0, 0]
  transition = null
  clearTimeout(settleTimer)
  slider.setPointerCapture(e.pointerId)
})
slider.addEventListener('pointermove', (e) => {
  if (!scrubStart || e.pointerId !== scrubStart.id) return
  if (!scrubStart.dragging && Math.abs(e.clientX - scrubStart.pointer) <= 3) return
  scrubStart.dragging = true
  const value = railPosition(e)
  slider.value = value
  go(value, { absolute: true, instant: true })
})
slider.addEventListener('input', () => {
  if (!scrubStart) go(+slider.value, { instant: true })
})
function releaseSlider(e) {
  if (!scrubStart || e.pointerId !== scrubStart.id) return
  const value = e.type === 'pointerup' ? railPosition(e) : p
  const dragging = scrubStart.dragging
  const snap = dragging ? 0.078 : clamp((10 * LAST) / scrubStart.width, 0.078, 0.27)
  scrubStart = null
  movingSlider = false
  if (scale && Math.abs(value - Math.round(value)) > snap) {
    go(value, { instant: dragging, duration: 460 })
    return
  }
  go(Math.round(value), { duration: dragging ? 425 : undefined })
}
slider.addEventListener('pointerup', releaseSlider)
slider.addEventListener('pointercancel', releaseSlider)
slider.addEventListener('lostpointercapture', releaseSlider)

function spread() {
  const [a, b] = pointers.values()
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}
root.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return
  pauseTour()
  clearTimeout(settleTimer)
  pointers.set(e.pointerId, [e.clientX, e.clientY])
  root.setPointerCapture(e.pointerId)
  app.classList.add('drag')
  const pinch = pointers.size > 1
  gesture = {
    x: e.clientX,
    y: e.clientY,
    p,
    spin: spin.slice(),
    pinch,
    distance: pinch ? Math.max(8, spread()) : 0,
  }
})
app.addEventListener('pointermove', (e) => {
  if (!gesture || !pointers.has(e.pointerId)) {
    if (e.pointerType === 'mouse') driftGoal = [(e.clientX / w) * 2 - 1, (e.clientY / h) * 2 - 1]
    return
  }
  pointers.set(e.pointerId, [e.clientX, e.clientY])
  const g = gesture
  if (g.pinch) {
    if (pointers.size >= 2)
      go(g.p - Math.log(Math.max(1, spread()) / g.distance) * 0.92, { instant: true, absolute: true })
    return
  }
  const dx = e.clientX - g.x,
    dy = e.clientY - g.y
  if (!g.action && Math.hypot(dx, dy) > 6) {
    g.action =
      scale || mode === 'fallback' || (e.pointerType !== 'mouse' && Math.abs(dy) > 1.25 * Math.abs(dx))
        ? 'zoom'
        : 'orbit'
  }
  if (g.action === 'zoom') {
    const travel = Math.abs(dy) > Math.abs(dx) ? -dy : -dx
    go(g.p + travel / Math.min(395, h * 0.41), { instant: true, absolute: true })
  } else if (g.action === 'orbit') {
    const r = layout(w, h).r
    spin = [g.spin[0] - dx / r, g.spin[1] + dy / r]
    spin[1] = clamp(spin[1], -1.37, 1.16)
    invalidate()
  }
})
function release(e) {
  pointers.delete(e.pointerId)
  if (pointers.size || !gesture) return
  app.classList.remove('drag')
  if (gesture.pinch || gesture.action === 'zoom') resetIdle(Math.sign(p - gesture.p))
  if (e.pointerType === 'touch' && e.type === 'pointerup' && !gesture.pinch && !gesture.action) {
    if (
      lastTap &&
      e.timeStamp - lastTap.time < 380 &&
      Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 25
    ) {
      spin = [0, 0]
      lastTap = null
    } else lastTap = { time: e.timeStamp, x: e.clientX, y: e.clientY }
  } else lastTap = null
  gesture = null
  invalidate()
}
root.addEventListener('pointerup', release)
root.addEventListener('pointercancel', release)
root.addEventListener('lostpointercapture', release)
root.addEventListener('dblclick', () => {
  spin = [0, 0]
  invalidate()
})

window.addEventListener('keydown', (e) => {
  if (details.open || film.open || e.ctrlKey || e.altKey || e.metaKey) return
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
      go(LAST)
      break
    case 'Escape':
      if (scale) changeMode()
      else {
        spin = [0, 0]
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
let sound = false
function syncSound() {
  byId('sound').setAttribute('aria-pressed', String(sound))
  byId('sound').querySelector('.sound-label').textContent = sound ? 'Sound on' : 'Sound off'
  byId('sound').title = 'Turn sound ' + (sound ? 'off' : 'on')
  byId('sound').setAttribute('aria-label', sound ? 'Sound on' : 'Sound off')
  if (sound && !film.open && !document.hidden) {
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
byId('watch').onclick = () => {
  film.showModal()
  syncSound()
  if (movie.error) movie.load()
  movie.currentTime = 0
  movie.play().catch((e) => {
    // The native controls remain available if the browser requires a second tap.
    if (e.name !== 'AbortError' && e.name !== 'NotAllowedError') filmError()
  })
}
byId('about').onclick = () => {
  const s = stops[selected]
  byId('entry').textContent = s.name
  byId('entry-text').textContent = s.note
  const v = voyager()
  const stamp = new Date(v.date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
  byId('signal').textContent =
    'For ' +
    stamp +
    ', NASA JPL Horizons estimates ' +
    (v.km / 1e9).toFixed(3) +
    ' billion km from Earth’s center. The one-way light time is ' +
    lightTime(v.lightSeconds) +
    '. The explorer interpolates four-day predictions from 2024 through 2039. The film uses December 15, 2026.'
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

resize()
updateMode()
// Allow the Earth portrait and controls to paint before compiling the shaders.
requestAnimationFrame(() => setTimeout(boot, 0))
