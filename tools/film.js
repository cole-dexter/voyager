// This timeline drives the same scene, shaders, model, ephemeris and lights
// as the website. Times are absolute seconds, so ranges can render out of order.
import {
  clamp,
  mix,
  smooth,
  FILM_DATE,
  PROXIMA,
  EARTH,
  UNIVERSE,
  GALAXY,
  voyager,
} from '../dist/app/scales.js'
import { prepareZoom } from './zoom-film.js'
import { prepareTour } from './tour-film.js'
import { geoPoint } from '../dist/app/measure.js'
const v = voyager(FILM_DATE)
const km = (v.km / 1e9).toFixed(2)
const ratio = (Math.round(PROXIMA / v.km / 10) * 10).toLocaleString('en-US')
const cm = Math.round((v.km / GALAXY) * EARTH * 1e5)
const multiple = Math.round(UNIVERSE / v.km / 1e12)
const PI = Math.PI
const white = '#fcfcff',
  gold = '#ffc17f'
const fade = (t, on, off, n = 0.23) => smooth(on, on + n, t) * (1 - smooth(off - n, off, t))
const ramp = (x, a, b) => clamp((x - a) / (b - a))
const ease = (x, a, b) => smooth(a, b, x)
const pulse = (t, a, d) => Math.exp(-(((t - a) / d) ** 2))
function curve(keys, t) {
  for (let i = 1; i < keys.length; i++) {
    if (keys[i][0] >= t) return mix(keys[i - 1][1], keys[i][1], smooth(keys[i - 1][0], keys[i][0], t))
  }
  return keys.at(-1)[1]
}
export const filmLength = 36

