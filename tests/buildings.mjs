// Node 22.15+ resolves the same bundled Three.js as the browser import map.
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { profiles } from '../building-profiles.js'

registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three'
      ? { url: new URL('../vendor/three.js', import.meta.url).href, shortCircuit: true }
      : next(specifier, context)
  },
})
const { buildingShells, normalizeBuilding, envelope } = await import('../buildings.js')
const T = await import('three')
T.TextureLoader.prototype.load = (path) => {
  assert(existsSync(path))
  return new T.Texture()
}
const group = new T.Group(),
  specs = []
for (const [key, [x, y, z]] of Object.entries(profiles)) {
  assert(existsSync('props/' + key + '.glb'), key)
  const small = envelope(key, 9, 7),
    large = envelope(key, 55, 48)
  assert(small.w <= 9.001 && small.d <= 7.001)
  assert(large.h / small.h < 1.13, key)
  if (/-house$|^house-with-garage$|^wooden-farmhouse$/.test(key)) assert(small.h > 3.7 && large.h < 10.2, key)
  const spec = [key, new T.Vector3(), 12.7, 0.6, 'foot']
  normalizeBuilding(key, [spec])
  const dims = envelope(key, 12.7)
  assert(Math.abs((spec[2] * spec[6] * y) / Math.max(x, z) - dims.h) < 1e-6)
  specs.push(spec)
}
const shells = buildingShells(group, specs)
const g = group.children[0].geometry
for (const a of Object.values(g.attributes)) assert(a.array.every(Number.isFinite))
assert(g.attributes.uv.array.every((v) => v >= 0 && v <= 1))
assert(g.attributes.position.count < specs.length * 3 * 90)
for (const [key] of specs) shells.loaded(key)
assert(g.index.array.every((i) => !i))
shells.visible = true
assert(!g.index || g.index.array.every((j, i) => j === i))
console.log(specs.length, 'buildings checked', g.attributes.position.count / 3, 'triangles')

// Exercise real Pontiac footprints from both sides of the detail threshold.
const { StreetWorld } = await import('../streetworld.js')
const { Network } = await import('../network.js')
const { default: pontiac } = await import('../data/streets/66modern_156360.js')
const city = new Network({ point: (s) => ({ x: s, y: 0, z: 0 }) }, pontiac)
city.pilot = true
const street = new StreetWorld(group, city, {
  asphalt: {},
  paving: {},
  Surface: class {
    panel() {}
    pave() {}
    finish() {}
  },
  model: async (key) => {
    const [x, y, z] = profiles[key]
    return { size: { x, y, z }, parts: [{ geo: new T.BoxGeometry(), mat: new T.MeshBasicMaterial() }] }
  },
})
let models = 0
for (const data of street.grid.values()) {
  if (!data.buildings.length) continue
  const lots = { ...data, edges: [] }
  const far = street.make(0, lots, false)
  const close = street.make(0, lots, true)
  await Promise.resolve()
  for (const b of data.buildings) {
    const site = street.fronts.get(b)
    if (!site.key) continue
    const { w, d, fit } = envelope(site.key, site.span)
    const rotated = Math.abs(Math.sin(site.yaw - b[4] * 0.01)) > 0.5
    assert(w <= (rotated ? b[3] : b[2]) + 0.001)
    assert(d <= (rotated ? b[2] : b[3]) + 0.001)
    assert(fit >= 0.79)
    models++
  }
  if (far.root.children.length) {
    assert(far.root.children[0].visible)
    assert(!close.root.children[0].visible)
    assert.deepEqual(
      close.root.children[0].geometry.attributes.position.array,
      far.root.children[0].geometry.attributes.position.array,
    )
  }
  street.remove(far)
  street.remove(close)
}
assert(models > city.buildings.length * 0.5)
street.dispose()
console.log(
  city.buildings.length,
  'Pontiac footprints checked,',
  models,
  'fitted GLBs and',
  city.buildings.length - models,
  'outbuildings',
)
