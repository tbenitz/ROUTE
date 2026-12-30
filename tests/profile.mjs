import { routes } from '../data/index.js'
import { readFile } from 'node:fs/promises'
import { Road } from '../road.js'
import assert from 'node:assert/strict'
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await readFile('./' + u))
await import('../path-worker.js')
for (const r of routes) {
  let road
  self.postMessage = (data) => {
    if (data.error) throw Error(data.error)
    road = new Road(r, data)
  }
  await self.onmessage({ data: r.id })
  const length = road.length,
    n = road.heading.length
  let maxCurve = 0,
    at = 0,
    grade = 0,
    minH = 1e6,
    maxH = -1e6,
    heights = []
  for (let i = 1; i < n - 1; i++) {
    const omega = Math.abs(road.heading[i + 1] - road.heading[i - 1]) / 10
    if (omega > maxCurve) {
      maxCurve = omega
      at = i * 5
    }
  }
  for (let s = 0; s < length; s += 250) {
    const p = road.at(s),
      g = road.point(s)
    assert(Number.isFinite(p.grade * g.y * g.x * g.z * p.edge * p.limit * p.curve))
    grade = Math.max(grade, Math.abs(p.grade))
    minH = Math.min(minH, g.y)
    maxH = Math.max(maxH, g.y)
  }
  const s0 = road.gps(0),
    s1 = road.gps(length)
  assert(s0.state === r.states[0][1] && s1.state === r.states.at(-1)[1])
  let hits = 0
  for (const st of road.structures) for (const stop of road.stops) if (stop.s > st[0] && stop.s < st[1]) hits++
  assert.equal(hits, 0)
  assert(grade < 0.07)
  console.log(r.id, (length / 1609.344).toFixed(3), {
    minH,
    maxH,
    maxGrade: Number(grade.toFixed(3)),
    minRadius: Number((1 / maxCurve).toFixed(1)),
    at,
    stops: road.stops.length,
    insideSpan: hits,
  })
}
