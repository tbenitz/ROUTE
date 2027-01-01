import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { Road, MILE } from '../road.js'
import { routes } from '../data/index.js'
import { Sim, DEFAULTS } from '../sim.js'
import { beginTour, enterStreet, freeMove, along } from '../network.js'
import { configurePontiac, trialStart, mapStops } from '../pontiac-course.js'
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await readFile(u))
await import('../path-worker.js')
let road
const meta = routes.find((r) => r.id === '66modern')
self.postMessage = (data) => (road = new Road(meta, data))
await self.onmessage({ data: meta.id })
const initial = road.city(156360).points
const city = configurePontiac(road)
assert.notEqual(initial, city.points)
assert.deepEqual([city.start[2], city.finish[2]], ['201', '197'])
mapStops(city, JSON.parse(await readFile('data/pontiac/manifest.json')).controls)
console.log('stop lines', city.stopAt.length)
const length = city.spline.at(-1).length
const end = city.finish[1] + 10 * MILE - (city.start[1] - trialStart) - length
console.log('mapped detour', length, 'finish', end)
for (const [n, s] of [...city.on, ...city.off]) {
  const [x, z] = city.location(s, 7.4)
  assert(Math.hypot(city.points[n][0] - x, city.points[n][1] - z) < 0.02)
}
let worst = -Infinity,
  heading = 0,
  prev
for (let d = 0; d < length; d += 0.5) {
  const p = along(city.spline, d)
  const near = city.nearest(p.x, p.z)
  if (!near) throw Error('Missing street at ' + d)
  assert(near.d < near.e.width - 0.35, 'guide exceeded pavement at ' + d)
  worst = Math.max(worst, near.d - near.e.width)
  if (prev)
    heading = Math.max(heading, Math.abs(Math.atan2(Math.sin(p.yaw - prev.yaw), Math.cos(p.yaw - prev.yaw))))
  prev = p
}
assert(worst < -0.35)
console.log('worst edge offset', worst, 'max half-meter angle', heading)
const options = { ...DEFAULTS, density: 0.38, end, events: false, assist: false }
const sim = new Sim(road, options, 0, trialStart)
assert(beginTour(sim))
let entered = false,
  exited = false
for (let i = 0; i < 20000 && !sim.arrived; i++) {
  sim.step(0.1)
  const c = sim.car
  if (!entered && c.free) {
    entered = true
    console.log('exited', i, c.s, c.odo)
  }
  if (entered && !exited && !c.free) {
    exited = true
    console.log('rejoined', i, c.s, c.odo)
    assert(Math.abs(c.s - city.finish[1]) < 4)
  }
  if (i % 2000 === 1999) console.log('progress', i, c.s, c.v, c.odo)
}
console.log('finish', sim.car.s, sim.car.odo / MILE, sim.impacts, sim.arrived)
assert(entered && exited && sim.arrived)
assert(Math.abs(sim.car.odo / MILE - 10) < 0.02)
for (const g of city.off) {
  const test = new Sim(road, options, 0, g[1] + 72)
  test.car.x = 10.1
  assert(enterStreet(test))
  assert(test.car.free)
}
const other = new Sim(road, options, 0, city.start[1])
assert(beginTour(other) && enterStreet(other))
other.car.free.travel = length - 10
freeMove(other, 0, 0, 0)
other.car.v = 6
other.step(0.1, { gas: 0.3 })
assert(!other.car.guide && other.car.free)
for (let i = 0; i < 30 && other.car.free; i++) other.step(0.1, { gas: 0.1 })
assert(!other.car.free && Math.abs(other.car.s - city.finish[1]) < 5)
const root = 'data/pontiac/'
const doc = JSON.parse(await readFile(root + 'manifest.json'))
const raw = gunzipSync(Buffer.concat(await Promise.all(doc.parts.map((p) => readFile(root + p)))))
let tiles = 0,
  faces = 0
for (let i = 0; i < raw.length;) {
  const n = raw.readInt32LE(i + 4)
  assert(n > 0 && i + 8 + n * 20 <= raw.length)
  i += 8 + n * 20
  faces += n
  tiles++
}
assert.equal(tiles, doc.tiles)
assert.equal(faces, doc.faces)
console.log('OK', faces, tiles)
