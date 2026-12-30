import { routes, decode } from '../data/index.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
let total = 0,
  places = 0,
  junctions = 0,
  lanes = 0,
  all = 0
for (const r of routes) {
  const d = JSON.parse(readFileSync('./data/' + r.id + '.json', 'utf8'))
  const pts = decode(d.line),
    rad = Math.PI / 180
  let m = 0,
    longest = 0,
    maxTurn = 0,
    prev
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1],
      [c, e] = pts[i]
    const dy = (c - a) * rad,
      dx = (e - b) * rad
    const dist =
      12742000 *
      Math.asin(Math.sqrt(Math.sin(dy / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dx / 2) ** 2))
    const h = Math.atan2(dx * Math.cos(((a + c) * rad) / 2), dy)
    if (i > 1) maxTurn = Math.max(maxTurn, Math.abs(Math.atan2(Math.sin(h - prev), Math.cos(h - prev))) / rad)
    prev = h
    assert(dist > 0 && dist < 20000)
    longest = Math.max(longest, dist)
    m += dist
  }
  assert(Math.abs(m / 1609.344 - r.miles) < 0.0051)
  assert.deepEqual(d.states, r.states)
  assert.deepEqual(d.towns, r.towns)
  assert.equal(r.towns[0][0], 0)
  assert.equal(r.towns.at(-1)[0], Math.round(m))
  for (const l of [d.junctions, d.freeway, d.towns, d.states]) {
    for (let i = 1; i < l.length; i++) assert(l[i][0] > l[i - 1][0] && l[i][0] <= Math.round(m))
  }
  console.log(r.id, pts.length, r.miles, 'max heading Δ', maxTurn.toFixed(1), pts[0], pts.at(-1))
  total += pts.length
  places += r.towns.length
  junctions += d.junctions.length
  lanes += d.junctions.filter((p) => p[3]).length
  all += m / 1609.344
}
console.log({ total, places, junctions, lanes, all })
