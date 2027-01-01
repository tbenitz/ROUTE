import * as T from 'three'
import { rand } from './road.js'

// Small runs of rural right-of-way detail. Local construction is descriptive,
// derived from the cross section and land use, not a surveyed pole inventory.
const posts = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const wire = new T.LineBasicMaterial({ color: 0x302d22, transparent: true, opacity: 0.54 })
const lines = [
  [147905, 149414, -1, 57],
  [150590, 151707, 1, 64],
  [153682, 154825, -1, 77],
  [155018, 156031, 1, 66],
  [157030, 157842, -1, 61],
  [160523, 162219, 1, 68],
  [163008, 164068, -1, 59],
]
export function boundary(root, city, env, s, origin) {
  const xyz = [],
    color = [],
    faces = [],
    pairs = []
  const V = T.Vector3
  const anchor = (m, x, h = 0) => {
    const p = city.road.point(m, x)
    return new V(
      p.x - origin.x,
      env.ground(p.x - city.x, p.z - city.z) + city.level - origin.y + h,
      p.z - origin.z,
    )
  }
  function timber(a, b, r, t, shade, n = 5) {
    const axis = b.clone().sub(a).normalize(),
      v = new V(1, 0, 0)
    if (Math.abs(axis.x) > 0.8) v.set(0, 1, 0)
    const u = new V().crossVectors(axis, v).normalize()
    v.crossVectors(axis, u)
    const tint = new T.Color(shade)
    const offset = xyz.length / 3
    for (let i = 0; i < n; i++) {
      const th = (2 * Math.PI * i) / n
      const d = u.clone().multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th))
      for (const [p, width] of [
        [a, r],
        [b, t],
      ]) {
        xyz.push(p.x + width * d.x, p.y + width * d.y, p.z + width * d.z)
        const f = (p === a ? 0.8 : 1) * (0.88 + 0.12 * Math.cos(th * 3))
        color.push(f * tint.r, f * tint.g, f * tint.b)
      }
      const l = offset + i * 2,
        k = offset + ((i + 1) % n) * 2
      faces.push(l, k, l + 1, l + 1, k, k + 1)
      if (i > 1) faces.push(offset + 1, l - 1, l + 1)
    }
  }
  const sgn = {}
  function open(m, x, clearance) {
    const [a, b] = city.location(m, x)
    env.sample(a, b, sgn)
    return sgn.edge > clearance && sgn.lot > 3 && sgn.drive > 3 && sgn.bank > 12
  }
  const lift = (p, y) => p.clone().add(new V(0, y, 0))
  for (const [low, high, side, step] of lines) {
    const l = side * 43
    for (let m = low; m <= high; m += step) {
      if (m < s || m >= s + 150 || !open(m, l, 4)) continue
      const height = (t) => 10.1 + 0.37 * rand(t * 13)
      const p = anchor(m, l),
        h = height(m)
      const r = city.road.point(m)
      const along = (d, y) => new V(p.x + d * r.ca, p.y + y, p.z + d * r.sa)
      timber(lift(p, -0.39), lift(p, h), 0.181, 0.108, 0x65503a, 7)
      timber(along(-1.53, h - 0.58), along(1.53, h - 0.58), 0.086, 0.086, 0x826548)
      for (const offset of [-1.27, 0, 1.27]) {
        const top = h + (offset === 0 ? 0.12 : -0.35)
        const a = along(offset, top)
        timber(lift(a, -0.21), a, 0.068, 0.058, 0xaaa29a)
        if (m + step > high || !open(m + step, l, 4)) continue
        const t = city.road.point(m + step)
        const end = anchor(m + step, l, height(m + step) + (offset === 0 ? 0.12 : -0.35))
        end.x += offset * t.ca
        end.z += offset * t.sa
        let prev = a
        for (let j = 1; j <= 9; j++) {
          const f = j / 9
          const q = a.clone().lerp(end, f)
          q.y -= 3.7 * f * (1 - f)
          pairs.push(prev.x, prev.y, prev.z, q.x, q.y, q.z)
          prev = q
        }
      }
      timber(along(-1.1, h - 0.59), along(0, h - 1.35), 0.032, 0.032, 0x656052)
      timber(along(1.1, h - 0.59), along(0, h - 1.35), 0.032, 0.032, 0x656052)
    }
  }
  for (const side of [-1, 1]) {
    // Short gaps at every connection and camera-visible structure.
    const gates = city.gates
    for (let m = Math.ceil(s / 91) * 91; m < s + 150; m += 91) {
      if (side > 0 && gates.some((g) => Math.abs(m - g) < 279)) continue
      if ([152838, 156480, 159060].some((g) => Math.abs(m - g) < 83)) continue
      if (!open(m, side * 13.66, 0.74)) continue
      const p = anchor(m, side * 13.66)
      timber(lift(p, -0.19), lift(p, 0.98), 0.048, 0.042, 0x777461)
      timber(lift(p, 0.94), lift(p, 1.12), 0.066, 0.061, 0xf3edcf)
    }
    const l = side * 31
    for (let m = Math.ceil(s / 5) * 5; m < s + 150; m += 5) {
      const parcel = Math.floor((m + side * 75) / 410)
      if (rand(parcel * 17 + side * 39) < 0.59 || !open(m, l, 11)) continue
      const p = anchor(m, l)
      const height = 1.14 + 0.13 * rand(m)
      const r = m % 35 === 0 ? 0.084 : 0.049
      timber(lift(p, -0.35), lift(p, height), r, r * 0.93, 0x776044)
      if (Math.floor((m + 5 + side * 75) / 410) !== parcel || !open(m + 5, l, 11)) continue
      const end = anchor(m + 5, l)
      for (const h of [0.41, 0.72, 1.05]) pairs.push(p.x, p.y + h, p.z, end.x, end.y + h, end.z)
    }
  }
  if (xyz.length) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
    geo.setIndex(faces)
    geo.computeVertexNormals()
    const obj = new T.Mesh(geo, posts)
    obj.userData.single = true
    obj.castShadow = obj.receiveShadow = true
    root.add(obj)
  }
  if (pairs.length) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pairs, 3))
    const obj = new T.LineSegments(geo, wire)
    obj.userData.single = true
    root.add(obj)
  }
}
