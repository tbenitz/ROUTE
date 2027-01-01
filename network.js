import { maps } from './data/streets/index.js'
export const atlas = (id) => maps.filter((d) => d.route === (id === '66historic' ? '66' : id))
const clamp = (x) => Math.min(1, Math.max(0, x))
const cell = (x, z) => Math.floor(x / 200) * 1000 + Math.floor(z / 200)
function project(e, x, z) {
  const t = clamp(((x - e.x) * e.dx + (z - e.z) * e.dz) / e.len ** 2)
  const X = e.x + e.dx * t,
    Z = e.z + e.dz * t
  return { X, Z, t, e, d: Math.hypot(x - X, z - Z), h: e.h + e.dh * t }
}
function paths(city, goal) {
  const cost = new Float64Array(city.points.length).fill(Infinity),
    next = new Int32Array(cost.length).fill(-1)
  const queue = [goal]
  cost[goal] = 0
  // Reverse traversal retains the permitted direction on one-way streets.
  for (let slot = 0; slot < queue.length; slot++) {
    const n = queue[slot]
    for (const [j, len] of city.incoming[n]) {
      if (cost[j] <= cost[n] + len) continue
      next[j] = n
      cost[j] = cost[n] + len
      queue.push(j)
    }
  }
  return { cost, next }
}
export class Network {
  constructor(road, d) {
    Object.assign(this, d)
    this.road = road
    const p = road.point(d.m)
    this.x = p.x
    this.z = p.z
    const a = road.point(d.lo),
      b = road.point(d.hi)
    const dx = b.x - a.x,
      dz = b.z - a.z,
      k = (b.y - a.y) / (dx * dx + dz * dz)
    this.slopeX = k * dx
    this.slopeZ = k * dz
    this.level = a.y + (p.x - a.x) * this.slopeX + (p.z - a.z) * this.slopeZ
    this.start = this.off.find((g) => g[0] === this.path[0])
    this.finish = this.on.find((g) => g[0] === this.path.at(-1))
  }
  ground(x, z) {
    return this.level + x * this.slopeX + z * this.slopeZ
  }
  prepare() {
    if (this.cells) return
    this.cells = new Map()
    this.edges = []
    this.incoming = this.points.map(() => [])
    this.neighbors = this.points.map(() => [])
    this.labels = new Map()
    const insert = (x, z, e) => {
      const id = cell(x, z)
      if (!this.cells.has(id)) this.cells.set(id, new Set())
      this.cells.get(id).add(e)
    }
    for (const [name, kind, one, ids] of this.ways) {
      for (let i = 1; i < ids.length; i++) {
        const a = ids[i - 1],
          b = ids[i],
          [x, z, h] = this.points[a],
          [X, Z, H] = this.points[b]
        const dx = X - x,
          dz = Z - z,
          len = Math.hypot(dx, dz) || 0.01
        const e = {
          a,
          b,
          x,
          z,
          h,
          dx,
          dz,
          dh: H - h,
          len,
          name,
          kind,
          one,
          width: kind === 2 ? 3.95 : one ? 3.85 : kind ? 5.6 : 4.45,
          id: this.edges.length,
        }
        this.edges.push(e)
        this.incoming[b].push([a, len])
        if (!one) this.incoming[a].push([b, len])
        this.neighbors[a].push(e)
        this.neighbors[b].push(e)
        for (let t = 0, n = Math.ceil(len / 75); t <= n; t++) insert(x + (t / n) * dx, z + (t / n) * dz, e)
        for (const node of [a, b]) {
          if (!this.labels.has(node)) this.labels.set(node, new Set())
          this.labels.get(node).add(name)
        }
      }
    }
    this.home = paths(this, this.finish[0])
    this.center = paths(this, this.via)
    this.exits = new Map(this.on.map((g) => [g[0], g]))
    this.entrances = new Map(this.off.map((g) => [g[0], g]))
    this.spline = makeTour(this)
  }
  nearest(x, z, prev) {
    const nearby = new Set()
    if (prev) {
      nearby.add(prev)
      for (const n of [prev.a, prev.b]) for (const e of this.neighbors[n]) nearby.add(e)
    } else
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const e of this.cells.get(cell(x, z) + 1000 * i + j) || []) nearby.add(e)
    let best,
      score = Infinity
    for (const e of nearby) {
      const p = project(e, x, z)
      const w = p.d + (prev && e !== prev ? 0.09 : 0)
      if (w < score) {
        score = w
        best = p
      }
    }
    return best
  }
  location(s, x) {
    const p = this.road.point(s, x)
    return [p.x - this.x, p.z - this.z]
  }
  grade(f, yaw) {
    const e = this.edges[f.edge],
      dx = Math.sin(yaw),
      dz = -Math.cos(yaw)
    return this.slopeX * dx + this.slopeZ * dz + (e.dh * (dx * e.dx + dz * e.dz)) / (e.len * e.len)
  }
  directions(f) {
    const e = this.edges[f.edge],
      goal = f.visited ? this.home : this.center
    let n =
      e.one ||
      goal.cost[e.b] + Math.hypot(f.x - e.x - e.dx, f.z - e.z - e.dz) <
        goal.cost[e.a] + Math.hypot(f.x - e.x, f.z - e.z)
        ? e.b
        : e.a
    const line = [[f.x, f.z]],
      nodes = []
    for (let pass = f.visited ? 1 : 0; pass < 2; pass++) {
      const table = pass ? this.home : this.center
      if (!Number.isFinite(table.cost[n])) continue
      while (n >= 0 && nodes.length < 3000) {
        nodes.push(n)
        line.push(this.points[n])
        if (table.next[n] === -1) break
        n = table.next[n]
      }
    }
    return { line, nodes }
  }
  pivot(f) {
    return {
      x: this.x + f.x,
      y: this.ground(f.x, f.z) + f.h + (this.pilot ? 0 : 0.022),
      z: this.z + f.z,
      a: 0,
    }
  }
}
export function install(road) {
  road.cities = atlas(road.id).map((d) => new Network(road, d))
  for (const city of road.cities) {
    const { lo, hi } = city
    for (let i = lo / road.stride; i <= hi / road.stride; i++) {
      road.profile[i] = city.ground(road.x[i] - city.x, road.z[i] - city.z)
      road.deckLift[i] = 0
    }
  }
}
function makeTour(city) {
  // The review drive rounds bends inside the intersection. Manual steering
  // always uses the full graph, including streets outside this itinerary.
  const pts = city.path.map((i) => city.points[i])
  const samples = []
  let length = 0
  function put(x, z, h) {
    const last = samples.at(-1)
    if (last) length += Math.hypot(x - last.x, z - last.z)
    samples.push({ x, z, h, length })
  }
  put(...pts[0])
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]
    const near = (q) => {
      const k = Math.min(0.45, 8 / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1))
      return q.map((v, j) => p[j] + k * (v - p[j]))
    }
    const a = near(pts[i - 1]),
      b = near(pts[i + 1])
    for (let j = 0; j <= 6; j++) {
      const t = j / 6,
        u = 1 - t
      put(...p.map((v, k) => u * u * a[k] + 2 * u * t * v + t * t * b[k]))
    }
  }
  put(...pts.at(-1))
  return samples
}
export function along(line, d) {
  let a = 0,
    b = line.length - 1
  while (b - a > 1) {
    let k = (a + b) >> 1
    if (line[k].length < d) a = k
    else b = k
  }
  let p = line[a],
    q = line[b],
    t = clamp((d - p.length) / (q.length - p.length || 1))
  return {
    x: p.x + t * (q.x - p.x),
    z: p.z + t * (q.z - p.z),
    h: p.h + t * (q.h - p.h),
    yaw: Math.atan2(q.x - p.x, p.z - q.z),
  }
}
function join(sim, city, g) {
  const c = sim.car
  const dir = c.guide
  c.s = g[1]
  c.x = sim.road.at(c.s).edge - 1.85
  let yaw = 0
  if (city.pilot && !dir) {
    const a = sim.road.point(c.s),
      dx = c.free.x + city.x - a.x,
      dz = c.free.z + city.z - a.z
    c.s += dx * a.sa - dz * a.ca
    c.x = dx * a.ca + dz * a.sa
    yaw = Math.atan2(Math.sin(c.yaw - a.a), Math.cos(c.yaw - a.a))
  }
  c.free = null
  c.yaw = yaw
  c.steer = 0
  c.signal = 0
  c.guide = false
  sim._clearSpace()
  sim._nextPlan = 0
  if (dir) {
    c.auto = true
    c.lane = sim.road.at(c.s).lanes - 1
  }
}
function leave(sim, city, g, guide, origin) {
  const c = sim.car
  const [n, s] = g
  const [x, z] = city.points[n]
  const start = city.neighbors[n].find((e) => e.a === n) || city.neighbors[n][0]
  const yaw = c.yaw + sim.road.point(c.s).a
  const p = guide ? { X: x, Z: z, h: 0, e: start } : origin
  c.free = {
    m: city.m,
    x: p.X,
    z: p.Z,
    h: p.h,
    edge: p.e.id,
    visited: n !== city.start[0],
    entry: s,
    travel: 0,
  }
  c.x = 300
  c.yaw = yaw
  c.auto = c.cruise = false
  c.signal = 0
  c.park = false
}
export function beginTour(sim) {
  const c = sim.car,
    city = sim.road.city?.(c.s)
  if (!city || c.free || c.s > city.start[1] + 5) return false
  if (c.auto) sim.toggleAuto()
  c.guide = true
  c.park = c.cruise = false
  c.gear = Math.max(1, c.gear)
  c.x = sim.road.at(c.s).edge - 1.85
  c.yaw = 0
  sim._clearSpace()
  return true
}
export function enterStreet(sim) {
  const c = sim.car,
    city = sim.road.city?.(c.s)
  if (!city || c.auto || c.free) return false
  const edge = sim.road.at(c.s).edge
  if (c.guide && c.s >= city.start[1]) {
    city.prepare()
    leave(sim, city, city.start, true)
    return true
  }
  if ((city.high ? c.x : Math.abs(c.x)) < edge + 0.25) return false
  city.prepare()
  for (const g of city.off) {
    if (city.high ? c.s < g[1] - 2 || c.s > g[1] + (city.pilot ? 163 : 135) : Math.abs(c.s - g[1]) > 6)
      continue
    const [x, z] = city.location(c.s, c.x),
      p = city.nearest(x, z)
    if (!p || p.d > p.e.width + 1.5 || p.h > 0.75) continue
    if (city.high && p.e.kind !== 2) continue
    leave(sim, city, g, false, { ...p, X: x, Z: z })
    return true
  }
  return false
}
export function freeMove(sim, speed, k, dt) {
  const c = sim.car,
    f = c.free,
    city = sim.road.city(f.m)
  city.prepare()
  const step = speed * dt
  let p
  if (c.guide) {
    f.travel = Math.max(0, f.travel + step)
    const pos = along(city.spline, f.travel)
    const look = along(city.spline, f.travel + 2.6)
    c.yaw =
      Math.hypot(look.x - pos.x, look.z - pos.z) > 0.1 ? Math.atan2(look.x - pos.x, pos.z - look.z) : pos.yaw
    f.x = pos.x
    f.z = pos.z
    f.h = pos.h
    p = city.nearest(f.x, f.z, city.edges[f.edge])
    if (p.d > 3) p = city.nearest(f.x, f.z)
    if (f.travel >= city.spline.at(-1).length) {
      join(sim, city, city.finish)
      return
    }
  } else {
    const mid = c.yaw + step * k * 0.5
    c.yaw = Math.atan2(Math.sin(c.yaw + step * k), Math.cos(c.yaw + step * k))
    const x = f.x + Math.sin(mid) * step,
      z = f.z - Math.cos(mid) * step
    p = city.nearest(x, z, city.edges[f.edge])
    const ratio = Math.min(1, (p.e.width - 0.58) / (p.d || 1))
    f.x = p.X + (x - p.X) * ratio
    f.z = p.Z + (z - p.Z) * ratio
    f.h = p.h
    if (ratio < 1) c.v *= 0.96
    for (const n of [p.e.a, p.e.b]) {
      const g = city.exits.get(n)
      if (!g) continue
      const [X, Z] = city.points[n]
      if (Math.hypot(f.x - X, f.z - Z) < 3.6 && (g[1] !== f.entry || f.away) && speed > 0) {
        join(sim, city, g)
        return
      }
    }
  }
  f.edge = p.e.id
  const [vx, vz] = city.points[city.via]
  if (Math.hypot(f.x - vx, f.z - vz) < 38) f.visited = true
  const [X, Z] = city.location(f.entry, 8)
  if (Math.hypot(f.x - X, f.z - Z) > 20) f.away = true
  // Chainage is just a streaming hint off the route. World pose stays in
  // true local east/south coordinates even across hairpins and overpasses.
  if (!f.last || Math.hypot(f.x - f.last[0], f.z - f.last[1]) > 35) {
    let best = Infinity
    for (let s = city.lo + 50; s < city.hi - 50; s += 35) {
      const i = s / 5,
        d = (sim.road.x[i] - city.x - f.x) ** 2 + (sim.road.z[i] - city.z - f.z) ** 2
      if (d < best) {
        best = d
        c.s = s
      }
    }
    f.last = [f.x, f.z]
  }
}
