import * as T from 'three'
import { profiles } from './building-profiles.js'

// Roof heights in metres for the supplied props. These come from the number of
// storeys and the front elevations (about 2.05 m to a residential door head).
// The GLBs have each been independently normalized to roughly two scene units.
const roof = {
  'art-deco-apartment-building': 21,
  'art-deco-skyscraper': 101,
  'auto-repair-garage': 6.2,
  'blue-suburban-house': 8.2,
  'brick-apartment-building': 18.2,
  'brick-bungalow-house': 5.65,
  'brick-church': 17.5,
  'brick-textile-mill': 14,
  'brownstone-townhouse': 9.4,
  'cape-cod-house': 6.85,
  'concrete-parking-garage': 11.6,
  'corner-cafe-building': 7,
  'country-general-store': 5.5,
  'craftsman-bungalow-house': 5.9,
  'desert-adobe-house': 4.3,
  'downtown-storefront-row': 7.4,
  'fast-food-restaurant': 7.8,
  'glass-office-building': 29.4,
  'glass-skyscraper-tower': 83,
  'grain-silo': 16.4,
  'gray-suburban-house': 7.9,
  'house-with-garage': 8.1,
  'industrial-factory-building': 14.5,
  'industrial-metal-warehouse': 7.3,
  'mid-rise-office-building': 26,
  'modern-apartment-building': 20.8,
  'modern-commercial-building': 11.6,
  'modern-gas-station': 6.5,
  'modern-office-skyscraper': 55,
  'neoclassical-bank-building': 9,
  'new-york-city-building': 36,
  'ranch-style-house': 4.1,
  'red-wooden-barn': 10.9,
  'roadside-motel': 8.7,
  'split-level-house': 5.9,
  'strip-mall': 5.2,
  'suburban-family-house': 8.8,
  'supermarket-building': 7.1,
  'townhouse-row': 10.5,
  'victorian-commercial-building': 14.9,
  'vintage-gas-station': 5.9,
  'white-barn': 10.4,
  'wooden-farmhouse': 8.3,
}

// A lot is a constraint, not the size of the building. Keep doorway and
// storey heights almost constant, even on unusually deep or broad parcels.
export function envelope(key, span, depth = Infinity) {
  const [x, y, z] = profiles[key]
  const height = roof[key]
  const nominal = (height * Math.max(x, z)) / y
  const budget = Math.min(span, (depth * Math.max(x, z)) / z)
  const width = Math.min(budget, nominal * 1.065)
  const h = height * Math.max(0.95, width / nominal)
  return {
    w: (width * x) / Math.max(x, z),
    d: (width * z) / Math.max(x, z),
    h,
    width,
    stretch: (h * Math.max(x, z)) / (width * y),
    fit: width / nominal,
  }
}

export function normalizeBuilding(key, specs) {
  if (!profiles[key]) return
  for (const spec of specs) {
    const { width, stretch } = envelope(key, spec[2])
    spec[2] = width
    spec[6] = stretch
  }
}

const templates = new Map()
const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

// Each low-poly solid is reconstructed from five orthographic views of the
// same GLB. Project each face onto its nearest atlas view. UVs are inset by
// four texels to keep the lower mip levels free from neighboring facades.
function template(key) {
  if (templates.has(key)) return templates.get(key)
  const [w, h, d, tile, data] = profiles[key]
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  const vectors = []
  for (let i = 0; i < raw[0]; i++) vectors.push(new T.Vector3().fromArray(raw, 1 + i * 3).divideScalar(255))
  const vertices = []
  const a = new T.Vector3(),
    b = new T.Vector3(),
    size = new T.Vector3(w, h, d)
  for (let i = 1 + raw[0] * 3; i < raw.length; i += 3) {
    const p = vectors[raw[i]],
      q = vectors[raw[i + 1]],
      r = vectors[raw[i + 2]]
    const n = a.subVectors(q, p).multiply(size).cross(b.subVectors(r, p).multiply(size))
    const face =
      Math.abs(n.y) > Math.max(Math.abs(n.z), Math.abs(n.x))
        ? 4
        : Math.abs(n.x) > Math.abs(n.z)
          ? n.x > 0
            ? 1
            : 3
          : n.z > 0
            ? 0
            : 2
    const t = tile + face
    for (const { x, y, z } of [p, q, r]) {
      const u = [x, 1 - z, 1 - x, z, x][face],
        v = face === 4 ? 1 - z : y
      vertices.push([
        x - 0.5,
        y,
        z - 0.5,
        ((t % 16) * 128 + 4 + 120 * u) / 2048,
        1 - (Math.floor(t / 16) * 128 + 4 + 120 * (1 - v)) / 2048,
      ])
    }
  }
  templates.set(key, vertices)
  return vertices
}

// One draw per tile. Keep a shell in place while its detailed GLB streams in.
// When the detail group unloads, restore the original index for the whole tile.
export function buildingShells(root, specs) {
  const spans = new Map()
  let count = 0
  for (const [key] of specs) {
    if (!profiles[key]) continue
    if (!spans.has(key)) spans.set(key, [])
    count += template(key).length
  }
  if (!count) return
  if (!material.map) {
    const tex = new T.TextureLoader().load('assets/buildings.webp')
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 2
    material.map = tex
  }
  const positions = new Float32Array(count * 3),
    colors = new Float32Array(count * 3),
    uv = new Float32Array(count * 2)
  const color = new T.Color()
  let i = 0
  for (const [key, p, k, yaw, , tint] of specs) {
    if (!profiles[key]) continue
    const { w, d, h } = envelope(key, k)
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      start = i
    color.set(tint ?? 0xffffff)
    for (const [x, y, z, u, v] of template(key)) {
      positions[i * 3] = p.x + x * w * c + z * d * s
      positions[i * 3 + 1] = p.y + y * h
      positions[i * 3 + 2] = p.z - x * w * s + z * d * c
      color.toArray(colors, i * 3)
      uv[i * 2] = u
      uv[i * 2 + 1] = v
      i++
    }
    spans.get(key).push([start, i])
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('color', new T.BufferAttribute(colors, 3))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, material)
  mesh.receiveShadow = true
  mesh.userData.single = true
  root.add(mesh)
  // Zero only the triangles being replaced. Avoid per-frame visibility checks.
  let loaded = 0
  return {
    has: (key) => spans.has(key),
    loaded(key) {
      if (!spans.has(key)) return
      if (!g.index) {
        const ids = count > 65535 ? new Uint32Array(count) : new Uint16Array(count)
        for (let j = 0; j < count; j++) ids[j] = j
        g.setIndex(new T.BufferAttribute(ids, 1))
      }
      for (const [start, end] of spans.get(key)) g.index.array.fill(0, start, end)
      if (++loaded === spans.size) mesh.visible = false
      g.index.needsUpdate = true
    },
    set visible(value) {
      if (value && g.index) {
        for (let j = 0; j < count; j++) g.index.array[j] = j
        g.index.needsUpdate = true
        loaded = 0
      }
      mesh.visible = value
    },
  }
}
