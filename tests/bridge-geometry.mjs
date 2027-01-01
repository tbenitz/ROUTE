// Run from the project root on Node 22.15+ with node tests/bridge-geometry.mjs.
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import * as T from '../vendor/three.js'
import { routes } from '../data/index.js'
import { Road } from '../road.js'
import { configurePontiac } from '../pontiac-course.js'
import { roadPacks } from '../pontiac-packs.js'

// Use the same Three.js as the in-browser import map.
registerHooks({
  resolve(name, ctx, next) {
    return name === 'three'
      ? { url: new URL('../vendor/three.js', import.meta.url).href, shortCircuit: true }
      : next(name, ctx)
  },
})
const { addBridges } = await import('../pontiac-bridges.js')
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await readFile(u.split('?')[0]))
await import('../path-worker.js')
const meta = routes.find((r) => r.id === '66modern')
let road
self.postMessage = (data) => (road = new Road(meta, data))
await self.onmessage({ data: meta.id })
const city = configurePontiac(road)
const packs = await roadPacks(true)
const group = new T.Group()
const release = addBridges(group, city, {}, packs.grid)
const solid = group.children.filter((m) => !m.material.transparent)

// Index the actual triangle edges so we can check slab sides all the way
// to the curved ramp ends, independently of vertex duplication for shading.
const edges = new Set()
const key = (x, y, z) => [x, y, z].map((v) => Math.round(v * 1000)).join(',')
const edge = (a, b) => (a < b ? a + '/' + b : b + '/' + a)
for (const m of solid) {
  const { position } = m.geometry.attributes
  const index = m.geometry.index.array
  const vertices = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    assert(Number.isFinite(x + y + z))
    vertices.push(key(x, y, z))
  }
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k++) edges.add(edge(vertices[index[i + k]], vertices[index[i + ((k + 1) % 3)]]))
  }
}
const rim = new Map()
let faces = 0
for (const { x, z, a } of packs.grid.values()) {
  for (let i = 0; i < a.length; i += 10) {
    if (a[i] !== 0 && a[i] !== 2) continue
    const shift = a[i] === 2 ? 18 : 0
    if (Math.max(a[i + 3], a[i + 6], a[i + 9]) + shift < 35) continue
    const corners = []
    for (let j = i + 1; j < i + 10; j += 3) {
      const u = (x * 100 + a[j]) / 100,
        v = (z * 100 + a[j + 1]) / 100
      const h = city.ground(u, v) - city.level + (a[j + 2] + shift) / 1000
      const at = (depth) => key(Math.fround(u), Math.fround(h - depth), Math.fround(v))
      corners.push([at(0.024), at(0.37)])
    }
    for (let n = 0; n < 3; n++) {
      const p = corners[n],
        q = corners[(n + 1) % 3]
      if (p[0] === q[0]) continue
      for (const k of [0, 1]) assert(edges.has(edge(p[k], q[k])), 'Missing deck edge at ' + p[k])
      const id = edge(p[0], q[0])
      if (!rim.delete(id)) rim.set(id, [p, q])
    }
    ++faces
  }
}
assert(faces > 1500 && rim.size > 550)
for (const pair of rim.values())
  for (const [top, bottom] of pair) assert(edges.has(edge(top, bottom)), 'Missing fascia at ' + top)

// Cast up from the driving lanes. Exclude the designed opening between
// the two southern decks. Both full carriageways must have headroom.
const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 1, 0), 0, 10)
let clearance = Infinity,
  rays = 0
for (const [station, skew, centers] of [
  [152838, -0.599, [-1.97]],
  [156480, -0.623, [-1.94]],
  [159060, 0, [-6.68, 7.41]],
]) {
  for (const x of [-11, -7.4, -3.7, -2.05, 2.05, 3.7, 7.4, 11]) {
    for (const z of centers)
      for (const offset of [-3, 0, 3]) {
        const p = road.point(station + x * skew + z + offset, x)
        ray.ray.origin.set(p.x - city.x, p.y - city.level, p.z - city.z)
        const [hit] = ray.intersectObjects(solid, false)
        assert(hit && hit.distance > 5.35 && hit.distance < 6.8, 'Overpass opening at ' + station + ' / ' + x)
        clearance = Math.min(clearance, hit.distance)
        ++rays
      }
  }
}
release()
packs.dispose()
console.log({ faces, rim: rim.size, rays, clearance })