export async function prepareFilm(scene, { flybys = false, tour = false } = {}) {
  await Promise.all(
    [
      ['Inter', 'inter', '300 800'],
      ['Plex', 'mono', '400'],
      ['Space', 'space', '300 700'],
    ].map(async ([name, key, weight]) => {
      const f = new FontFace(name, 'url(/dist/assets/fonts/' + key + '.woff2)', { weight })
      document.fonts.add(await f.load())
    })
  )
  if (tour) return prepareTour(scene)
  const output = document.createElement('canvas')
  output.width = scene.canvas.width
  output.height = scene.canvas.height
  const ctx = output.getContext('2d', { alpha: false })
  const s = output.width / 1080
  const bg = scene.canvas
  const subject = (i, x, y, r, opts = {}) => scene.subject(i, { x: x * s, y: y * s, r: r * s, ...opts })
  const giant = (x, y, r, opts) => scene.giant({ x: x * s, y: y * s, r: r * s, ...opts })
  const glow = (x, y, r, color, alpha, spikes = 0) => scene.glow(x * s, y * s, r * s, color, alpha, spikes)
  const gradient = (y, end, amt) => {
    const layer = ctx.createLinearGradient(0, y, 0, end)
    layer.addColorStop(0, 'rgba(1,3,10,' + amt + ')')
    layer.addColorStop(1, 'rgba(1,3,10,0)')
    ctx.fillStyle = layer
    ctx.fillRect(0, Math.min(y, end), 1080, Math.abs(end - y))
  }
  function line(
    msg,
    x,
    y,
    px,
    {
      color = white,
      weight = 520,
      family = 'Inter',
      spacing = -0.05,
      max = 900,
      align = 'center',
      shadow = 23,
    } = {}
  ) {
    ctx.save()
    ctx.font = weight + ' ' + px + 'px ' + family
    ctx.letterSpacing = spacing * px + 'px'
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0,2,8,.86)'
    ctx.shadowBlur = shadow * s
    ctx.shadowOffsetY = 3 * s
    const size = ctx.measureText(msg).width
    if (size > max) {
      ctx.font = weight + ' ' + (px * max) / size + 'px ' + family
    }
    ctx.fillText(msg, x, y)
    ctx.restore()
  }
  function dot(x, y, r, color, blur = 14) {
    ctx.save()
    ctx.fillStyle = ctx.shadowColor = color
    ctx.shadowBlur = blur * s
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * PI)
    ctx.fill()
    ctx.restore()
  }
  function caption(t, start, end, center, lines, { intro = 0.27, out = 0.19, first = false } = {}) {
    if (t < start || t > end) return
    const gap = 17
    const total = lines.reduce((a, b) => a + b[1] * 1.01, 0) + gap * (lines.length - 1)
    let y = center - total / 2
    const disappear = smooth(end - out, end, t)
    lines.forEach(([msg, sz, override = {}], i) => {
      const progress = first ? 1 : ease(t, start + i * 0.088, start + intro + i * 0.088)
      const opts = typeof override === 'string' ? { color: override } : override
      ctx.save()
      ctx.globalAlpha *= progress * (1 - disappear)
      const yy = y + sz * 0.525
      const push = first ? 1.015 - 0.015 * ease(t, 0, end) : 1 + 0.037 * (1 - progress)
      ctx.translate(540, yy + 44 * (1 - progress) - disappear * 25)
      ctx.scale(push, push)
      line(msg, 0, 0, sz, opts)
      ctx.restore()
      y += sz * 1.01 + gap
    })
  }
  function intro(t) {
    const departure = ease(t, 2.04, 3.74)
    const launch = ease(t, 4.22, 6.18)
    const first = ease(t, 0, 2.84)
    const x = mix(1240 - 136 * first, 541, departure)
    const y = mix(2220 - 168 * first, 1090, departure)
    const radius = mix(1370, 418, departure) * (1 - 0.018 * t) * Math.exp(-5.45 * launch)
    const spin = -0.23 + 0.027 * (1 - departure) + 0.009 * t
    subject(0, x, y, radius, {
      spin,
      roll: 0.156 + 0.116 * (1 - departure),
      tilt: 0.26 + 0.112 * departure,
      alpha: 1 - ease(t, 5.86, 6.17),
    })
    if (t < 3.18) {
      const pass = ease(t, 2.14, 3.5)
      const r = 501 + 127 * first + 1350 * pass
      subject(3, 500 + 55 * first + 1760 * pass, 1040 - 62 * first - 1205 * pass, r, {
        pitch: 0.628 + 0.081 * Math.sin(t * 0.88),
        yaw: 1.415 - 0.376 * first - 0.19 * pass,
        roll: 0.712 - 0.088 * first - 0.37 * pass,
        subtle: 0,
        alpha: 1 - ease(t, 2.86, 3.16),
      })
    }
    if (t > 4.58) {
      const q = ease(t, 4.64, 6.05)
      subject(1, 1620 - 1080 * q, 1350 - 260 * q, 244 * Math.exp(-4.02 * q), {
        spin: 0.034 + 0.053 * q,
        tilt: 0.02,
        alpha: 1 - ease(t, 5.65, 6.01),
      })
    }
    return { x, y, radius, spin }
  }
  function planets(t) {
    if (t < 5.14 || t > 9.82) return
    const approach = ease(t, 5.18, 6.23)
    const retreat = ease(t, 6.2, 8.62)
    const solarR = mix(137, 19, approach) * Math.exp(-4 * retreat)
    const sx = 330 + 81 * approach + 112 * retreat
    const sy = 1170 - 121 * approach
    if (t < 7.6) {
      subject(2, sx, sy, solarR, { alpha: fade(t, 5.22, 7.6, 0.3) })
      glow(sx, sy, 472, [1, 0.61, 0.26], fade(t, 5.34, 7.5, 0.43), 1.24)
    }
    if (t < 7.69) {
      const flying = ease(t, 5.44, 6.31)
      const pull = ease(t, 6.36, 7.7)
      giant(
        mix(2072, 568, flying) - 301 * pull,
        mix(1390, 1087, flying) - 212 * pull,
        (505 - 109 * flying) * Math.exp(-3.62 * pull),
        {
          spin: -0.221 + (t - 5.4) * 0.092,
          roll: -0.225 + 0.22 * pull,
          tilt: 0.11,
          alpha: 1 - ease(t, 7.25, 7.69),
          light: [-0.78, 0.45, 0.392],
        }
      )
    }
    if (t >= 6.77) {
      const q = ease(t, 6.81, 7.79),
        pull = ease(t, 7.96, 9.41)
      giant(
        mix(-1260, 535, q) - 200 * pull,
        mix(816, 1086, q) - 64 * pull,
        (411 - 147 * q) * Math.exp(-4 * pull),
        {
          saturn: true,
          spin: 0.332 + t * 0.012,
          roll: 0.48 - (t - 6.8) * 0.13,
          tilt: 0.252 + 0.11 * q,
          alpha: 1 - ease(t, 8.94, 9.4),
          light: [-0.683, 0.614, 0.36],
        }
      )
    }
  }
  function interstellar(t) {
    const enter = ease(t, 8.32, 9.74)
    const rotate = ease(t, 9.08, 13.3)
    const signal = ease(t, 11.38, 13.31)
    const exit = ease(t, 13.69, 15.88)
    const sx = 152 + 142 * signal + 246 * exit,
      sy = 1259 - 382 * signal + 177 * exit
    const sun = fade(t, 8.5, 15.86, 0.66)
    glow(sx, sy, 586, [1, 0.525, 0.25], sun, 0.43)
    glow(sx, sy, 162, [1, 0.893, 0.687], sun * 1.63, 1.22)
    const x = 1471 - 913 * enter + 215 * signal - 235 * exit
    const y = 723 + 354 * enter + 153 * signal - 184 * exit
    const r = (696 - 174 * enter + 36 * rotate - 301 * signal) * Math.exp(-4.87 * exit)
    const alpha = fade(t, 8.3, 15.73, 0.38)
    if (alpha > 0.0001)
      subject(3, x, y, r, {
        alpha,
        subtle: 0,
        roll: 0.47 + 0.4 * rotate,
        pitch: 0.542 + 0.07 * Math.sin((t - 9) * 0.93),
        yaw: 3.67 - 1.82 * rotate - 0.24 * exit,
      })
    return { x, y, r, sx, sy, alpha }
  }
  function star(t) {
    const a = ease(t, 14.8, 16.37),
      b = ease(t, 17.54, 19.14)
    const r = (535 - 175 * a) * Math.exp(-5.75 * b)
    const x = mix(1714, 565, a) - 267 * b
    const y = mix(897, 1104, a) + 63 * b
    subject(4, x, y, r, { spin: 0.341 + t * 0.009, tilt: 0.09, alpha: 1 - ease(t, 18.29, 18.98) })
  }
  function galaxy(t) {
    const a = ease(t, 17.89, 20.72),
      b = ease(t, 19.6, 22.62),
      c = ease(t, 21.9, 22.72)
    const x = 540 + 15 * (1 - a)
    const y = 1092 + 117 * (1 - a)
    const r = mix(2030, 572, a) - 155 * b
    subject(5, x, y, r, {
      spin: -1.53 + 0.096 * t,
      tilt: 1.29 - 0.22 * a - 1.058 * b,
      roll: -0.5 + 0.5 * b,
      alpha: fade(t, 18.26, 22.75, 0.65),
    })
    if (t >= 21.92) {
      subject(0, x, y, 416, { spin: -0.234 - 0.015 * (t - 22.2), roll: 0.19, tilt: 0.39, alpha: c })
    }
    return { x, y, r }
  }
  function cluster(t) {
    const zoom = ease(t, 24.89, 26.28)
    if (t > 24.45) {
      scene.cluster(
        scene,
        [540 * s, 1075 * s],
        s * 795,
        1.64 * ease(t, 24.62, 29.44) - 0.24,
        fade(t, 24.94, 28.79, 0.94)
      )
    }
    if (t >= 25.18) {
      const q = ease(t, 25.11, 28.72)
      subject(6, mix(1860, 416, q), 1718 - 643 * q, 896 * Math.exp(-2.83 * q), {
        tilt: 1.22 - 0.18 * q,
        roll: 0.36 + 0.6 * q,
        spin: 0.03 * t,
        alpha: fade(t, 25.13, 28.74, 0.49),
      })
      subject(5, 545 - 227 * q, 1072 - 114 * q, 816 * Math.exp(-4 * q), {
        tilt: 0.13 + 0.97 * q,
        roll: -0.39 - 0.23 * q,
        spin: -0.536 + 0.09 * t,
        alpha: fade(t, 25.21, 28.48, 0.75),
      })
    }
    if (t < 26.43)
      subject(0, 540 - 132 * zoom, 1092 - 28 * zoom, 416 * Math.exp(-5.96 * zoom), {
        spin: -0.234 - 0.015 * (t - 22.2),
        roll: 0.19,
        tilt: 0.39,
        alpha: 1 - ease(t, 25.21, 25.94),
      })
  }
  function cosmos(t) {
    const first = ease(t, 27, 30.01)
    const middle = ease(t, 28.55, 31.12)
    const coast = ease(t, 30.45, 35.29)
    const end = ease(t, 34.61, 35.97)
    const y = 1075 + 12 * middle - 113 * end
    const r = (1366 - 934 * middle - 55 * coast) * Math.exp(-5.1 * end)
    if (t < 30)
      subject(7, 540, 1075, 1917 - 1270 * first, {
        spin: 0.22 + 0.16 * (t - 27),
        roll: -0.38,
        alpha: fade(t, 26.85, 30.02, 0.92),
      })
    if (t >= 28.12) {
      subject(8, 540, y, r, {
        spin: 0.035 + 0.121 * (t - 28.04),
        roll: -0.28 - 0.021 * (t - 28),
        alpha: fade(t, 28.14, 35.93, 1.01),
      })
    }
    return { r, y }
  }
  function waves(t, craft) {
    const visibility = fade(t, 12.35, 14.87, 0.38)
    if (visibility < 0.01 || !craft) return
    const { sx, sy, x, y, r } = craft
    const dx = x - r * 0.42,
      dy = y - r * 0.365
    const len = Math.hypot(dx - sx, dy - sy)
    ctx.save()
    ctx.globalAlpha = visibility
    const angle = Math.atan2(sy - dy, sx - dx)
    ctx.translate(dx, dy)
    ctx.rotate(angle)
    ctx.lineWidth = 2.6
    for (let i = 0; i < 4; i++) {
      const f = ((t - 11.3) * 0.618 + i * 0.25) % 1
      const size = len * (0.1 + 0.9 * f)
      const sweep = 0.21 + 0.53 * (1 - f)
      const alpha = Math.sin(f * PI)
      ctx.strokeStyle = 'rgba(255,197,124,' + alpha * 0.91 + ')'
      ctx.beginPath()
      ctx.arc(0, 0, size, -sweep, sweep)
      ctx.stroke()
    }
    ctx.strokeStyle = '#ffcd8880'
    ctx.setLineDash([4, 10])
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(len, 0)
    ctx.stroke()
    dot(len, 0, 6, '#fff8dc', 30)
    ctx.restore()
    ctx.save()
    ctx.globalAlpha = visibility
    line('EARTH', sx, sy - 58, 29, { color: gold, family: 'Plex', spacing: 0.13, weight: 400 })
    ctx.restore()
  }

  const label = { family: 'Plex', weight: 400, spacing: 0.135, color: gold }
  const bright = { color: gold, weight: 560 }
  function titles(t) {
    caption(
      t,
      0,
      2.64,
      385,
      [
        ['How far is', 89],
        ['Voyager 1?', 137, bright],
      ],
      { first: true }
    )
    caption(t, 3.04, 5.68, 402, [
      ['It left Earth', 95],
      ['in 1977.', 122, bright],
    ])
    caption(
      t,
      5.62,
      7.15,
      394,
      [
        ['MARCH 1979', 33, label],
        ['Jupiter', 121],
      ],
      { intro: 0.18, out: 0.16 }
    )
    caption(
      t,
      7.1,
      8.96,
      394,
      [
        ['NOVEMBER 1980', 33, label],
        ['Saturn', 121],
      ],
      { intro: 0.19, out: 0.16 }
    )
    caption(t, 8.93, 11.92, 407, [
      ['DECEMBER 2026', 33, label],
      [km + ' billion km', 118],
      ['from Earth', 63, { weight: 445 }],
    ])
    caption(t, 11.9, 14.97, 418, [
      ['A signal takes', 76],
      ['over 24 hours', 111, bright],
      ['to reach Earth.', 76],
    ])
    caption(t, 14.95, 18.71, 392, [
      ['The nearest star', 76],
      ['beyond the Sun is', 76],
      [ratio + '× farther.', 113, bright],
    ])
    caption(t, 15.94, 18.14, 1544, [['PROXIMA CENTAURI', 32, label]])
    caption(t, 18.69, 22.39, 395, [
      ['Shrink the Milky Way', 89],
      ['to the size of Earth.', 89, bright],
    ])
    caption(t, 22.36, 25.52, 398, [
      ['Voyager would be just', 73],
      [cm + ' cm', 138, bright],
      ['from home.', 73],
    ])
    caption(t, 25.48, 28.59, 391, [
      ['Our galaxy is', 91],
      ['one of billions.', 107, bright],
    ])
    caption(t, 28.56, 32.38, 393, [
      ['THE OBSERVABLE UNIVERSE', 33, label],
      ['93 billion', 137],
      ['light-years across', 70, { weight: 455 }],
    ])
    caption(t, 32.36, 35.69, 400, [
      ['That’s', 75],
      [multiple + ' trillion times', 107, bright],
      ['the distance to Voyager.', 71],
    ])
  }
  // A subtle chapter scale connects the shots without desktop controls.
  function waypoints(t, p) {
    const alpha = fade(t, 0.04, 35.72, 0.5)
    ctx.save()
    ctx.globalAlpha = alpha * 0.89
    const l = 202,
      r = 878,
      y = 1652
    const x = l + (r - l) * clamp(p / 8)
    ctx.strokeStyle = '#ffffff61'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(l, y)
    ctx.lineTo(r, y)
    ctx.stroke()
    ctx.strokeStyle = gold
    ctx.beginPath()
    ctx.moveTo(l, y)
    ctx.lineTo(x, y)
    ctx.stroke()
    for (let i = 0; i <= 64; i++) {
      const pos = mix(l, r, i / 64)
      if (i % 8 === 0) dot(pos, y, 4.45, pos < x ? gold : '#bac4d2', 0)
      else {
        ctx.fillStyle = '#fbfcff83'
        ctx.fillRect(pos, y - (i % 4 === 0 ? 19 : 15), 1.3, i % 4 === 0 ? 11 : 7)
      }
    }
    ctx.beginPath()
    ctx.arc(x, y, 13, 0, PI * 2)
    ctx.lineWidth = 2
    ctx.fillStyle = '#151723'
    ctx.fill()
    ctx.stroke()
    dot(x, y, 6, gold, 17)
    ctx.restore()
  }
  if (!flybys)
    return prepareZoom({ scene, output, ctx, s, bg, subject, gradient, line, dot, caption, bright, label })
  return function frame(t) {
    const path = curve(
      [
        [0, 0],
        [4.4, 0.11],
        [5.38, 1],
        [6, 2],
        [8.87, 2.99],
        [13.5, 3],
        [16.64, 4],
        [20.81, 5],
        [25.3, 5.03],
        [26.41, 6],
        [28.85, 7],
        [31.43, 8],
        [36, 8],
      ],
      t
    )
    const jump =
      pulse(t, 3.0, 0.46) +
      pulse(t, 5.4, 0.6) * 0.87 +
      pulse(t, 7.1, 0.57) * 0.67 +
      pulse(t, 8.93, 0.54) +
      pulse(t, 15.18, 0.68) +
      pulse(t, 18.79, 0.78) +
      pulse(t, 25.55, 0.72) +
      pulse(t, 28.5, 0.85) * 0.53 +
      pulse(t, 35.43, 0.44)
    const loop = ease(t, 35.29, 36)
    const simTime = mix(t, 0, loop)
    const progress = mix(path, 0, loop)
    const travel = t * 0.303 + path * 0.86
    scene.start({
      time: simTime,
      progress,
      travel,
      speed: jump * 0.87 * (1 - loop),
      focus: [540 * s, 1075 * s],
      pixel: 1.53 * s,
      stars: 1.09,
      dim: 1.14,
      shift: [Math.sin(simTime * 0.285), Math.sin(simTime * 0.2)],
    })
    let earth, craft
    if (t < 6.35) earth = intro(t)
    if (t > 5.13 && t < 9.56) planets(t)
    if (t > 8.25 && t < 16) craft = interstellar(t)
    if (t > 17.97 && t < 22.75) galaxy(t)
    if (t > 14.75 && t < 19.65) star(t)
    if (t > 26.8) cosmos(t)
    if (t >= 22.75 && t < 29.4) cluster(t)
    if (t > 35.27) {
      const reset = ease(t, 35.27, 36)
      subject(0, 1240, 2220 + 480 * (1 - reset), 1370, {
        spin: -0.203,
        roll: 0.272,
        tilt: 0.26,
        alpha: reset,
      })
      subject(3, 500 - 845 * (1 - reset), 1040 + 258 * (1 - reset), 501, {
        pitch: 0.628,
        yaw: 1.415,
        roll: 0.712,
        subtle: 0,
        alpha: reset,
      })
    }
    const flash =
      pulse(t, 5.71, 0.24) * 0.43 +
      pulse(t, 8.897, 0.24) * 0.64 +
      pulse(t, 22.264, 0.221) * 0.78 +
      pulse(t, 35.42, 0.105) * 0.76
    if (flash > 0.001) glow(540, 1089, 2960, [0.765, 0.888, 1], flash * 1.64, 0.3)
    ctx.setTransform(s, 0, 0, s, 0, 0)
    ctx.drawImage(bg, 0, 0, 1080, 1920)
    gradient(0, 708, 0.61)
    const titleMatte = 0.41 * fade(t, 8.5, 15.47, 0.8) + 0.76 * fade(t, 24.95, 30.86, 0.68)
    if (titleMatte > 0.001) {
      ctx.fillStyle = 'rgba(1,4,10,' + titleMatte + ')'
      ctx.fillRect(0, 0, 1080, 443)
      gradient(443, 814, titleMatte)
    }
    gradient(1920, 1450, 0.76)
    if (t >= 3.31 && t <= 5.29) {
      const a = fade(t, 3.31, 5.22, 0.37)
      const point = geoPoint(-80.58, 28.58, earth.spin, 0.372, 0.156)
      const x = earth.x + point[0] * earth.radius,
        y = earth.y - point[1] * earth.radius
      ctx.save()
      ctx.globalAlpha = a
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(x, y, 18, 0, PI * 2)
      ctx.strokeStyle = gold
      ctx.stroke()
      dot(x, y, 7, gold, 22)
      ctx.beginPath()
      ctx.moveTo(x + 13, y - 13)
      ctx.lineTo(x + 87, y - 106)
      ctx.lineTo(x + 349, y - 106)
      ctx.strokeStyle = '#ffe3bdce'
      ctx.stroke()
      line('CAPE CANAVERAL', x + 209, y - 141, 25, {
        color: white,
        family: 'Plex',
        spacing: 0.067,
        weight: 400,
      })
      ctx.restore()
    }
    if (craft) waves(t, craft)
    titles(t)
    waypoints(t, path)
    if (t > 35.48) {
      ctx.save()
      ctx.globalAlpha = ease(t, 35.48, 36)
      ctx.translate(0, 43 * (1 - ctx.globalAlpha))
      titles(0)
      ctx.restore()
    }
    return output
  }
}
