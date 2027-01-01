import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { Road, MILE } from '../road.js'
import { routes } from '../data/index.js'
import { Sim, DEFAULTS } from '../sim.js'
import { beginTour, enterStreet, freeMove, along } from '../network.js'
import { configurePontiac, interstateStart, trialStart, mapStops } from '../pontiac-course.js'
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
const cells = new Set()
let faces = 0
for (const pack of doc.packs) {
  const file = await readFile(root + pack.file)
  assert.equal(pack.bytes, file.length)
  const raw = gunzipSync(file)
  let count = 0
  for (let i = 0; i < raw.length;) {
    const n = raw.readInt32LE(i + 4),
      id = raw.readInt16LE(i) * 1000 + raw.readInt16LE(i + 2)
    assert(n > 0 && i + 8 + n * 20 <= raw.length)
    assert(!cells.has(id) && pack.cells.includes(id))
    cells.add(id)
    for (let k = 0; k < n; k++) assert.notEqual(raw.readInt16LE(i + 8 + k * 20), 6)
    count += n
    i += 8 + n * 20
  }
  assert.equal(count, pack.faces)
  faces += count
}
assert.equal(cells.size, doc.tiles)
assert.equal(faces, doc.faces)
const { habitat } = await import('../pontiac-habitat.js')
const { terrain, grow, sampler } = await import('../pontiac-fields.js')
const env = habitat(city),
  thread = sampler(structuredClone(env.data))
const fieldTypes = new Set()
let pasture = 0,
  verge = 0
const patch = {}
for (let m = interstateStart; m < interstateStart + 10 * MILE; m += 5) {
  for (const offset of [-11.2, -7.4, -3.7, 0, 3.7, 7.4, 11.2]) {
    const a = city.location(m, offset)
    const h = env.ground(...a) + city.level
    assert(h < road.terrain(m) - 0.045, 'turf intersects highway at ' + m)
  }
  for (const side of [-1, 1]) {
    const a = city.location(m, side * 22)
    env.sample(...a, patch)
    if (patch.h + city.level < road.terrain(m) - 0.45) verge++
    assert.equal(patch.h, thread.ground(...a))
    env.sample(...city.location(m, side * 56), patch)
    if (patch.field > 0.8) {
      fieldTypes.add(patch.crop)
      pasture++
    }
  }
}
assert(verge > 3000 && pasture > 2500 && fieldTypes.size === 3)
for (const station of [148000, 152070, 152805, 156450, 159019, 163070]) {
  const [x, z] = city.location(station, 14)
  const tile = terrain(Math.floor(x / 192), Math.floor(z / 192), 64, env)
  assert(tile.position.every(Number.isFinite))
  const tuft = grow(Math.floor(x / 24), Math.floor(z / 24), 2, env)
  assert(
    tuft?.height.some((v) => v > 0.07),
    'no verge at ' + station,
  )
  assert(
    tuft.uv.some((v) => v < 0),
    'missing grass blades at ' + station,
  )
  assert(tuft.index.every((v) => v < tuft.position.length / 3))
}
console.log('Roadside checks', verge, pasture, fieldTypes.size)
const { roadPacks } = await import('../pontiac-packs.js')
const requests = []
globalThis.fetch = async (u) => {
  requests.push(u)
  return new Response(await readFile(u.split('?')[0]))
}
const hw = await roadPacks(true)
assert.equal(requests.length, 2)
assert(doc.packs[0].bytes < 750000)
assert.equal(hw.grid.size, doc.packs[0].cells.length)
for (const m of [152838, 156480, 159060]) {
  const [x, z] = city.location(m, 0)
  assert(hw.grid.has(Math.floor(x / 360) * 1000 + Math.floor(z / 360)))
}
hw.dispose()
assert.equal(hw.grid.size, 0)
const local = await roadPacks(false)
assert.equal(local.grid.size, doc.packs.filter((p) => p.tier < 2).flatMap((p) => p.cells).length)
local.dispose()
const highway = new Sim(road, { ...options, end: interstateStart + 10 * MILE }, 0, interstateStart)
highway.car.x = 7.4
assert(highway.toggleAuto())
for (let i = 0; i < 17000 && !highway.arrived; i++) {
  highway.step(0.1)
  assert(!highway.car.free)
}
console.log('I-55 through trip', highway.car.odo / MILE, highway.impacts, highway.arrived)
assert(highway.arrived && Math.abs(highway.car.odo / MILE - 10) < 0.01)
assert.equal(highway.impacts, 0)
console.log('OK', faces, cells.size)
