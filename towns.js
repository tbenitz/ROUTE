import { housing } from './sites.js'
import { landUse } from './landuse.js'
const sat = (x) => Math.min(1, Math.max(0, x))
const noise = (x) => Math.abs(Math.sin(x * 12.17) * 14671) % 1
// Use the main road's longitudinal and lateral coordinates. Reject bends
// that could fold a parallel street over itself on the inside of a corner.
export function layout(road) {
  const hubs = []
  function trySite(m, exit, stop) {
    const r = road.at(m),
      high = r.highway,
      span = high ? 244 : 96
    const [, name, state, pop] = r.town
    if (
      m < span + 15 ||
      m + span + 50 > road.length ||
      hubs.some((h) => Math.abs(h.m - m) < h.span + span + 215)
    )
      return false
    if (
      road.structureAt(m, span + 44) ||
      road.underpassAt(m, span + 35) ||
      road.stops.some((st) => st.type === 'service' && Math.abs(st.s - m) < span + 48)
    )
      return false
    if (road.city?.(m, span + 120)) return false
    const land = landUse(road, m, 1)
    if (
      land.water > 0.23 ||
      land.built < 0.29 ||
      (land.built < 0.7 && housing(road, m, 1) + housing(road, m + 150, 1) < 3)
    )
      return false
    for (let d = -span; d <= span; d += 10) {
      const v = road.at(m + d)
      if (
        v.highway !== high ||
        Math.abs(v.curve) > (Math.abs(d) < 108 ? 0.0026 : 0.005) ||
        Math.abs(v.grade) > 0.048 ||
        road.lift(m + d) > 1.65
      )
        return false
    }
    const e = r.edge,
      outer = pop > 9000 ? 143 : 116,
      front = high ? 56 : 44,
      entry = m - span
    const lines = [],
      line = (points, width = 5, one = false) =>
        lines.push({ points: points.map(([s, x]) => [m + s, x]), width, one })
    for (const x of [front, outer])
      line([
        [-85, x],
        [85, x],
      ])
    for (const d of [-80, 0, 80])
      line([
        [d, high ? front - 5 : e - 1],
        [d, outer + 5],
      ])
    if (high) {
      const v = noise(m) > 0.5 ? 0 : 8
      const branch = [
        [-244, e - 1.85],
        [-203, e + 0.9],
        [-166, e + 5],
        [-136, 22 + v],
        [-103, front - 7],
        [-98, front - 3],
        [-91, front],
        [-79, front],
      ]
      line(branch, 3.55, true)
      line(branch.map(([d, x]) => [-d, x]).reverse(), 3.55, true)
    }
    const services = pop > 4000 && noise(m + 41) < (pop > 65000 ? 0.94 : 0.56)
    const h = {
      m,
      high,
      span,
      entry,
      exit,
      end: m + span,
      front,
      outer,
      e,
      lines,
      stop,
      name,
      pop,
      state,
      services,
    }
    hubs.push(h)
    return true
  }
  for (const st of road.stops) if (st.type !== 'service') trySite(st.s, null, st)
  for (const [s, num, kind] of road.junctions)
    if (['exit', 'fork'].includes(kind) && road.highway(s) && road.near(s).urban > 0.06)
      trySite(s + 244, num, null)
  for (const [s, name, st, pop] of road.towns) {
    const range = Math.min(8500, 1400 + Math.sqrt(pop) * 5)
    if (hubs.some((h) => Math.abs(h.m - s) < Math.min(range, 1800))) continue
    for (let j = 0; j < range / 110; j++) {
      const m = s + (j % 2 === 0 ? 1 : -1) * Math.ceil(j / 2) * 220
      if (m < 150 || m > road.length - 200) continue
      if (trySite(m, null, null)) break
    }
  }
  return hubs.sort((a, b) => a.m - b.m)
}
export function nearby(hubs, s, pad = 0) {
  let a = 0,
    b = hubs.length
  while (a < b) {
    const i = (a + b) >> 1
    if (hubs[i].end < s - pad) a = i + 1
    else b = i
  }
  if (hubs[a]?.entry <= s + pad) return hubs[a]
}
export function surface(h, s, x) {
  let best = Infinity,
    point
  for (const { points, width } of h.lines)
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [c, d] = points[i],
        ds = c - a,
        dx = d - b
      const u = sat(((s - a) * ds + (x - b) * dx) / (ds * ds + dx * dx))
      const S = a + ds * u,
        X = b + dx * u,
        D = Math.hypot(s - S, x - X)
      if (D - width < best) {
        best = D - width
        point = { s: S, x: X, dist: D, width }
      }
    }
  return point
}
// Rounded street paths for NPCs. Arc length, not frame count, drives the wheels.
function path(points) {
  const out = [],
    put = (s, x) => {
      const prev = out.at(-1)
      out.push({ s, x, d: prev ? prev.d + Math.hypot(s - prev.s, x - prev.x) : 0 })
    }
  put(...points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const [s, x] = points[i],
      near = ([a, b]) => {
        const k = Math.min(0.46, 10 / Math.hypot(a - s, b - x))
        return [s + k * (a - s), x + k * (b - x)]
      }
    const [a, b] = near(points[i - 1]),
      [c, d] = near(points[i + 1])
    for (let j = 0; j <= 8; j++) {
      const t = j / 8,
        q = 1 - t
      put(q * q * a + 2 * q * t * s + t * t * c, q * q * b + 2 * q * t * x + t * t * d)
    }
  }
  put(...points.at(-1))
  return out
}
function sample(line, d) {
  d = Math.max(0, Math.min(d, line.at(-1).d))
  let i = 1
  while (i < line.length - 1 && line[i].d < d) i++
  const a = line[i - 1],
    b = line[i],
    t = (d - a.d) / (b.d - a.d || 1)
  return { s: a.s + (b.s - a.s) * t, x: a.x + (b.x - a.x) * t, yaw: Math.atan2(b.x - a.x, b.s - a.s) }
}
function drive(t, v, dt) {
  t.brake = t.v > v + 0.4
  t.v += Math.max(-5 * dt, Math.min(2.1 * dt, v - t.v))
  t.travel += t.v * dt
  t.spin += (t.v * dt) / 0.34
  Object.assign(t, sample(t.route, t.travel))
}
function blocked(sim, t, D) {
  const p = sample(t.route, t.travel + D)
  return [sim.car, ...sim.local, ...sim.traffic].some(
    (o) => o !== t && Math.hypot(p.s - o.s, p.x - o.x) < 4.3,
  )
}
export function townTraffic(sim, dt) {
  const h = sim.road.hub?.(sim.car.s, 320),
    density = sim.settings.density
  if (sim.district !== h || !density) {
    sim.local = []
    sim.district = h
    sim.turnAfter = 0
    if (!h || !density) return
    const { m, front: f, outer: o } = h
    const circuit = path([
      [m - 42, f + 2],
      [m + 78, f + 2],
      [m + 78, o - 2],
      [m - 78, o - 2],
      [m - 78, f + 2],
      [m - 42, f + 2],
    ])
    const n = Math.max(1, Math.ceil(density * 4))
    for (let i = 0; i < n; i++)
      sim.local.push({
        model: [0, 3, 1, 4][i % 4],
        route: circuit,
        travel: (circuit.at(-1).d * i) / n,
        spin: 0,
        v: 6,
        dir: 1,
        loop: true,
        ...sample(circuit, (circuit.at(-1).d * i) / n),
      })
  }
  if (!h) return
  const { m, front: f, outer: o, e } = h
  if (h.high && sim.time > sim.turnAfter) {
    const t = sim.traffic.find(
      (t) =>
        t.dir > 0 &&
        !t.broken &&
        !t.parking &&
        !t.merging &&
        t.s >= h.entry - 1 &&
        t.s < h.entry + 4 &&
        Math.abs(t.x - e + 1.85) < 1.1,
    )
    if (t) {
      sim.traffic.splice(sim.traffic.indexOf(t), 1)
      t.route = path([
        [t.s, t.x],
        ...h.lines[5].points.slice(1),
        [m - 60, f + 2],
        [m + 60, f + 2],
        ...h.lines[6].points,
      ])
      t.travel = 0
      t.signal = 1
      sim.local.push(t)
      sim.turnAfter = sim.time + 17
    }
  }
  if (h.stop && sim.light(h.stop) === 'red' && sim.time > sim.turnAfter) {
    const elapsed = sim.lightPhase(h.stop) - 28
    if (elapsed > 1.5 && elapsed < 9) {
      const dir = elapsed < 4 ? 1 : -1
      const route = path(
        dir > 0
          ? [
              [m - 1.9, -49],
              [m - 1.9, o - 2],
              [m + 78, o - 2],
              [m + 78, f + 2],
              [m - 20, f + 2],
            ]
          : [
              [m + 1.9, f],
              [m + 1.9, -49],
            ],
      )
      sim.local.push({
        model: dir > 0 ? 1 : 3,
        route,
        travel: 0,
        spin: 0,
        v: 10,
        dir: 1,
        cross: true,
        ...sample(route, 0),
      })
      sim.turnAfter = sim.time + 3.4
    }
  }
  for (const t of [...sim.local]) {
    const L = t.route.at(-1).d
    let speed = t.loop
      ? 7
      : t.cross
        ? 10
        : t.travel < 135
          ? Math.max(10, 26 - t.travel * 0.12)
          : L - t.travel < 167
            ? Math.min(27, 9 + (167 - L + t.travel) * 0.145)
            : 9
    if (!t.cross && !t.loop) {
      t.signal = t.travel < 88 ? 1 : L - t.travel < 108 ? -1 : 0
      if (
        L - t.travel < 96 &&
        t.x > e + 1.6 &&
        [sim.car, ...sim.traffic].some((b) => b.x > e - 3.6 && b.x < e + 1.7 && Math.abs(b.s - t.s) < 22)
      )
        speed = 0
    }
    if (blocked(sim, t, Math.max(5, t.v * 0.85)) || blocked(sim, t, 5)) speed = 0
    drive(t, speed, dt)
    if (t.travel < L) continue
    if (t.loop) {
      t.travel %= L
      continue
    }
    sim.local.splice(sim.local.indexOf(t), 1)
    if (!t.cross) {
      t.to = t.x
      t.yaw = t.signal = t.acc = 0
      delete t.route
      sim.traffic.push(t)
    }
  }
}
