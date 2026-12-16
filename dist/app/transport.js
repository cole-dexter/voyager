import { clamp, mix, smooth } from './scales.js'
import { LIMIT, DURATION, tourPath } from './journey.js'

// Wheel pulses feed one critically damped spring in log distance. Starting a
// fresh tween on every wheel event loses the camera's velocity on trackpads.
export class Transport {
  constructor(route, z = 0) {
    this.path = tourPath(route)
    this.z = this.goal = z
    this.velocity = 0
    this.move = null
    this.playing = false
    this.checkpoint = null
    this.t = 0
    this.cinema = 0
    this.minimum = -0.22
  }
  stop() {
    this.playing = false
    this.move = null
    this.goal = this.z
    this.velocity = 0
  }
  pause() {
    if (!this.playing) return
    this.checkpoint = { t: this.t, z: this.z }
    this.stop()
  }
  exit() {
    this.stop()
    this.checkpoint = null
  }
  place(z) {
    this.stop()
    this.z = this.goal = clamp(z, this.minimum, LIMIT)
  }
  play(at = this.checkpoint?.t) {
    this.exit()
    if (at == null && this.z >= LIMIT - 0.00001) this.z = this.goal = 0
    this.t = at == null ? this.path.inverse(this.z) : clamp(at, 0, DURATION)
    if (at != null) this.z = this.goal = this.path.at(this.t)
    this.playing = true
  }
  wheel(amount, reduced = false) {
    if (this.playing || (this.move && this.move.kind !== 'wheel')) this.stop()
    this.goal = clamp(this.goal + amount, this.minimum, LIMIT)
    if (reduced) this.place(this.goal)
    else this.move = { kind: 'wheel' }
  }
  // For a fast one-finger swipe, match the release velocity and let it
  // decay to zero. A cubic ease-out with distance v*T/3 starts at speed v.
  glide(speed, reduced = false) {
    if (reduced || !Number.isFinite(speed) || Math.abs(speed) < 0.52) return
    this.stop()
    const duration = 0.57
    this.goal = clamp(this.z + (clamp(speed, -4.2, 4.2) * duration) / 3, this.minimum, LIMIT)
    if (this.goal !== this.z) this.move = { kind: 'glide', from: this.z, elapsed: 0, duration }
  }
  travel(z, reduced = false, seconds) {
    this.stop()
    this.goal = clamp(z, this.minimum, LIMIT)
    const d = Math.abs(this.goal - this.z)
    if (reduced || d < 0.00003) return this.place(this.goal)
    this.move = { kind: 'travel', from: this.z, elapsed: 0, duration: seconds ?? 0.62 + 0.54 * d ** 0.78 }
  }
  tick(dt, reduced = false) {
    const before = this.playing || !!this.move
    const cinematic = this.playing ? 1 : this.checkpoint ? this.cinema : 0
    this.cinema = reduced ? cinematic : mix(this.cinema, cinematic, 1 - Math.exp(-dt * 5.6))
    if (Math.abs(this.cinema - cinematic) < 0.0001) this.cinema = cinematic
    if (this.playing) {
      this.t = Math.min(this.t + dt, DURATION)
      this.goal = this.z = this.path.at(this.t)
      if (this.t === DURATION) this.stop()
    } else if (this.move?.kind === 'travel' || this.move?.kind === 'glide') {
      const tr = this.move
      tr.elapsed += dt
      const u = clamp(tr.elapsed / tr.duration)
      this.z = mix(tr.from, this.goal, tr.kind === 'glide' ? 1 - (1 - u) ** 3 : smooth(0, 1, u))
      if (u >= 1) this.place(this.goal)
    } else if (this.move?.kind === 'wheel') {
      const omega = 17
      const dist = this.z - this.goal
      const change = this.velocity + dist * omega
      const damping = Math.exp(-omega * dt)
      this.z = clamp(this.goal + (dist + dt * change) * damping, this.minimum, LIMIT)
      this.velocity = (this.velocity - omega * dt * change) * damping
      if (Math.abs(this.z - this.goal) < 0.00007 && Math.abs(this.velocity) < 0.0018) this.place(this.goal)
    }
    return before && !this.playing && !this.move
  }
}
