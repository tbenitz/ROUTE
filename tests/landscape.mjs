// Exercise both main-thread and structured-cloned terrain inputs at town
// boundaries. A regular I-55 trip may visit another town after Pontiac.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { routes } from '../data/index.js'
import { Road } from '../road.js'
import { configurePontiac } from '../pontiac-course.js'
import { habitat } from '../pontiac-habitat.js'
import { sampler, terrain, grow } from '../pontiac-fields.js'
import { beginTour } from '../network.js'
import { Sim, DEFAULTS } from '../sim.js'
globalThis.self = {}
globalThis.fetch = async (url) => new Response(await readFile(url))
await import('../path-worker.js')
let road,
  towns = 0,
  crowns = 0,
  leaves = 0
self.postMessage = (data) => (road = new Road(meta, data))
let meta
for (meta of routes) {
  await self.onmessage({ data: meta.id })
  if (meta.id === '66modern') configurePontiac(road)
  for (const city of road.cities) {
    city.prepare()
    if (city.road.region(city.m).desert) continue
    const env = habitat(city)
    const worker = sampler(structuredClone(env.data))
    const start = env.data.start + 1600,
      end = env.data.end - 1600
    for (const s of [start - 650, start + 1, city.m, end - 1, end + 650]) {
      const [x, z] = city.location(s, 0)
      const out = {}
      const h = worker.sample(x, z, out)
      assert(Number.isFinite(h) && Math.abs(h - env.ground(x, z)) < 1e-6)
      assert(out.field === 0 && out.rim < 0)
      const tile = terrain(Math.floor(x / 192), Math.floor(z / 192), 16, worker)
      assert(tile.position.every(Number.isFinite))
      assert.equal(tile.canopy.length * 3, tile.position.length)
      assert(tile.canopy.every((v) => v >= 0 && v < 1.9))
      crowns += tile.canopy.filter((v) => v > 0.3).length
    }
    if (city.pilot) {
      for (let s = 148000; s < 164090; s += 325) {
        const [x, z] = city.location(s, 41)
        const mesh = grow(Math.floor(x / 24), Math.floor(z / 24), 2, worker)
        if (!mesh) continue
        assert(mesh.position.every(Number.isFinite))
        assert.equal(mesh.height.length * 3, mesh.position.length)
        assert(mesh.index.every((v) => v < mesh.height.length))
        for (let n = 0; n < mesh.height.length; n++) if (mesh.uv[2 * n] < 0 && mesh.height[n] > 1) leaves++
      }
    } else if (road.pilot) {
      const sim = new Sim(road, { ...DEFAULTS, density: 0, events: false }, 0, city.start[1] - 20)
      assert(beginTour(sim))
      for (let i = 0; i < 175; i++) sim.step(0.1)
      assert(sim.car.free && sim.car.free.travel > 0)
    }
    towns++
  }
}
assert(towns > 12 && crowns > 200 && leaves > 500)
console.log({ towns, canopyVertices: crowns, cornLeafVertices: leaves })
