// Run with node tests/trees.mjs on Node 22.15+ using the browser's local Three.js.
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import * as T from '../vendor/three.js'
registerHooks({
  resolve(id, ctx, next) {
    return id === 'three'
      ? { url: new URL('../vendor/three.js', import.meta.url).href, shortCircuit: true }
      : next(id, ctx)
  },
})
const { plantTrees } = await import('../trees.js')
const group = new T.Group()
const rows = Array.from({ length: 64 }, (_, i) => ({
  x: i,
  y: 2,
  z: 8,
  h: 12,
  seed: i + 613,
  pine: i % 5 === 0,
}))
const grove = plantTrees(group, rows)
const geometries = new Set()
const counts = []
for (const d of [12, 75, 180, 600]) {
  grove.update(d, false)
  const visible = group.children.filter((m) => m.visible && !m.material.transparent)
  assert.equal(visible.length, 3)
  assert.equal(
    visible.reduce((n, m) => n + m.count, 0),
    rows.length,
  )
  let triangles = 0
  for (const mesh of visible) {
    assert(mesh.isInstancedMesh)
    const g = mesh.geometry
    geometries.add(g)
    assert(g.boundingBox.min.y < 0 && Math.abs(g.boundingBox.max.y - 1) < 0.001)
    assert(mesh.instanceMatrix.array.every(Number.isFinite))
    const { position, uv } = g.attributes
    // The signed volume of the closed foliage surfaces is nonzero. Flat
    // cards are open, even when several intersect to simulate a canopy.
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3()
    let volume = 0
    for (let i = 0; i < g.index.count; i += 3) {
      if (uv.getX(g.index.getX(i)) < 0) continue
      a.fromBufferAttribute(position, g.index.getX(i))
      b.fromBufferAttribute(position, g.index.getX(i + 1))
      c.fromBufferAttribute(position, g.index.getX(i + 2))
      volume += a.dot(b.cross(c)) / 6
    }
    assert(volume > 0.005)
    triangles += (mesh.count * g.index.count) / 3
  }
  if (counts.length) assert(triangles < counts.at(-1))
  counts.push(triangles)
}
grove.update(1300, false)
assert(!group.children.some((m) => m.visible))
grove.update(0, false, 15, 8)
assert(group.children.some((m) => m.visible && geometries.has(m.geometry)))
grove.dispose()
assert.equal(group.children.length, 0)
console.log('Tree triangles by distance for 64 trees', counts)
