// Synthesized engine, running gear and weather. No sample requests or microphone.
// Cylinders, low-pass cutoff, exhaust level, horn notes, diesel character.
const tune = [
  [8, 995, 0.34, 413, 514, 0],
  [4, 680, 0.21, 400, 500, 0],
  [6, 710, 0.25, 360, 453, 0],
  [4, 780, 0.28, 431, 543, 0],
  [4, 640, 0.26, 354, 447, 1],
  [6, 520, 0.36, 273, 345, 1],
  [4, 660, 0.25, 392, 490, 0],
  [8, 575, 0.31, 304, 372, 1],
  [8, 880, 0.3, 402, 508, 0],
]
const clip = (n) => Math.max(0, Math.min(1, n))
const tau = 2 * Math.PI
function gain(c, to, value = 0) {
  const n = c.createGain()
  n.gain.value = value
  n.connect(to)
  return n
}
function filter(c, to, type, freq, q) {
  const n = c.createBiquadFilter()
  n.type = type
  n.frequency.value = freq
  n.Q.value = q
  n.connect(to)
  return n
}
function loop(c, to, buffer, offset = 0) {
  const n = c.createBufferSource()
  n.buffer = buffer
  n.loop = true
  n.connect(to)
  n.start(0, offset)
  return n
}
function periodic(c, to, f, coefficients) {
  const n = c.createOscillator()
  const imaginary = Float32Array.from([0, ...coefficients])
  n.setPeriodicWave(c.createPeriodicWave(new Float32Array(imaginary.length), imaginary))
  n.frequency.value = f
  n.connect(to)
  n.start()
  return n
}
function target(param, value, t, slew = 0.05) {
  if (!Number.isFinite(value)) return
  param.setTargetAtTime(value, t, slew)
}

