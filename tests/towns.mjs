import assert from 'node:assert/strict'
import { Road } from '../road.js'
import { Sim, DEFAULTS } from '../sim.js'
import { routes } from '../data/index.js'
import { readFile } from 'node:fs/promises'
import { surface } from '../towns.js'
import { eventsNear } from '../maintenance.js'
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await readFile(u))
await import('../path-worker.js')
let road,
  n = 0,
  free = 0
for (const meta of routes) {
  self.postMessage = (d) => {
    road = new Road(meta, d)
  }
  await self.onmessage({ data: meta.id })
  for (const h of road.hubs) {
    n++
    if (h.high) free++
    for (const line of h.lines)
      for (const [s, x] of line.points) {
        assert.equal(road.hub(s), h)
        assert(surface(h, s, x).dist < 0.01)
        assert(!road.structureAt(s))
      }
  }
  if (meta.id === '66') assert.equal(road.gps(2933000).state, 'AZ')
  if (meta.id === '80') {
    const work = eventsNear(road, 25500)[0]
    assert(work.active && work.closed && work.length > 500)
    assert.deepEqual(eventsNear(road, work.s + work.length)[0], work)
    assert(eventsNear(road, 85112)[0].type === 'radar')
  }
  if (meta.id === '20') {
    const sim = new Sim(road, { ...DEFAULTS }, 0, 1466)
    let crossed = false
    for (let i = 0; i < 550; i++) {
      sim.step(0.1)
      if (sim.local.some((t) => t.cross && Math.abs(t.x) < 2)) crossed = true
    }
    assert(crossed)
  }
  if (meta.id !== '66modern') continue
  const h = road.hub(2200)
  const sim = new Sim(road, { ...DEFAULTS, density: 0, events: false, assist: false }, 0, h.entry - 10)
  const c = sim.car
  const p = [
    ...h.lines[5].points,
    [h.m - 80, h.outer],
    [h.m + 80, h.outer],
    [h.m + 80, h.front],
    ...h.lines[6].points.slice(1),
    [h.end + 12, h.e - 1.85],
  ]
  for (let i = 0; i < 8000 && p.length; i++) {
    const [s, x] = p[0],
      d = Math.hypot(s - c.s, x - c.x)
    if (d < 6) {
      p.shift()
      continue
    }
    const a = Math.atan2(x - c.x, s - c.s) - c.yaw
    sim.step(0.04, {
      steer: Math.min(1, Math.max(-1, Math.atan2(Math.sin(a), Math.cos(a)) * 2.3)),
      gas: c.v < 5 ? 0.35 : 0,
    })
  }
  console.log('Manual loop', c.s, c.x, c.odo, p.length)
  assert(!p.length && c.odo > 610 && c.x < h.e)
  const traffic = new Sim(road, { ...DEFAULTS, density: 0.9 }, 0, h.entry - 105)
  let tookExit = false,
    merged = false,
    track
  for (let i = 0; i < 1700; i++) {
    traffic.step(0.1)
    track ??= traffic.local.find((t) => !t.loop)
    if (track?.x > 50) tookExit = true
    if (tookExit && traffic.traffic.includes(track)) {
      merged = true
      break
    }
  }
  console.log('Traffic took exit and returned', tookExit, merged)
  assert(merged)
}
console.log({ n, free })
