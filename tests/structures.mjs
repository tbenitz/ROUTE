// Coverage, separation, vertical continuity and street-control checks.
// Run from the project root with node tests/structures.mjs.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { routes } from '../data/index.js'
import { Road } from '../road.js'
globalThis.fetch = async (path) => new Response(await readFile(path))
globalThis.self = {}
await import('../path-worker.js')
const counts = { tunnel: 0, bridge: 0, viaduct: 0, overpass: 0, labels: 0 }
for (const route of routes) {
  let road
  self.postMessage = (data) => {
    if (data.error) throw Error(data.error)
    road = new Road(route, data)
  }
  await self.onmessage({ data: route.id })
  let last = 0,
    peak = 0
  for (const span of road.structures) {
    const [a, b, kind] = span
    assert(a > last && b > a && b < road.length, route.id + ' segment ' + a)
    assert.equal(road.structureAt((a + b) / 2), span)
    assert(!road.underpassAt((a + b) / 2, (b - a) / 2))
    assert(kind in counts)
    counts[kind]++
    last = b
  }
  for (let i = 0; i < road.overpasses.length; i++) {
    const s = road.overpasses[i]
    assert(road.underpassAt(s, 0))
    if (i) assert(s > road.overpasses[i - 1] + 70)
    counts.overpass++
    if (road.streetNames[s]) counts.labels++
  }
  for (const stop of road.stops) {
    assert(!road.structureAt(stop.s, 74))
    assert(!road.underpassAt(stop.s, 45))
    if (stop.type !== 'service') assert(!road.highway(stop.s))
  }
  for (let i = 1; i < road.profile.length; i++) {
    const grade = Math.abs(road.profile[i] - road.profile[i - 1]) / road.stride
    assert(grade < 0.067)
    peak = Math.max(peak, road.deckLift[i])
  }
  assert(peak >= 5)
  if (route.id === '66') {
    assert.match(road.structureAt(1465)[3], /Chicago River/)
    assert.equal(road.structureAt(2106)[2], 'viaduct')
    assert.equal(road.streetNames[2502], 'PEORIA ST')
  }
  if (route.id === '6') assert.match(road.structureAt(3540297)[3], /South Platte/)
}
console.log(counts)
