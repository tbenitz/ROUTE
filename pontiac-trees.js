import { plantTrees } from './trees.js'
import { highwayMin, highwayMax } from './pontiac-course.js'
import { rand } from './road.js'

const size = 300
const key = (x, z, n = size) => Math.floor(x / n) * 1000 + Math.floor(z / n)
function add(grid, k, item) {
  if (!grid.has(k)) grid.set(k, [])
  grid.get(k).push(item)
}

// A single clearance grid covers both the local graph and the separate freeway.
// Plant only along the trip, with stands behind it to give long views depth.
function landscape(city) {
  const grid = new Map(),
    tests = new Map(),
    near = new Set()
  function corridor(x, z) {
    const id = key(x, z)
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) near.add(id + i * 1000 + j)
  }
  for (let i = 0; i < city.spline.length; i += 90) corridor(city.spline[i].x, city.spline[i].z)
  function reserve(x, z, X, Z, r, entry) {
    for (let i = Math.floor((Math.min(x, X) - r) / 40); i <= Math.floor((Math.max(x, X) + r) / 40); i++)
      for (let j = Math.floor((Math.min(z, Z) - r) / 40); j <= Math.floor((Math.max(z, Z) + r) / 40); j++)
        add(tests, i * 1000 + j, entry)
  }
  function line(x, z, dx, dz, w, drive = false) {
    reserve(x, z, x + dx, z + dz, w, { x, z, dx, dz, w, drive, q: 1 / (dx * dx + dz * dz || 1) })
  }
  for (const e of city.edges) {
    const elevated = Math.max(e.h, e.h + e.dh) > 0.1
    line(e.x, e.z, e.dx, e.dz, e.width + (elevated ? 11 : e.kind === 2 ? 10 : e.kind ? 6.5 : 4.6))
  }
  let a = city.location(highwayMin - 600, 0)
  for (let s = highwayMin - 580; s <= highwayMax + 600; s += 20) {
    const b = city.location(s, 0)
    corridor(...a)
    line(...a, b[0] - a[0], b[1] - a[1], 26)
    a = b
  }
  function clear(x, z, building) {
    let best = Infinity,
      frontX,
      frontZ
    for (const e of tests.get(key(x, z, 40)) || []) {
      if (!e.q || (building && e.drive)) continue
      const u = x - e.x,
        v = z - e.z
      const t = Math.max(0, Math.min(1, (u * e.dx + v * e.dz) * e.q))
      const dx = u - t * e.dx,
        dz = v - t * e.dz,
        d = dx * dx + dz * dz
      if (!building && d < e.w * e.w) return false
      if (d < best) {
        best = d
        frontX = dx
        frontZ = dz
      }
    }
    if (building && best >= 13 * 13 && best <= 44 * 44) {
      const w = building < 22 ? 2.7 : 4.2
      line(x, z, -frontX, -frontZ, w, true)
    }
    return true
  }
  for (const [x, z, w, d] of city.buildings) {
    const r = Math.min(32, Math.hypot(w, d) * 0.46) + 0.95
    reserve(x, z, x, z, Math.max(45, r), { x, z, w: r, house: true })
  }
  // Driveway candidates use the perpendicular to the nearest road, as in
  // tools/pontiac.py. Keep the full property approach clear even off the route.
  for (const [x, z, w] of city.buildings) if (w >= 9 && near.has(key(x, z))) clear(x, z, w)
  function plant(x, z, h, k, bush = false) {
    for (const e of tests.get(key(x, z, 40)) || []) {
      if (e.q) continue
      const r = e.w + (e.house ? h * 0.18 : Math.min(2, h * 0.135))
      if ((x - e.x) ** 2 + (z - e.z) ** 2 < r * r) return
    }
    if (!clear(x, z)) return
    const r = Math.min(h * 0.22, 4)
    reserve(x, z, x, z, r + 2, { x, z, w: r })
    add(grid, key(x, z), { x, z, h, seed: k, bush, pine: !bush && rand(k + 90) < 0.075 })
  }
  // Offset residential trees into yards, allowing both open lawns and mature
  // blocks. No accessory building trees are needed in the map renderer.
  for (let i = 0; i < city.buildings.length; i++) {
    const [x, z, w, d] = city.buildings[i],
      k = 52371 + 41 * i
    if (!near.has(key(x, z)) || rand(k) < 0.32 || w > 47) continue
    const r = Math.min(32, Math.hypot(w, d) * 0.46)
    for (let j = 0; j < 3; j++) {
      const t = rand(k + 10 + j) * Math.PI * 2,
        l = r + 4 + rand(k + 14 + j) * 6
      plant(x + Math.cos(t) * l, z + Math.sin(t) * l, 5.8 + rand(k + 4 + j) * 9, k + 31 * j)
      if (rand(k + 9 + j) > 0.37) break
    }
  }
  function stand(x, z, dir, run, k, n) {
    const ca = Math.cos(dir),
      sa = Math.sin(dir)
    const high = 10 + rand(k + 60) * 8
    for (let i = 0; i < n; i++) {
      const j = k + i * 79,
        t = (rand(j + 1) - 0.5) * run
      const v = (rand(j + 2) - 0.5) * (10 + run * 0.085)
      const h = high * (0.54 + 0.66 * rand(j + 3))
      const X = x + t * ca - v * sa,
        Z = z + t * sa + v * ca
      plant(X, Z, h, j)
      if (rand(j + 6) < 0.61)
        plant(X + rand(j + 7) * 14 - 7, Z + rand(j + 8) * 14 - 7, 1.2 + rand(j + 9) * 3.1, j + 33, true)
    }
  }
  // Match the cultivated parcels in pontiac-land. Shelterbelts run along
  // boundaries; nearer vegetation follows the drainage strip.
  function shelter(x, z, len, k, count) {
    const X = Math.round((x + 114) / 281) * 281 - 114
    const Z = Math.round((z + 87) / 363) * 363 - 87
    if (Math.abs(x - X) < Math.abs(z - Z)) stand(X, z, Math.PI / 2, len, k, count)
    else stand(x, Z, 0, len, k, count)
  }
  for (let s = highwayMin + 55; s < highwayMax; s += 117 + rand(s) * 131) {
    const k = 3 * Math.floor(s)
    const side = rand(k) > 0.5 ? 1 : -1
    const [x, z] = city.location(s, side * (33 + rand(k + 1) * 18))
    const dir = city.road.point(s).a - Math.PI / 2
    stand(x, z, dir + rand(k + 5) * 0.6 - 0.3, 35 + rand(k + 2) * 96, k, 12 + 26 * rand(k + 3))
    for (const sign of [-1, 1]) {
      const j = k + sign * 29
      const [u, v] = city.location(s + rand(j) * 99, sign * (180 + rand(j + 1) * 342))
      shelter(u, v, 90 + rand(j + 3) * 184, j, 28 + rand(j + 4) * 27)
    }
  }
  for (let i = 0; i < city.spline.length; i += 21) {
    const p = city.spline[i],
      b = city.spline[Math.min(i + 6, city.spline.length - 1)]
    const k = 23303 + i * 19,
      dir = Math.atan2(b.z - p.z, b.x - p.x)
    const side = rand(k) > 0.5 ? 1 : -1
    const offset = (l) => [p.x - Math.sin(dir) * l, p.z + Math.cos(dir) * l]
    const town = i > 3780 && i < 7900
    if (town || rand(k + 2) > 0.71)
      plant(...offset(side * (11 + rand(k + 3) * 19)), 6.2 + 8.7 * rand(k + 4), k)
    if (!town && rand(k + 5) > 0.84) {
      const l = side * (20 + rand(k + 6) * 31)
      stand(...offset(l), dir + rand(k + 7) * 0.3, 24 + rand(k + 8) * 51, k, 8 + rand(k + 9) * 16)
    }
    if (!town && rand(k + 10) > 0.83) shelter(...offset(-side * (170 + rand(k + 11) * 329)), 160, k + 39, 34)
  }
  return grid
}

// Stream individual trees into shared buffers, independent of street tile and
// road chunk boundaries. Cache ground height after the first visit to a stand.
export function createTrees(city, group, ground) {
  const grid = landscape(city)
  const rows = []
  const trees = plantTrees(group, rows)
  let lastX = Infinity,
    lastZ = Infinity,
    lastEco
  return {
    update(x, z, eco) {
      if (eco === lastEco && (x - lastX) ** 2 + (z - lastZ) ** 2 < 49) return
      lastEco = eco
      lastX = x
      lastZ = z
      rows.length = 0
      const d = eco ? 930 : 1180
      for (let i = Math.floor((x - d) / size); i <= Math.floor((x + d) / size); i++) {
        for (let j = Math.floor((z - d) / size); j <= Math.floor((z + d) / size); j++) {
          const cell = grid.get(i * 1000 + j)
          if (!cell) continue
          for (const p of cell) {
            if ((x - p.x) ** 2 + (z - p.z) ** 2 > d * d) continue
            p.y ??= ground(p.x, p.z)
            rows.push(p)
          }
        }
      }
      trees.update(0, eco, x, z)
    },
    dispose() {
      trees.dispose()
      rows.length = 0
      grid.clear()
    },
  }
}
