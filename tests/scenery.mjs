// Check parcel separation across section boundaries and load-order invariance.
import { routes } from '../data/index.js'
import { existsSync } from 'node:fs'
import { readFile as read } from 'node:fs/promises'
import { section } from '../districts.js'
import { Road } from '../road.js'
import assert from 'node:assert/strict'
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await read(u))
await import('../path-worker.js')
const counts = { lots: 0, barns: 0, minSpacing: Infinity, minClearance: Infinity, adjacentRepeats: 0 }
const assets = new Set(),
  zones = new Set()
for (const meta of routes) {
  let road
  self.postMessage = (data) => {
    if (data.error) throw Error(data.error)
    road = new Road(meta, data)
  }
  await self.onmessage({ data: meta.id })
  const extract = (i) => section(road, i).lots.map((a) => [a.key, a.side, a.m, a.x])
  const opening = extract(0)
  let prev = -Infinity,
    neigh = [],
    barns = 0,
    plots = 0
  for (let k = 0; k < Math.ceil(road.length / 150); k++) {
    let { lots, sides } = section(road, k)
    for (let z of sides) zones.add(z.kind)
    neigh = neigh.filter((x) => x.m > k * 150 - 450)
    for (let a of lots) {
      if (a.m >= road.length) continue
      plots++
      assets.add(a.key)
      assert.ok(!road.structureAt(a.m, a.radius))
      assert.ok(!road.underpassAt(a.m, a.radius))
      if (a.type === 'barn') {
        assert.equal(a.zone.kind, 'farm')
        assert.ok(a.m - prev >= 1200)
        barns++
        counts.minSpacing = Math.min(counts.minSpacing, a.m - prev)
        prev = a.m
      }
      for (let b of neigh) {
        const gap = Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) - a.radius - b.radius
        assert.ok(gap >= 0, 'parcel collision at ' + a.m + ' and ' + b.m + ' on ' + meta.id)
        counts.minClearance = Math.min(counts.minClearance, gap)
        if (a.key === b.key && Math.abs(b.m - a.m) < (a.side === b.side ? 70 : 40)) counts.adjacentRepeats++
      }
      neigh.push(a)
    }
  }
  assert.deepEqual(extract(0), opening)
  console.log(meta.id, plots, 'plots and', barns, 'barns')
  counts.lots += plots
  counts.barns += barns
}
for (let id of assets) assert.ok(existsSync('props/' + id + '.glb'), id)
assert.equal(counts.adjacentRepeats, 0)
assert.ok(assets.size >= 38 && zones.size >= 9)
console.log(counts, assets.size, 'building assets', zones)
