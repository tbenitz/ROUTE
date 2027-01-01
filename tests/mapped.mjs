import { routes } from '../data/index.js'
import { readFile } from 'node:fs/promises'
import { Road } from '../road.js'
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await readFile(u))
await import('../path-worker.js')
import assert from 'node:assert/strict'
import { configurePontiac } from '../pontiac-course.js'
import { Sim, DEFAULTS } from '../sim.js'
import { beginTour, enterStreet } from '../network.js'
let count = 0,
  road
for (const meta of routes) {
  self.postMessage = (d) => {
    road = new Road(meta, d)
  }
  await self.onmessage({ data: meta.id })

  if (meta.id === '66modern') configurePontiac(road)
  assert(road.cities.length)
  for (const city of road.cities) {
    city.prepare()
    const { start, finish, spline } = city
    assert(finish[1] > start[1] + 400)
    if (city.high) assert(start[2] !== finish[2])
    assert(Number.isFinite(city.center.cost[start[0]]) && Number.isFinite(city.home.cost[city.via]))
    const sim = new Sim(road, { ...DEFAULTS, density: 0.48, events: false }, 0, start[1] - 20)
    const manual = new Sim(road, { ...DEFAULTS, density: 0, events: false }, 0, start[1])
    const c = manual.car
    c.park = false
    c.auto = false
    c.v = 4
    const [x, z] = city.points[city.path[1]],
      p = road.point(start[1])
    c.x =
      (city.high ? 1 : Math.sign((x - p.x + city.x) * p.ca + (z - p.z + city.z) * p.sa)) *
      (road.at(start[1]).edge + 0.32)
    assert(enterStreet(manual), city.name + ' manual entry')
    assert(city.directions(c.free).line.length > 1)
    assert(beginTour(sim))
    for (let i = 0; i < 140 && !sim.car.free; i++) sim.step(0.1)
    assert(sim.car.free, city.name + ' entry')
    for (let i = 0; i < 40000 && sim.car.free && sim.car.free.travel < spline.at(-1).length - 12; i++)
      sim.step(0.1)
    for (let i = 0; i < 120 && sim.car.free; i++) sim.step(0.1)
    assert(!sim.car.free && Math.abs(sim.car.s - finish[1]) < 5, city.name + ' merge')
    console.log(meta.id, city.name, start[1], finish[1], Math.round(spline.at(-1).length))
    count++
  }
}
console.log('Connected drives', count)
