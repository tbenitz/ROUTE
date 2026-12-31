import { install, atlas } from './network.js'
import { layout, nearby } from './towns.js'
import { crossings } from './data/crossings.js'
export const MILE = 1609.344
export const clamp = (v, l = 0, h = 1) => Math.min(h, Math.max(l, v)),
  mix = (a, b, x) => a + (b - a) * x
export function rand(seed) {
  let a = Math.sin(seed * 11.753 + 7.731) * 43657.77
  return a - Math.floor(a)
}
function seek(data, s, key) {
  let a = 0,
    b = data.length
  while (a < b) {
    let c = (a + b) >> 1
    if ((key ? data[c][0] : data[c]) <= s) a = c + 1
    else b = c
  }
  return a - 1
}
export function openRoad(meta) {
  return new Promise((resolve, reject) => {
    let worker = new Worker(new URL('./path-worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      data.error ? reject(Error(data.error)) : resolve(new Road(meta, data))
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(Error(e.message))
    }
    worker.postMessage(meta.id)
  })
}
export class Road {
  constructor(meta, data) {
    Object.assign(this, meta, data)
    this.dem = new Int16Array(data.elevation || 0)
    this.isInterstate = ['90', '80', '66modern'].includes(this.id)
    const [over = [], decks = [], rivers = [], types = {}, streetNames = {}] = crossings[this.id] || []
    this.overpasses = over
    this.bridgeTypes = types
    this.streetNames = streetNames
    this.structures = [
      ...(this.structures || []),
      ...decks.map(([a, b, rail]) => [a, b, 'viaduct', rail ? 'Railway crossing' : 'Elevated roadway', rail]),
      ...rivers.map(([a, b, name]) => [a, b, 'bridge', name]),
    ].sort((a, b) => a[0] - b[0])
    // Additional representative urban elevated freeway segments. Leave a full
    // approach on both sides of inventoried structures.
    for (const [m, name, , pop] of this.towns) {
      if (pop < 85000) continue
      for (const d of [1300, -1300, 2700, -2700, 4300, -4300, 5300]) {
        const a = m + d,
          b = a + 330 + Math.floor(rand(m) * 340)
        if (
          a < 400 ||
          b + 350 > this.length ||
          !this.highway(a) ||
          !this.highway(b) ||
          this.structureAt((a + b) / 2, (b - a) / 2 + 330) ||
          this.underpassAt((a + b) / 2, (b - a) / 2 + 170)
        )
          continue
        this.structures.push([a, b, 'viaduct', name + ' elevated expressway', false, 'illustrative'])
        this.structures.sort((a, b) => a[0] - b[0])
        break
      }
    }
    const areas = atlas(this.id)
    this.structures = this.structures.filter(([a, b]) => !areas.some((c) => a < c.hi && b > c.lo))
    this.overpasses = this.overpasses.filter((s) => !areas.some((c) => s >= c.lo && s <= c.hi))
    this.buildGrades()
    install(this)
    this.laneSamples = this.junctions.filter((j) => j[3] >= 2)
    this.stops = []
    const add = (s, type, name) => {
      if (this.city(s, 110)) return
      if (type !== 'service' && this.highway(s)) return
      if (this.structureAt(s, 74) || this.underpassAt(s, 45)) return
      if (s < 60 || s > this.length - 100 || this.stops.some((st) => Math.abs(st.s - s) < 150)) return
      this.stops.push({ s, type, name })
    }
    for (let [s, name, st, pop] of this.towns) {
      const pos = s < 1 ? 550 : s - 270
      if (s < 1 || (pop > 12000 && (!this.highway(s) || rand(s + 31) < 0.33)) || rand(s + 12) < 0.1)
        add(pos, 'service', name)
      if (this.highway(s)) continue
      for (
        let j = -Math.min(8, Math.floor(Math.sqrt(pop) / 180));
        j <= Math.min(8, Math.floor(Math.sqrt(pop) / 180));
        j++
      ) {
        let near = s + 480 * j
        let k = seek(this.junctions, near - 200, true) + 1,
          jun = this.junctions[k]
        add(jun && jun[0] < near + 180 ? jun[0] : near, pop > 8500 ? 'light' : 'stop', name)
      }
    }
    for (let s = 22000; s < this.length; s += 31000 + rand(s) * 19000) {
      if (!this.stops.some((o) => o.type === 'service' && Math.abs(o.s - s) < 13500))
        add(s, 'service', 'Highway rest area')
    }
    for (let [s, , kind] of this.junctions) {
      if (!this.highway(s) && kind === 'turn' && this.near(s).urban > 0.3)
        add(s, 'light', this.near(s).town[1])
    }
    this.stops.sort((a, b) => a.s - b.s)
    this.services = this.stops.filter((a) => a.type === 'service')
    this.hubs = layout(this)
  }
  hub(s, pad = 0) {
    return nearby(this.hubs, s, pad)
  }
  city(s, pad = 0) {
    return this.cities?.find((c) => s >= c.lo - pad && s < c.hi + pad)
  }
  highway(s) {
    const area = this.city(s)
    if (area) return area.high
    const i = seek(this.freeway, s, true)
    return this.isInterstate || (i >= 0 && s < this.freeway[i][1])
  }
  near(s) {
    let i = Math.max(0, seek(this.towns, s, true)),
      t = this.towns[i],
      next = this.towns[i + 1]
    if (next && next[0] - s < s - t[0]) t = next
    const radius = 1350 + Math.min(22400, Math.sqrt(t[3]) * 17)
    return { town: t, urban: clamp(1 - Math.abs(t[0] - s) / radius) * clamp(0.38 + Math.sqrt(t[3]) / 460) }
  }
  gps(s) {
    const i = clamp(seek(this.d, s), 0, this.d.length - 2),
      r = clamp((s - this.d[i]) / (this.d[i + 1] - this.d[i] || 1)),
      n = i * 2
    return {
      lat: mix(this.xy[n], this.xy[n + 2], r),
      lon: mix(this.xy[n + 1], this.xy[n + 3], r),
      state: this.states[Math.max(0, seek(this.states, s, true))][1],
    }
  }
  // Lookup remains logarithmic as the inventory grows. Only the renderer
  // needs all crossings in a streamed section.
  structureAt(s, pad = 0) {
    const i = seek(this.structures, s + pad, true)
    return i >= 0 && this.structures[i][1] >= s - pad ? this.structures[i] : undefined
  }
  underpassAt(s, pad) {
    const i = seek(this.overpasses, s + pad, false)
    return i >= 0 && this.overpasses[i] >= s - pad
  }
  // Terrain tiles often sample the river or street below a deck. Reconstruct
  // short approaches with a smooth profile. A shared profile for tires,
  // traffic, cameras, pavement and barriers prevents floating at the seams.
  buildGrades() {
    const stride = this.stride,
      n = this.heading.length
    const base = new Float32Array(n),
      profile = new Float32Array(n)
    for (let i = 0; i < n; i++) profile[i] = base[i] = this.demHeight(i * stride, 0)
    for (const [a, b, type] of this.structures) {
      if (type === 'tunnel') continue
      const length = b - a
      const rise =
        type === 'viaduct'
          ? length > 120
            ? 7.8
            : 5.4
          : length < 60
            ? 1.55
            : length < 120
              ? 2.45
              : Math.min(8, 3.4 + length * 0.006)
      const ramp = 48 + rise * 29
      const stop = Math.min(n - 1, Math.ceil((b + ramp) / stride))
      for (let j = Math.max(0, Math.floor((a - ramp) / stride)); j <= stop; j++) {
        const t = clamp(1 - Math.max(a - j * stride, j * stride - b, 0) / ramp)
        profile[j] = Math.max(profile[j], base[j] + rise * t * t * (3 - 2 * t))
      }
    }
    const change = stride * 0.066
    for (let i = 1; i < n; i++) profile[i] = Math.min(profile[i], profile[i - 1] + change)
    for (let i = n - 2; i >= 0; i--) profile[i] = Math.min(profile[i], profile[i + 1] + change)
    // Round the crests where the approaches of close-set bridges overlap.
    const shape = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let d = -4; d <= 4; d++) sum += profile[clamp(i + d, 0, n - 1)] * (5 - Math.abs(d))
      shape[i] = sum / 25
      base[i] = Math.max(0, shape[i] - base[i])
    }
    this.deckLift = base
    this.profile = shape
  }
  lift(s) {
    const q = clamp(s / this.stride, 0, this.deckLift.length - 1.00001),
      i = Math.floor(q)
    return mix(this.deckLift[i], this.deckLift[i + 1], q - i)
  }
  terrain(s, col = 0) {
    if (col) return this.demHeight(s, col)
    const q = clamp(s / this.stride, 0, this.profile.length - 1.00001),
      i = Math.floor(q)
    return mix(this.profile[i], this.profile[i + 1], q - i)
  }
  demHeight(s, col) {
    const d = this.dem
    if (!d.length) return 88 + 6 * Math.sin(s * 0.001)
    const j = clamp(s / 250, 0, d.length / 3 - 1.001),
      n = Math.floor(j),
      i = n * 3 + col
    const a = d[Math.max(0, n - 1) * 3 + col],
      b = d[i],
      c = d[i + 3],
      e = d[Math.min(i + 6, d.length - 3 + col)],
      u = j - n
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - e + u * (3 * (b - c) + e - a)))
  }
  point(s, l = 0) {
    const q = clamp(s / this.stride, 0, this.x.length - 1.00001),
      i = Math.floor(q),
      t = q - i,
      a = mix(this.heading[i], this.heading[i + 1], t)
    const delta = s - q * this.stride,
      ca = Math.cos(a),
      sa = Math.sin(a)
    return {
      x: mix(this.x[i], this.x[i + 1], t) + delta * sa + l * ca,
      y: this.terrain(s),
      z: mix(this.z[i], this.z[i + 1], t) - delta * ca + l * sa,
      a,
      ca,
      sa,
    }
  }
  at(s) {
    const { urban, town } = this.near(s),
      highway = this.highway(s)
    const i = clamp(Math.round(s / this.stride), 1, this.heading.length - 2),
      curve = (this.heading[i + 1] - this.heading[i - 1]) / (2 * this.stride)
    let wide = highway || urban > 0.6
    if (!wide && urban > 0.2) {
      const k = seek(this.laneSamples, s + 220, true)
      wide = k >= 0 && this.laneSamples[k][0] >= s - 95
    }
    const lanes = wide ? 2 : 1,
      median = highway ? 1.85 : 0.14
    return {
      lanes,
      median,
      edge: median + 3.7 * lanes,
      limit: highway ? (urban > 0.5 ? 55 : 70) : urban > 0.47 ? 30 : urban > 0.18 ? 45 : 55,
      urban,
      town,
      highway,
      curve,
      grade: (this.terrain(s + 10) - this.terrain(s - 10)) * 0.05,
    }
  }
  region(s) {
    const g = this.gps(s),
      { lat, lon, state } = g,
      h = this.terrain(s),
      p = this.at(s)
    let coast =
      (s < 13000 && !['66', '66historic', '66modern', '80'].includes(this.id)) ||
      (s > this.length - 23500 && ['WA', 'CA', 'OR'].includes(state) && this.id !== '6' && this.id !== '50')
    const west = lon < -104,
      alpine =
        west &&
        (h > 2010 ||
          (['CO', 'MT', 'WY', 'ID', 'WA', 'OR'].includes(state) && h > (state === 'CO' ? 1810 : 1030)))
    const desert =
      !coast &&
      !alpine &&
      west &&
      (lat < 37.5 || ['UT', 'NV', 'AZ', 'NM'].includes(state) || (lon > -119 && lat < 44))
    const evergreen = alpine || (lon < -120 && lat > 40)
    const prairie = lon < -95 && !west,
      field = !desert && !alpine && !coast && lon < -83 && lon > -104
    const relief = Math.max(Math.abs(this.terrain(s, 1) - h), Math.abs(this.terrain(s, 2) - h))
    const region = coast
      ? 'Coast'
      : alpine
        ? 'Mountain pass'
        : desert
          ? 'High desert'
          : evergreen
            ? 'Pacific forest'
            : prairie
              ? 'Great Plains'
              : field
                ? 'Farm country'
                : h > 420
                  ? 'Foothills'
                  : 'Woodlands'
    const structure = this.structureAt(s),
      tunnel = structure?.[2] === 'tunnel'
    return {
      ...g,
      ...p,
      h,
      desert,
      evergreen,
      alpine,
      field,
      prairie,
      coast,
      relief,
      region: p.urban > 0.45 ? 'Town center' : region,
      structure,
      tunnel,
    }
  }
}
