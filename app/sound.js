import { smooth } from './scales.js'

// The site score is in E minor. Bring the open fifth up through the octaves
// with distance and briefly echo the film's three radio tones near Voyager.
// Keep the underlying audio element independent for browsers without Web Audio.
export class Harmonics {
  constructor() {
    const context = (this.context = new AudioContext())
    this.voices = []
    this.lastPing = -10
    this.lastZ = null
    for (const [hz, pan] of [
      [82.41, 0],
      [123.47, -0.27],
      [164.81, 0.43],
      [246.94, -0.68],
      [329.63, 0.52],
      [493.88, -0.86],
      [659.25, 0.73],
    ]) {
      const gain = context.createGain()
      const tone = context.createOscillator()
      const position = context.createStereoPanner()
      position.pan.value = pan
      gain.gain.value = 0
      tone.frequency.value = hz
      tone.connect(gain).connect(position).connect(context.destination)
      tone.start()
      this.voices.push(gain.gain)
    }
  }
  setActive(active) {
    if (active) {
      this.lastZ = null
      this.context.resume().catch(() => {})
    } else this.context.suspend().catch(() => {})
  }
  at(z, probe) {
    if (this.lastZ !== null && Math.abs(z - this.lastZ) < 0.008) return
    const now = this.context.currentTime
    const prev = this.lastZ
    this.lastZ = z
    const outer = smooth(3, 7, z),
      stars = smooth(7, 11, z),
      disk = smooth(10, 14, z),
      web = smooth(15, 19, z)
    const levels = [
      0.022 * (1 - stars) + 0.015 * web,
      0.014 * outer * (1 - disk),
      0.01 * (1 - outer) + 0.012 * disk,
      0.009 * stars,
      0.006 * outer * (1 - web),
      0.005 * disk,
      0.004 * web,
    ]
    this.voices.forEach((gain, i) => gain.setTargetAtTime(levels[i], now, 0.65))
    if (
      Math.abs(z - probe) < 0.21 &&
      (prev === null || Math.abs(prev - probe) >= 0.21) &&
      now - this.lastPing > 6
    ) {
      this.lastPing = now
      const c = this.context
      for (const [i, hz] of [987.77, 1318.51, 1567.98].entries()) {
        const t = now + 0.46 * i
        const osc = c.createOscillator(),
          amp = c.createGain(),
          pan = c.createStereoPanner()
        osc.frequency.value = hz
        amp.gain.setValueAtTime(0, t)
        amp.gain.linearRampToValueAtTime(0.016 - 0.002 * i, t + 0.013)
        amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.55)
        pan.pan.value = 0.47 - i * 0.47
        osc.connect(amp).connect(pan).connect(c.destination)
        osc.start(t)
        osc.stop(t + 0.56)
      }
    }
  }
}
