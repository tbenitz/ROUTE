import * as T from 'three'
import { buildingShells, envelope, normalizeBuilding } from './buildings.js'
import { plantTrees } from './trees.js'
import { rand } from './road.js'

const V = T.Vector3
const local = new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0xaaa6a1 })
const pavement = new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0xa39c90 })
const gold = new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0xffbd31 })
const chalk = new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0xefe4ca })
const fabric = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
const homes = [
  'brick-bungalow-house',
  'cape-cod-house',
  'ranch-style-house',
  'gray-suburban-house',
  'house-with-garage',
  'craftsman-bungalow-house',
  'split-level-house',
  'blue-suburban-house',
]
const stores = [
  'country-general-store',
  'industrial-metal-warehouse',
  'modern-commercial-building',
  'strip-mall',
  'auto-repair-garage',
]
const palette = [0xd5b496, 0xaf8b73, 0xa96f55, 0xbfbba7, 0xcac4b8, 0x829194, 0xcda484]
const tint = (c) => new T.Color(c).toArray()
const width = 250
export class StreetWorld {
  constructor(scene, city, kit) {
    this.kit = kit
    this.city = city
    city.prepare()
    this.group = new T.Group()
    scene.add(this.group)
    local.map = kit.asphalt.map
    pavement.map = kit.paving.map
    this.grid = new Map()
    this.live = new Map()
    this.fronts = new WeakMap()
    const insert = (x, z) => {
      const k = Math.floor(x / width) * 1000 + Math.floor(z / width)
      if (!this.grid.has(k)) this.grid.set(k, { edges: [], buildings: [], groves: [] })
      return this.grid.get(k)
    }
    for (const e of city.edges) {
      const n = Math.ceil(e.len / 95)
      for (let i = 0; i < n; i++)
        insert(e.x + (e.dx * (i + 0.5)) / n, e.z + (e.dz * (i + 0.5)) / n).edges.push([e, i / n, (i + 1) / n])
    }
    for (const b of city.buildings) insert(b[0], b[1]).buildings.push(b)
    // Small stands along rural approaches, keeping a clear zone around every road.
    if (!city.pilot && !city.road.region(city.m).desert) {
      for (let s = city.lo + 120; s < city.hi - 120; s += 137) {
        const side = rand(s) > 0.5 ? 1 : -1
        const [a, b] = city.location(s, side * (66 + rand(s + 1) * 143))
        for (let i = 0; i < 7; i++) {
          const x = a + rand(s + i * 2) * 58 - 29,
            z = b + rand(s + i * 2 + 1) * 58 - 29
          const p = city.nearest(x, z)
          if (
            (p && p.d < 15) ||
            city.buildings.some((t) => Math.abs(t[0] - x) < 25 && Math.abs(t[1] - z) < 25)
          )
            continue
          let clear = true
          for (let u = s - 300; u <= s + 300; u += 14) {
            const [X, Z] = city.location(u, 0)
            if (Math.hypot(X - x, Z - z) < 31) {
              clear = false
              break
            }
          }
          if (clear) insert(x, z).groves.push([x, z, 5 + rand(s + i + 31) * 9])
        }
      }
    }
    // The 2K landscape follows terrain and drainage instead of a flat plane.
    if (city.pilot || kit.pasture) return
    const g = new kit.Surface()
    const pt = (x, z) => new V(x, city.ground(x, z) - city.level - 0.21, z)
    g.panel(pt(-12000, -12000), pt(12000, -12000), pt(12000, 12000), pt(-12000, 12000), 0, 0, 1840, 1840)
    g.finish(this.group, kit.ground)
  }
  make(key, data, detail) {
    const { Surface, model, box, mesh, steel } = this.kit,
      city = this.city
    const root = new T.Group()
    this.group.add(root)
    const roads = new Surface(),
      lines = new Surface(),
      stripes = new Surface(),
      walk = new Surface(),
      houses = new Surface()
    const specs = new Map(),
      pt = (x, z, h = 0) => new V(x, city.ground(x, z) - city.level + h, z)
    const add = (id, x, z, size, angle, y = -0.17, mode = 'foot') => {
      if (!specs.has(id)) specs.set(id, [])
      specs.get(id).push([id, pt(x, z, y), size, angle, mode])
    }
    const rows = []
    const tree = (x, z, h, seed) =>
      rows.push({ x, z, h, seed, y: this.kit.pasture?.ground(x, z) ?? city.ground(x, z) - city.level })
    for (const [x, z, h] of data.groves) tree(x, z, h, x * 7 + z)
    for (const [e, start, end] of data.edges) {
      const { x, z, dx, dz, len, h, dh, kind, width: w } = e
      const off = (t, l, y) => pt(x + t * dx - (l * dz) / len, z + t * dz + (l * dx) / len, h + dh * t + y)
      const band = (dst, l, r, y, a = start, b = end) => {
        dst.panel(
          off(a, l, y),
          off(a, r, y),
          off(b, r, y),
          off(b, l, y),
          l / 5,
          (a * len) / 5,
          r / 5,
          (b * len) / 5,
        )
      }
      if (city.pilot) {
        if (detail && len > 48 && kind !== 2 && h < 0.2 && rand(e.id) > 0.45) {
          const q = off((start + end) / 2, w + 2.55, 0)
          const near = city.nearest(q.x, q.z)
          if (
            near?.d > near.e.width + 1.7 &&
            data.buildings.some(([x, z]) => Math.hypot(q.x - x, q.z - z) < 65)
          )
            // The asset is centered on the arm, with the post 1.25 m behind it.
            // Anchor the post outside the curb and turn the arm toward traffic.
            add(
              'modern-led-street-light',
              q.x + (1.25 * dz) / len,
              q.z - (1.25 * dx) / len,
              6.4,
              Math.atan2(dz, -dx),
            )
        }
        if (kind === 2 && len > 34) {
          for (const l of [-1, 1]) {
            const q = off((start + end) * 0.5, l * (w + 1.38), 0.42)
            const near = city.nearest(q.x, q.z)
            const close = [...city.off, ...city.on].some(
              ([node]) => Math.hypot(q.x - city.points[node][0], q.z - city.points[node][1]) < 258,
            )
            if (!close && near?.d > near.e.width + 1.1) mesh(root, box, steel, q, 0.082, 1.02, 0.078)
          }
        }
        continue
      }
      band(roads, -w, w, 0.021, start - 1.1 / len, end + 1.1 / len)
      if (kind === 2 && len > 19) {
        for (const side of [-1, 1]) {
          const q = off((start + end) / 2, side * (w + 0.62), 0.42)
          mesh(root, box, steel, q, 0.09, 0.93, 0.09)
        }
      }
      if (e.one || kind === 2) {
        band(stripes, w - 0.41, w - 0.26, 0.052)
        band(lines, -w + 0.26, -w + 0.41, 0.052)
      } else if (kind) {
        for (const s of [-1, 1]) band(lines, 0.08 * s, 0.18 * s, 0.057)
      }
      if (!kind || (kind === 1 && len < 100))
        for (const side of [-1, 1]) {
          if (len > 18 && h < 0.2 && Math.abs(dh) < 0.25)
            band(walk, w * side, (w + 1.48) * side, 0.055, start + 4 / len, end - 4 / len)
        }
      if (Math.max(h, h + dh) > 0.4) {
        // Close the underside between the two fascia panels, including
        // climbing ramps. Both ends share the road section's tangent.
        band(walk, -w, w, -0.67, start - 0.35 / len, end + 0.35 / len)
        for (const t of [start, end])
          walk.panel(off(t, -w, -0.68), off(t, w, -0.68), off(t, w, 0.02), off(t, -w, 0.02), 0, 0, 1, 1)
        for (const side of [-1, 1]) {
          const l = side * w
          walk.panel(
            off(start, l, -0.69),
            off(start, l, 0.39),
            off(end, l, 0.39),
            off(end, l, -0.69),
            0,
            0,
            1,
            1,
          )
          band(walk, l - 0.145, l + 0.145, 0.405)
        }
        if (h > 3 && len >= 12 && detail && kind !== 2) {
          const p = off(start, 0, -h * 0.5)
          mesh(root, box, steel, p, 1.12, h, 1.12)
        }
      }
      if (detail && len > 32 && kind !== 2 && h < 0.2 && rand(e.id) > 0.38) {
        const q = off((start + end) / 2, w + 2.2, 0)
        add('modern-led-street-light', q.x, q.z, 6.1, Math.atan2(dz, dx))
      }
    }
    const shells = []
    for (const b of data.buildings) {
      const [x, z, w, d, angle] = b,
        seed = x * 13 + z * 17,
        r = rand(seed),
        a = angle * 0.01
      let site = this.fronts.get(b)
      if (!site) {
        const road = city.nearest(x, z)
        const facing = road ? Math.atan2(road.X - x, road.Z - z) : a
        const quarter = Math.round(((facing - a) * 2) / Math.PI)
        const yaw = a + (quarter * Math.PI) / 2
        // The long axis of an OSM footprint may run perpendicular to
        // the street. Fit both axes in the model's rotated frame.
        const width = quarter % 2 ? d : w,
          depth = quarter % 2 ? w : d
        const choices = w > 21 && d >= 10 ? stores : homes
        let best = 0.79
        site = {}
        for (let i = 0; i < choices.length; i++) {
          const key = choices[(i + Math.floor(r * choices.length)) % choices.length]
          const fit = envelope(key, width, depth)
          if (fit.fit > best) {
            site = { key, yaw, span: fit.width }
            best = fit.fit
            if (best >= 0.94) break
          }
        }
        this.fronts.set(b, site)
      }
      if (site.key) {
        const { key, yaw, span } = site
        shells.push([key, pt(x, z, -0.105), span, yaw])
        if (detail) add(key, x, z, span, yaw, -0.105)
        if (!city.pilot && w < 22 && r > 0.27) {
          const qx = x + w * 0.48 * Math.cos(a) + d * 0.53 * Math.sin(a),
            qz = z - w * 0.48 * Math.sin(a) + d * 0.53 * Math.cos(a)
          const q = city.nearest(qx, qz)
          if (!q || q.d > q.e.width + 3) tree(qx, qz, 3.5 + rand(seed + 9) * 6, seed)
        }
        continue
      }
      // Small outbuildings get a low pitched roof and garage doors at
      // the same scale at every distance, instead of a shrunken home.
      const cs = Math.cos(a),
        sn = Math.sin(a)
      const p = (u, v, h) => pt(x + u * cs + v * sn, z - u * sn + v * cs, h)
      const W = Math.min(w * 0.48, 10),
        D = Math.min(d * 0.48, 4.5),
        H = 2.95
      const wall = tint(palette[Math.floor(r * palette.length)]),
        slate = tint(r > 0.5 ? 0x635850 : 0x565962)
      const panel = (a, b, c, d, color) => houses.panel(a, b, c, d, 0, 0, 1, 1, color)
      for (const sign of [-1, 1]) {
        const u = sign * W,
          v = sign * D
        panel(p(-u, v, -0.28), p(u, v, -0.28), p(u, v, H), p(-u, v, H), wall)
        panel(p(u, v, -0.28), p(u, -v, -0.28), p(u, -v, H), p(u, v, H), wall)
        panel(p(u, v, H), p(u, -v, H), p(u, 0, H + 1.13), p(u, 0, H + 1.13), wall)
        panel(p(-u, v, H), p(u, v, H), p(u, 0, H + 1.13), p(-u, 0, H + 1.13), slate)
        const off = v + sign * 0.035
        panel(p(-1.4, off, 0), p(1.4, off, 0), p(1.4, off, 2.34), p(-1.4, off, 2.34), tint(0x827e74))
      }
    }
    const proxies = buildingShells(root, shells)
    const trees = rows.length ? plantTrees(root, rows, Infinity) : null
    const scans = city.road.scans
    roads.pave(root, scans, local, 0)
    lines.pave(root, scans, gold, 5)
    stripes.pave(root, scans, chalk, 4)
    walk.pave(root, scans, pavement, 1)
    houses.finish(root, fabric)
    for (const [id, items] of specs)
      model(id)
        .then(({ parts, size }) => {
          if (!root.parent || !this.group.parent) return
          normalizeBuilding(id, items)
          proxies?.loaded(id)
          for (const { geo, mat } of parts) {
            const material = mat
            const mesh = new T.InstancedMesh(geo, material, items.length)
            items.forEach(([, p, k, a, mode, , stretch = 1], i) => {
              const sc = k / (mode === 'foot' ? Math.max(size.x, size.z) : size.y)
              mesh.setMatrixAt(
                i,
                new T.Matrix4()
                  .makeRotationY(a)
                  .scale(new V(sc, sc * stretch, sc))
                  .setPosition(p),
              )
            })
            mesh.receiveShadow = mesh.castShadow = true
            root.add(mesh)
          }
        })
        .catch(console.warn)
    return { root, detail, trees }
  }
  remove({ root, trees }) {
    trees?.dispose()
    root.removeFromParent()
    root.traverse((o) => {
      if (o.userData.single) o.geometry.dispose()
      if (o.isInstancedMesh) o.dispose()
    })
  }
  update(pivot, eco) {
    const city = this.city,
      x = pivot.x - city.x,
      z = pivot.z - city.z
    this.group.position.set(-x, city.level - pivot.y, -z)
    const wanted = new Set()
    for (let i = Math.floor(x / width) - 3; i <= Math.floor(x / width) + 3; i++)
      for (let j = Math.floor(z / width) - 3; j <= Math.floor(z / width) + 3; j++) {
        const key = i * 1000 + j,
          data = this.grid.get(key)
        if (!data) continue
        const dist = Math.hypot(x - (i + 0.5) * width, z - (j + 0.5) * width)
        if (dist > (eco ? 570 : 786)) continue
        const old = this.live.get(key),
          detail = dist < (eco ? 196 : 257) + (old?.detail ? 53 : 0)
        wanted.add(key)
        if (!old || old.detail !== detail) {
          if (old) this.remove(old)
          this.live.set(key, this.make(key, data, detail))
        }
        this.live.get(key).trees?.update(Math.max(0, dist - width * 0.7071), eco, x, z)
      }
    for (const [k, v] of this.live)
      if (!wanted.has(k)) {
        this.remove(v)
        this.live.delete(k)
      }
  }
  dispose() {
    for (const cell of this.live.values()) this.remove(cell)
    this.remove({ root: this.group })
    this.live.clear()
  }
}