export class Sound {
  resume() {
    if (!window.AudioContext) return
    if (!this.ctx) this.setup()
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    this.enabled = true
  }
  setup() {
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
    this.master = gain(c, c.destination)
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -12
    limiter.ratio.value = 5
    limiter.attack.value = 0.004
    limiter.release.value = 0.18
    limiter.connect(this.master)
    const bus = (this.bus = filter(c, limiter, 'highpass', 29, 0.4))
    const hiss = (this.hiss = c.createBuffer(2, Math.floor(c.sampleRate * 3.17), c.sampleRate))
    for (let j = 0; j < 2; j++) {
      const samples = hiss.getChannelData(j)
      for (let n = 0; n < samples.length; n++) samples[n] = 2 * Math.random() - 1
    }
    const layer = (type, hz, q, start) => {
      const channel = gain(c, bus),
        eq = filter(c, channel, type, hz, q)
      const noise = loop(c, eq, hiss, start)
      return { vol: channel.gain, hz: eq.frequency, rate: noise.playbackRate }
    }
    this.road = layer('bandpass', 158, 0.64, 0.61)
    this.wind = layer('lowpass', 800, -2, 1.2)
    this.skid = layer('bandpass', 1110, 5, 2.1)
    this.spray = layer('highpass', 2350, -2, 0.24)
    this.rain = layer('bandpass', 1240, 1.1, 1.62)
    this.air = layer('bandpass', 240, 1.7, 2.66)

    // One crank cycle takes two turns. Different firing accents and slight
    // timing variation keep exhaust and valve noise distinct across classes.
    const exhaust = gain(c, bus)
    this.engineVol = exhaust.gain
    this.manifold = filter(c, exhaust, 'lowpass', 320, 0.2)
    this.exhaust = periodic(c, this.manifold, 45, [1, 0.52, 0.38, 0.35, 0.28, 0.22, 0.12, 0.17, 0.11, 0.09, 0.05])
    this.valve = periodic(
      c,
      gain(c, this.manifold, 0.4),
      16,
      [0.32, 0.9, 0.42, 0.48, 0.17, 0.38, 0.22, 0.13, 0.15, 0.22, 0.13, 0.12, 0.12, 0.2, 0.14],
    )
    this.variation = filter(c, gain(c, this.exhaust.detune, 66), 'lowpass', 24, 0.45)
    loop(c, this.variation, hiss)
    this.horn = gain(c, bus)
    this.horns = [0, 1].map(() =>
      periodic(c, this.horn, 400, [0.58, 1, 0.65, 0.42, 0.32, 0.23, 0.09, 0.16, 0.04, 0.05]),
    )
    this.siren = gain(c, bus)
    this.wail = periodic(c, this.siren, 825, [1, 0.25, 0.05, 0.13, 0.03])
    this.signal = false
    this.lastClick = 0
    this.lastFlash = 0
    this.lastGear = 0
    this.lastThunder = -10
    this.prevV = 0
    this.prevT = 0
  }
  burst(freq, length, level, delay = 0, kind = 'bandpass', q = 1.1) {
    const c = this.ctx,
      t = c.currentTime + delay
    const envelope = gain(c, this.bus),
      eq = filter(c, envelope, kind, freq, q)
    const node = c.createBufferSource()
    node.buffer = this.hiss
    node.loop = true
    node.connect(eq)
    envelope.gain.setValueAtTime(0, t)
    envelope.gain.linearRampToValueAtTime(level, t + Math.min(0.033, length * 0.075))
    envelope.gain.exponentialRampToValueAtTime(0.00005, t + length)
    node.start(t, Math.random())
    node.stop(t + length + 0.03)
    node.onended = () => {
      node.disconnect()
      eq.disconnect()
      envelope.disconnect()
    }
  }
  pause() {
    if (!this.ctx) return
    this.enabled = false
    target(this.master.gain, 0, this.ctx.currentTime, 0.022)
  }
  update(car, weather = {}, volume = 1, horn = false) {
    const c = this.ctx
    if (!c || !this.enabled || c.state !== 'running') return
    const t = c.currentTime,
      v = Math.abs(car.v || 0),
      load = clip(car.throttle || 0)
    const speed = clip(v / 37),
      rpm = car.rpm ?? 750
    const [cyl, cutoff, level, low, high, diesel] = tune[car.model] || tune[0]
    const rev = clip(rpm / (diesel ? 4400 : 7000))
    const rain = clip(weather.rain || 0),
      snow = clip(weather.snow || 0)
    const pulse = Math.max(8, rpm / 120) * (1 + 0.007 * Math.sin(13 * t) + 0.002 * Math.sin(36 * t))
    target(this.master.gain, clip(volume > 1 ? volume / 100 : volume), t, 0.035)
    target(
      this.engineVol,
      rpm < 75 ? 0 : level * (0.28 + 0.34 * rev + 0.53 * load) * (car.shiftTime > 0 ? 0.56 : 1),
      t,
      0.08,
    )
    target(this.exhaust.frequency, pulse * cyl, t, 0.042)
    target(this.valve.frequency, pulse * 2.003, t, 0.038)
    target(this.manifold.frequency, cutoff * (0.28 + 0.8 * rev + 0.47 * load), t)
    target(this.air.hz, 186 + rev * 780, t)
    target(this.air.vol, (rpm > 75 ? 0.035 : 0) + load * 0.17 + rev * (diesel ? 0.18 : 0.11), t, 0.12)

    target(this.road.hz, 93 + speed * 210, t)
    target(this.road.vol, Math.sqrt(speed) * (0.42 + 0.08 * rain - 0.15 * snow), t, 0.2)
    target(this.road.rate, 0.54 + 0.94 * speed, t, 0.14)
    target(this.wind.hz, 420 + speed * 1070, t)
    target(this.wind.vol, 0.21 * speed ** 1.73 + snow * 0.07, t, 0.18)
    target(this.skid.hz, 870 + speed * 650 + Math.sin(47 * t) * 55, t, 0.02)
    target(this.skid.vol, clip((car.slip || 0) * 2.1) * clip(v / 9) * 0.49, t, 0.027)
    target(this.spray.vol, clip(weather.wet || rain) * speed * 0.073, t, 0.1)
    target(this.rain.vol, rain * 0.24 + snow * 0.013, t, 0.16)
    if (rain > 0 && Math.random() < rain * Math.min(0.8, (t - this.prevT) * 26)) {
      this.burst(
        760 + Math.random() * 3300,
        0.053 + Math.random() * 0.09,
        (0.02 + 0.12 * Math.random()) * rain,
        0,
        'bandpass',
        4,
      )
    }
    const flash = weather.flash || 0
    if (flash > 0.5 && this.lastFlash <= 0.5 && t - this.lastThunder > 2) {
      const delay = 0.36 + 2.3 * Math.random()
      this.burst(270, 1.7, 0.68, delay, 'lowpass')
      for (let i = 0; i < 4; i++)
        this.burst(70 + Math.random() * 90, 3, 0.85 - i * 0.13, delay + i * 0.45, 'lowpass', 3)
      this.lastThunder = t
    }
    this.lastFlash = flash
    target(this.horns[0].frequency, low, t)
    target(this.horns[1].frequency, high, t)
    target(this.horn.gain, horn ? 0.178 : 0, t, horn ? 0.009 : 0.032)
    target(this.siren.gain, car.emergency ? 0.115 : 0, t, 0.061)
    if (car.emergency)
      target(this.wail.frequency, 1015 + 355 * Math.sin((tau * t) / (car.model === 7 ? 1.9 : 3.03)), t, 0.03)
    if (car.signal && (!this.signal || t - this.lastClick > 0.42)) {
      this.burst(this.clickHigh ? 1940 : 1310, 0.061, 0.205, 0, 'bandpass', 2.5)
      this.clickHigh = !this.clickHigh
      this.lastClick = t
    }
    this.signal = !!car.signal
    if (this.lastGear && car.gear !== this.lastGear) this.burst(305, 0.11, 0.21)
    this.lastGear = car.gear
    const dt = t - this.prevT
    if (dt > 0 && dt < 0.22 && this.prevV - v > Math.max(2.7, dt * 33)) {
      this.burst(178, 0.51, 0.91, 0, 'lowpass')
      this.burst(2160, 0.18, 0.23)
    }
    this.prevT = t
    this.prevV = v
  }
}
