// Render the link preview or the full-HD film cover with the site's own 3D scene.
import { openRenderer, writeFrame } from './offline.mjs'
const wide = process.argv.includes('--tour')
const { page, browser } = await openRenderer(2400, wide ? 1350 : 1260)
try {
  await writeFrame(
    page,
    async (wide) => {
      await Promise.all(
        [
          ['Inter', 'inter', '300 800'],
          ['Plex', 'mono', '400'],
        ].map(async ([family, key, weight]) => {
          const font = new FontFace(family, 'url(/dist/assets/fonts/' + key + '.woff2)', { weight })
          document.fonts.add(await font.load())
        })
      )
      scene.start({ time: 0.3, progress: 1.1, dim: 1.2, stars: 1.18, pixel: 1.45, focus: [1580, 722] })
      scene.subject(0, { x: 2240, y: 1780, r: 1280, spin: -0.22, tilt: 0.29, roll: 0.55 })
      scene.subject(3, { x: 1660, y: 556, r: 594, pitch: 0.627, yaw: 1.38, roll: 0.655, subtle: 0 })
      const result = document.createElement('canvas')
      result.width = wide ? 1920 : 1200
      result.height = wide ? 1080 : 630
      const ctx = result.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(canvas, 0, 0, result.width, result.height)
      if (wide) ctx.scale(1.6, 1.6)
      const fade = ctx.createLinearGradient(0, 0, 720, 0)
      fade.addColorStop(0, '#010614ac')
      fade.addColorStop(0.65, '#0106134e')
      fade.addColorStop(1, '#01061300')
      ctx.fillStyle = fade
      ctx.fillRect(0, 0, 720, wide ? 675 : 630)
      if (wide) ctx.translate(0, 22.5)
      ctx.fillStyle = '#ffc281'
      ctx.fillRect(76, 169, 43, 2)
      ctx.font = '400 17px Plex'
      ctx.letterSpacing = '3px'
      ctx.fillText('A JOURNEY OF SCALE', 139, 176)
      ctx.fillStyle = '#fafbff'
      ctx.font = '490 83px Inter'
      ctx.letterSpacing = '-4.2px'
      ctx.fillText('How far is', 71, 279)
      ctx.font = '565 105px Inter'
      ctx.letterSpacing = '-6px'
      ctx.fillStyle = '#ffc281'
      ctx.fillText('Voyager 1?', 70, 387)
      const start = 80,
        end = 498,
        y = 472
      ctx.fillStyle = '#becadd85'
      ctx.fillRect(start, y, end - start, 1)
      ctx.fillStyle = '#ffc281'
      ctx.fillRect(start, y, (end - start) * 0.375, 1)
      for (let i = 0; i <= 64; i++) {
        const x = start + ((end - start) * i) / 64
        ctx.fillStyle = i <= 24 ? '#ffc281' : '#bdc9e0'
        if (i % 8 === 0) {
          ctx.beginPath()
          ctx.arc(x, y + 0.5, i === 24 ? 5 : 3, 0, Math.PI * 2)
          ctx.fill()
          if (i === 24) {
            ctx.strokeStyle = '#ffc281'
            ctx.beginPath()
            ctx.arc(x, y + 0.5, 11, 0, Math.PI * 2)
            ctx.stroke()
          }
        } else {
          ctx.fillStyle = '#dce9ff7a'
          ctx.fillRect(x, y - 5, 1, i % 4 ? -3 : -6)
        }
      }
      return result.toDataURL('image/jpeg', 0.954)
    },
    wide,
    wide ? '.render/Voyager-Journey-cover.jpg' : 'dist/assets/share.jpg'
  )
} finally {
  await browser.close()
}
