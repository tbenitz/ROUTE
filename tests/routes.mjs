// Headless regression driver. Usage: node tests/routes.mjs [route ID] [metres] [vehicle 0-8] [start metres] [density 0-1] [grip 0-1]
// No args exercises the first 8 km of every alignment. AUTO_STOP=1 requests service.
// TRACE=N writes the simulation state every N half-second intervals.
import fs from 'node:fs'
import { Sim, VEHICLES, DEFAULTS } from '../sim.js'
import { Road } from '../road.js'
import { routes } from '../data/index.js'
import assert from 'node:assert/strict'
let data
globalThis.self = { postMessage: (d) => (data = d) }
globalThis.fetch = async (path) => ({
  ok: fs.existsSync('./' + path),
  json: () => JSON.parse(fs.readFileSync('./' + path)),
  arrayBuffer: () => fs.readFileSync('./' + path).buffer,
})
await import('../path-worker.js')
for (const route of routes) {
  if (process.argv[2] && process.argv[2] !== route.id) continue
  await self.onmessage({ data: route.id })
  if (data.error) throw Error(data.error)
  const road = new Road(route, data)
  let start = +(process.argv[5] || 0)
  let sim = new Sim(
    road,
    {
      density: +(process.argv[6] || 0.55),
      grip: +(process.argv[7] || 1),
      end: start + (+process.argv[3] || 8000),
    },
    +process.argv[4] || 0,
    start,
  )
  let c = sim.car
  sim.toggleAuto()
  let max = 0,
    off = 0,
    last = 0,
    idle = 0,
    impacts = 0,
    lastFuel = 1,
    refuels = 0
  if (process.env.AUTO_STOP) sim.requestStop()
  console.time('drive')
  for (let k = 0; k < (sim.end - start) / 2 + 1000; k++) {
    sim.step(0.5, {})
    if (c.fuel > lastFuel + 0.1) refuels++
    lastFuel = c.fuel
    assert.ok(Number.isFinite(c.s) && Number.isFinite(c.x) && Number.isFinite(c.v))
    const r = road.at(c.s)
    const e = Math.abs(c.x - r.median - 1.85 - 3.7 * c.lane)
    max = Math.max(max, e)
    if (e > 1.8) off += 0.5
    if (c.s < last + 0.015) idle += 0.5
    else idle = 0
    last = c.s
    if (sim.impacts !== impacts) {
      impacts = sim.impacts
      console.log(
        'Collision',
        sim.time,
        c.s,
        c.v,
        c.x,
        sim.status,
        sim.traffic.filter((t) => Math.abs(t.s - c.s) < 15).map((t) => [t.s, t.x, t.v]),
      )
    }
    if (process.env.TRACE && k % +process.env.TRACE === 0)
      console.log(
        Math.round(sim.time),
        Math.round(c.s),
        c.v.toFixed(1),
        c.x.toFixed(2),
        sim.status,
        r.lanes,
        r.curve,
        sim._desired,
      )
    if (idle > 42) {
      console.log(
        'STUCK',
        c.s,
        c.x,
        sim.status,
        sim._desired,
        sim.traffic
          .filter((t) => Math.abs(t.s - c.s) < 70)
          .map((t) => [t.s, t.x, t.v, t.to, t.parking, t.signal, t.merging]),
      )
      break
    }
    if (!c.auto && c.park && process.env.AUTO_STOP) {
      console.log('parked', c.s, c.x, road.at(c.s), sim.canService())
      break
    }
    if (sim.arrived) break
  }
  console.timeEnd('drive')
  console.log(
    route.id,
    Math.round(c.s),
    sim.arrived,
    sim.impacts,
    Math.round(sim.time),
    max.toFixed(2),
    off,
    Math.round(c.fuel * 100) + '%',
    'refills',
    refuels,
  )
  if (process.env.AUTO_STOP) assert.ok(sim.canService() && c.park, 'service stop failed')
  else assert.ok(sim.arrived && c.park && Math.abs(c.s - sim.end) < 1, 'did not finish')
  if (process.env.NO_CONTACTS) assert.equal(sim.impacts, 0)
}
