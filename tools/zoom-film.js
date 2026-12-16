// A vertical, unbroken pullback. Reframe the live map for the social safe
// area and retime its logarithmic distance to beats in the original score.
import { Field } from '../dist/app/field.js'
import { Backdrop } from '../dist/app/backdrop.js'
import { chart } from '../dist/app/chart.js'
import { camera } from '../dist/app/camera.js'
import { journey, curve, LIMIT } from '../dist/app/journey.js'
import { mix, smooth, FILM_DATE, PROXIMA, EARTH, UNIVERSE, GALAXY } from '../dist/app/scales.js'

const route = journey(FILM_DATE)
const { range, anchors } = route
const dist = (id) => route.items.find((s) => s.id === id).z
const km = (range / 1e9).toFixed(2)
const ratio = (Math.round(PROXIMA / range / 10) * 10).toLocaleString('en-US')
const cm = Math.round((range / GALAXY) * EARTH * 1e5)
const total = Math.round(UNIVERSE / range / 1e12)
const gold = '#ffc17f'
const tau = Math.PI * 2
// Only the camera position changes here. Planets, debris, and both probes
// continue to use the same physical origins and camera as the interactive map.
export const zoomPath = curve([
  [0, 0],
  [1.62, 0.021],
  [3.1, 0.17],
  [3.77, 0.53],
  [4.82, dist('moon')],
  [5.73, dist('l2')],
  [6.94, dist('sun')],
  [7.92, dist('jupiter')],
  [8.96, dist('saturn')],
  [10.1, 6.04],
  [11.74, dist('voyager')],
  [13.41, 6.51],
  [14.8, 6.95],
  [15.87, dist('oort')],
  [17.12, 9.285],
  [18.91, dist('proxima')],
  [19.39, 9.57],
  [20.5, 9.96],
  [21.64, dist('local-stars')],
  [22.78, dist('bubble')],
  [23.98, dist('orion')],
  [25.52, dist('milky-way')],
  [26.42, 14.12],
  [27.43, dist('satellites')],
  [28.46, dist('andromeda')],
  [29.3, dist('group')],
  [30.35, dist('virgo')],
  [31.25, dist('cosmic-web')],
  [32.35, dist('voids')],
  [33.5, 19.56],
  [34.56, 19.804],
  [35.61, LIMIT],
])

