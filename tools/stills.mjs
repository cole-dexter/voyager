import { openRenderer, writeFrame } from './offline.mjs'
const size = (process.env.SIZE || '1440x900').split('x').map(Number)
const { page, browser } = await openRenderer(...size)
try {
  for (const id of process.argv.slice(2)) {
    const [progress, roll, pitch, yaw, spin, tilt] = id.split(',').map((v) => (v === '' ? undefined : +v))
    const start = Date.now()
    await writeFrame(
      page,
      (config) => {
        const { progress, roll, pitch, yaw, spin, tilt, show, seconds } = config
        const w = canvas.width,
          h = canvas.height
        scene.start({ time: seconds, progress, pixel: h / 900 })
        if (show === 'close')
          scene.subject(progress, {
            x: w * 0.5,
            y: h * 0.5,
            r: Math.min(w * 0.38, h * 0.38),
            roll,
            pitch,
            yaw,
            spin,
            tilt,
          })
        else if (show === 'angle')
          scene.subject(progress, {
            x: w * 0.66,
            y: h * 0.468,
            r: Math.min(w * 0.25, h * 0.37),
            roll,
            pitch,
            yaw,
            spin,
            tilt,
          })
        else portrait(scene, { progress })
        return canvas.toDataURL('image/png')
      },
      {
        progress,
        roll,
        pitch,
        yaw,
        spin,
        tilt,
        seconds: +(process.env.TIME || 0),
        show: process.env.SHOW || '',
      },
      (process.env.OUT || '.render/checks/') + id + '.png'
    )
    console.log(id, Date.now() - start + 'ms')
  }
} finally {
  await browser.close()
}
