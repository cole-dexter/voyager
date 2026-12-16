import { makeCluster } from './cluster.js'
import { Deep } from './deep.js'
import { program, texture, quad, loadImage, attributes, rng } from './gpu.js'
import {
  skyShader,
  gasShader,
  starVertex,
  starFragment,
  flightVertex,
  flightFragment,
  glowShader,
  planetShader,
  stellarShader,
} from './celestial.js'
import { makeProbe } from './probe.js'
import { clamp, smooth, mix } from './scales.js'

export class Scene {
  constructor(canvas, { capture = false, compact = false, transparent = false } = {}) {
    this.canvas = canvas
    this.capture = capture
    const gl = (this.gl = canvas.getContext('webgl2', {
      alpha: transparent,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: capture,
    }))
    if (!gl) throw new Error('WebGL 2 unavailable')
    this.compact = compact || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096
    this.images = {}
    this.paintSky = program(gl, quad, skyShader)
    this.paintStars = program(gl, starVertex, starFragment)
    this.paintTrails = program(gl, flightVertex, flightFragment)
    this.paintGlow = program(gl, quad, glowShader)
    this.paintGas = program(gl, quad, gasShader)
    this.paintPlanet = program(gl, quad, planetShader)
    this.paintStar = program(gl, quad, stellarShader)
    const random = rng(1990)
    this.starCount = 42_000
    const stars = new Float32Array(this.starCount * 6)
    for (let i = 0; i < stars.length; i += 6) {
      stars[i] = random() * 2 - 1
      stars[i + 1] = random() * 2 - 1
      stars[i + 2] = random()
      stars[i + 3] = random() ** 4
      stars[i + 4] = random()
      stars[i + 5] = random()
    }
    this.stars = attributes(gl, stars, [3, 3])
    this.images.noise = texture(
      gl,
      { width: 256, height: 256, data: Uint8Array.from({ length: 256 * 256 * 4 }, () => random() * 256) },
      true
    )
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  async load(keys) {
    const gl = this.gl
    await Promise.all(
      keys.map(async (key) => {
        if (this.images[key]) return
        if (key === 'probe') {
          this.probe = await makeProbe(gl)
          return
        }
        const ext = key === 'rings' ? 'png' : 'jpg'
        const small =
          this.compact && ['day', 'clouds', 'night', 'sky', 'moon', 'spiral', 'andromeda'].includes(key)
        const url = new URL(
          '../assets/images/' + (small ? 'compact/' : '') + key + '.' + ext,
          import.meta.url
        )
        const img = await loadImage(url)
        this.images[key] = texture(gl, img, ['sky', 'spiral', 'andromeda'].includes(key) ? false : 'x')
      })
    )
  }
  async init({ probe = true } = {}) {
    const keys = ['day', 'clouds', 'night', 'sky']
    if (probe) keys.push('probe')
    await this.load(keys)
  }
  async rest({ web = true } = {}) {
    this.deep = new Deep(this)
    this.cluster = makeCluster(this.gl)
    await Promise.all([
      this.load(['moon', 'sun', 'spiral', 'andromeda', 'saturn', 'rings', 'jupiter']),
      web ? this.deep.load() : null,
    ])
  }

  start({
    time = 0,
    progress = 0,
    shift = [0, 0],
    focus,
    dark = 0,
    drift = 0,
    dim = 1,
    pixel = 1,
    stars = 1,
    speed = 0,
    travel = progress,
  } = {}) {
    const { gl, canvas } = this
    const w = canvas.width,
      h = canvas.height
    const frame = (this.frame = [w, h])
    this.time = time
    this.pixel = pixel
    gl.viewport(0, 0, w, h)
    gl.clearColor(0.004, 0.008, 0.017, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    this.paintSky(
      { frame, rect: [w / 2, h / 2, w / 2, h / 2], progress, shift, dim, time, drift, dark },
      { sky: this.images.sky }
    )
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    if (stars > 0) {
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.bindVertexArray(this.stars)
      this.paintStars({
        frame,
        focus: focus || [w / 2, h / 2],
        progress,
        shift,
        time,
        pixel,
        brightness: stars * (1 - dark) * mix(1.18, 0.38, smooth(4.4, 5.45, progress)),
      })
      gl.drawArrays(gl.POINTS, 0, this.starCount)
      gl.bindVertexArray(null)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    }
    if (Math.abs(speed) > 0.01) {
      this.paintTrails({ frame, focus: focus || [w / 2, h / 2], travel, velocity: speed, pixel })
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 720)
    }
  }

  glow(x, y, r, light, alpha = 1, spikes = 0, flatten = 1) {
    if (alpha <= 0.001) return
    this.paintGlow({ frame: this.frame, rect: [x, y, r, r * flatten], light, alpha, spikes })
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
  }
  planet({
    x,
    y,
    r,
    alpha = 1,
    spin = -0.236,
    tilt = 0.343,
    roll = -0.19,
    key = 'day',
    light = [-0.75, 0.54, 0.24],
  }) {
    if (r < 0.4 || !this.images[key]) return
    const { frame, time, gl, images } = this
    const earth = key === 'day'
    const extend = earth ? 1.78 : 1.01
    this.paintPlanet(
      {
        frame,
        rect: [x, y, r * extend, r * extend],
        time,
        extend,
        earth: +earth,
        light,
        spin,
        tilt,
        roll,
        radius: r,
        alpha,
      },
      { surfaceMap: images[key], clouds: images.clouds, cities: images.night }
    )
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  star({ x, y, r, alpha = 1, spin = 0.55, tilt = 0.26, red = 0 }) {
    const { gl, frame, images, time } = this
    if (!images.sun) return
    this.glow(x, y, r * 4, red ? [1, 0.08, 0.02] : [1, 0.34, 0.06], alpha * 0.42)
    this.paintStar(
      { frame, rect: [x, y, 2.8 * r, 2.8 * r], time, spin, alpha, tilt, red, radius: r },
      { surfaceMap: images.sun, noiseMap: images.noise }
    )
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  giant({
    x,
    y,
    r,
    alpha = 1,
    saturn = false,
    spin = 0.13,
    tilt = 0.345,
    roll = 0.28,
    light = [-0.72, 0.5, 0.24],
  }) {
    const { gl, frame, images } = this
    const surfaceMap = saturn ? images.saturn : images.jupiter
    if (!surfaceMap || !images.rings || r < 0.7 || alpha < 0.002) return
    const span = saturn ? 2.36 : 1.02
    this.paintGas(
      {
        frame,
        rect: [x, y, r * span, r * span],
        span,
        spin,
        roll,
        tilt,
        light,
        ringed: +saturn,
        alpha,
        radius: r,
      },
      { surfaceMap, rings: images.rings }
    )
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  // x and y are in pixels from top left. r is the reference half-width
  // of a framed subject. Spin is longitude in turns, orbit is in radians.
  subject(
    k,
    { x, y, r, alpha = 1, orbit = [0, 0], spin, roll, pitch, yaw, tilt, flare = 1, subtle = 1 } = {}
  ) {
    if (alpha < 0.002 || r < 0.4) return
    const { time: t, frame } = this
    const props = { x, y, r, alpha }
    switch (k) {
      case 0: {
        const sun = [-0.81, 0.56, -0.12]
        const e = Math.hypot(sun[0], sun[1])
        const sx = x + (sun[0] / e) * r * 0.997,
          sy = y - (sun[1] / e) * r * 0.997
        this.glow(sx, sy, r * 1.16, [0.29, 0.56, 1], alpha * flare * 1.5)
        this.planet({
          ...props,
          light: sun,
          spin: (spin ?? -0.236) + t * 0.00055 + orbit[0] / 6.283,
          tilt: (tilt ?? 0.34) + orbit[1],
          roll: roll ?? 0.13,
        })
        this.glow(sx, sy, r * 0.74, [0.71, 0.83, 1], alpha * flare * 0.77, 0.48)
        break
      }
      case 1:
        this.planet({
          ...props,
          key: 'moon',
          spin: (spin ?? 0.011) + t * 0.00078 + orbit[0] / 6.283,
          tilt: (tilt ?? 0.1) + orbit[1],
          roll: roll ?? -0.37,
          light: [-0.74, 0.41, 0.36],
        })
        break
      case 2:
      case 4:
        this.star({
          ...props,
          spin: (spin ?? 0.55) + t * 0.0016 + orbit[0] / 6.283,
          tilt: (tilt ?? 0.15) + orbit[1],
          red: +(k === 4),
        })
        break
      case 9:
      case 10: {
        const saturn = k === 10
        this.giant({
          ...props,
          r: saturn ? 0.74 * r : r,
          saturn,
          spin: (saturn ? 0.32 : -0.14) + t * 0.003 + orbit[0] / (2 * Math.PI),
          tilt: (saturn ? 0.437 : 0.19) + orbit[1],
          roll: saturn ? -0.357 : 0.139,
        })
        break
      }
      case 3: {
        const sunx = x - r * 1.05,
          suny = y + r * 0.475
        this.glow(sunx, suny, r * 1.25, [1, 0.62, 0.34], alpha * 0.62 * subtle, 1.2)
        this.glow(sunx, suny, r * 0.43, [1, 0.92, 0.82], alpha * 1.25 * subtle, 1.74)
        this.probe?.({
          frame,
          x,
          y,
          opacity: alpha,
          unit: r * 0.302,
          orbit,
          roll: (roll ?? 0.56) + 0.025 * Math.cos(t * 0.28),
          pitch: (pitch ?? 0.536) + 0.055 * Math.cos(t * 0.18),
          yaw: (yaw ?? 3.34) + 0.054 * Math.sin(t * 0.16),
        })
        break
      }
      default:
        this.deep?.draw(k, { ...props, orbit, spin, roll, pitch, tilt })
    }
  }
}

export function layout(w, h) {
  const narrow = w / h < 0.92
  const r = narrow ? Math.min(0.35 * w, 0.202 * h) : Math.min(0.216 * w, 0.322 * h)
  return { narrow, x: narrow ? w * 0.5 : w * 0.656, y: narrow ? h * 0.316 : h * 0.468, r }
}

export function portrait(
  scene,
  { progress = 0, orbit = [0, 0], drift = [0, 0], alpha = 1, offset = 0 } = {}
) {
  const [w, h] = scene.frame
  const { x, y, r, narrow } = layout(w, h)
  const a = Math.floor(progress)
  const f = progress - a
  const sizes = [1, 0.82, 0.87, 1.06, 0.73, 1.256, 1.28, 1.35, 1.024]
  const cx = x + r * drift[0] * 0.024 + (narrow ? 0 : offset)
  const cy = y + r * drift[1] * 0.024
  const show = (k, scale, opacity, dx = 0, dy = 0) => {
    if (opacity < 0.001) return
    scene.subject(k, {
      x: cx + r * dx,
      y: cy + r * dy,
      orbit,
      r: r * sizes[k] * scale,
      alpha: opacity * alpha,
    })
  }
  if (progress < 0) show(0, Math.exp(-progress * 1.75), 1)
  else if (f < 0.0001) show(a, 1, 1)
  else {
    // The departing body falls toward a vanishing point. A new close-up
    // moves into frame from the far side, along a continuous reverse path.
    const nested = a === 4 || a >= 6
    const retreat = smooth(0.015, 0.86, f)
    const intoFrame = smooth(0.12, 1, f)
    const departure = (nested ? 0.31 : 1.07) * retreat
    const diagonal = a % 2 === 0 ? 1 : -1
    const xOffset = nested ? 0.24 : narrow ? 2.15 : 2.79
    const towards = 1 - intoFrame
    const vanish = Math.exp(-8.96 * f * f)
    const approach = 1 + (0.84 + (nested ? 2.6 : 0)) * towards
    const reveal = smooth(nested ? 0.29 : 0.26, nested ? 0.86 : 0.61, f)
    const leave = 1 - smooth(0.59, 0.832, f)
    const oldX = -departure
    const oldY = diagonal * departure * 0.46
    if (a === 5 || a === 6)
      scene.cluster?.(scene, [cx, cy], r * 1.66, f * 1.16, Math.sin(Math.PI * f) ** 2 * alpha)
    show(a + 1, approach, reveal, towards * xOffset, -towards * diagonal * (nested ? 0.15 : 0.67))
    show(a, vanish, leave, oldX, oldY)
    if (a === 2 && scene.giant) {
      const encounter = smooth(0.12, 0.35, f) * (1 - smooth(0.52, 0.68, f))
      const saturn = smooth(0.31, 0.52, f) * (1 - smooth(0.62, 0.8, f))
      scene.giant({
        x: cx + r * (2.91 - 6.24 * f),
        y: cy - r * (2.18 - 3.47 * f),
        r: r * 0.83 * Math.exp(-3.73 * f),
        spin: -0.12 + f * 0.4,
        tilt: 0.15,
        roll: -0.25,
        alpha: alpha * encounter,
      })
      scene.giant({
        x: cx + r * (3.08 - 5.1 * f),
        y: cy + r * (2.15 - 2.27 * f),
        r: r * 0.79 * Math.exp(-3.24 * f),
        spin: 0.36,
        roll: 0.33,
        tilt: 0.38,
        saturn: true,
        alpha: alpha * saturn,
      })
    }
    const strength = smooth(0.27, 0.61, f) * (1 - smooth(0.61, 0.89, f))
    scene.glow(cx + r * oldX, cy + r * oldY, r * 0.54, [0.51, 0.7, 1], strength * 0.76 * alpha, 0.72)
  }
  return { x: cx, y: cy, r }
}