export async function prepareZoom({
  scene,
  output,
  ctx,
  s,
  bg,
  subject,
  gradient,
  line,
  dot,
  caption,
  bright,
  label,
}) {
  const field = new Field()
  const sky = new Backdrop(field)
  await field.load()

  function typography(t) {
    caption(
      t,
      0,
      2.86,
      383,
      [
        ['How far is', 89],
        ['Voyager 1?', 137, bright],
      ],
      { first: true }
    )
    caption(t, 2.91, 5.9, 374, [
      ['It left Earth', 90],
      ['in 1977.', 119, bright],
    ])
    caption(t, 5.89, 8.96, 364, [
      ['Past Jupiter.', 97],
      ['Past Saturn.', 97, bright],
    ])
    caption(t, 8.95, 11.95, 365, [
      ['DECEMBER 15, 2026', 33, label],
      [km + ' billion km', 117],
      ['from Earth', 64, { weight: 450 }],
    ])
    caption(t, 11.93, 14.96, 365, [
      ['Its signal takes', 74],
      ['over 24 hours', 106, bright],
      ['to get home.', 75],
    ])
    caption(t, 14.96, 17.02, 363, [
      ['Now watch', 88],
      ['the gap.', 117, bright],
    ])
    caption(
      t,
      17,
      19.37,
      363,
      [
        ['49 years of travel.', 82],
        ['Less than a pixel.', 94, bright],
      ],
      { intro: 0.18 }
    )
    caption(t, 19.35, 22.38, 362, [
      ['The nearest star', 73],
      ['beyond the Sun is', 73],
      [ratio + '× farther.', 108, bright],
    ])
    caption(t, 22.36, 25.46, 363, [
      ['Shrink our galaxy', 86],
      ['to Earth’s size.', 99, bright],
    ])
    caption(t, 25.45, 28.57, 365, [
      ['Voyager would be', 67],
      [cm + ' cm', 136, bright],
      ['from home.', 70],
    ])
    caption(t, 28.54, 32.34, 364, [
      ['THE OBSERVABLE UNIVERSE', 39, label],
      ['93 billion', 134],
      ['light-years across', 70, { weight: 460 }],
    ])
    caption(t, 32.32, 35.49, 354, [
      ['That’s', 70],
      [total + ' trillion times', 103, bright],
      ['the distance to Voyager.', 68],
    ])
  }
  function scale(z, t) {
    const l = 164,
      r = 896,
      y = 1584
    const x = mix(l, r, Math.max(0, z / LIMIT))
    ctx.save()
    ctx.globalAlpha = 0.94 * smooth(2.93, 3.62, t) * (1 - smooth(35, 35.61, t))
    ctx.fillStyle = '#ffffff61'
    ctx.fillRect(l, y - 1, r - l, 2)
    ctx.fillStyle = gold
    ctx.fillRect(l, y - 1, x - l, 2)
    for (let i = 0; i < 80; i++) {
      const p = mix(l, r, i / 80)
      const size = i % 4 ? 7 : 13
      ctx.fillStyle = p < x ? '#ffc17f96' : '#f4f8ff84'
      ctx.fillRect(p, y - 7 - size, 1.4, size)
    }
    for (const a of anchors) {
      const p = mix(l, r, a.z / LIMIT)
      dot(p, y, 4.7, p <= x ? gold : '#bbcde6', 0)
    }
    dot(x, y, 12, '#0b1223', 0)
    ctx.beginPath()
    ctx.arc(x, y, 13, 0, tau)
    ctx.lineWidth = 2.2
    ctx.strokeStyle = gold
    ctx.stroke()
    dot(x, y, 6, gold, 13)
    ctx.restore()
  }
  function picture(t) {
    const z = zoomPath.at(t)
    const m = camera({ w: 1080, h: 1920, range, time: t, z, film: true })
    // Start just above Earth. The same globe recedes until it becomes a
    // point. The probe passes in the foreground, close to the camera.
    if (t < 3.25) {
      const offset = (1 - smooth(0.04, 3.25, t)) ** 1.36
      m.orbit[0] = (0.028 + 0.01 * t) * tau * offset
    }
    sky.gpu(scene, m)
    if (t < 3.14) {
      const a = smooth(0, 2.87, t)
      const pass = smooth(1.8, 3.19, t)
      subject(3, 642 + 39 * a + 1760 * pass, 1141 - 72 * a - 1205 * pass, 432 + 127 * a + 1350 * pass, {
        pitch: 0.628 + 0.081 * Math.sin(t * 0.88),
        yaw: 1.415 - 0.376 * a - 0.19 * pass,
        roll: 0.712 - 0.088 * a - 0.37 * pass,
        subtle: 0,
      })
    }
    ctx.drawImage(bg, 0, 0, 1080, 1920)
    if (t > 1.65) chart(ctx, m, field, true)
    gradient(0, 752, 0.94)
    gradient(1920, 1325, 0.85)
    typography(t)
    scale(z, t)
  }
  // Match the last beat to the opening frame for a clean replay on feeds.
  // Keep this one dissolve outside the outward camera movement.
  let start
  function still() {
    if (start) return start
    picture(0)
    start = document.createElement('canvas')
    start.width = output.width
    start.height = output.height
    start.getContext('2d').drawImage(output, 0, 0)
    return start
  }
  return function frame(t) {
    ctx.setTransform(s, 0, 0, s, 0, 0)
    if (t > 35.53) still()
    picture(t)
    if (t > 35.53) {
      ctx.save()
      ctx.globalAlpha = smooth(35.53, 36, t)
      ctx.drawImage(start, 0, 0, 1080, 1920)
      ctx.restore()
    }
    return output
  }
}
