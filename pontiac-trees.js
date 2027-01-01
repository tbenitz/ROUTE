import * as T from 'three'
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
    const tile = bush ? 6 : [0, 0, 3, 3, 2, 2, 4, 0, 1][Math.floor(rand(k + 55) * 9)]
    const w =
      h *
      (tile === 0 ? 1.18 : tile === 1 ? 1.05 : tile === 3 ? 1.11 : bush ? 1.32 : 0.96) *
      (0.79 + 0.51 * rand(k + 21))
    const r = Math.min(h * 0.22, 4)
    reserve(x, z, x, z, r + 2, { x, z, w: r })
    add(grid, key(x, z), { x, z, h, w, tile, k })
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

// Foliage and the trunk share the exact atlas pivot across all orientations.
// Blend curved normals around each crown so the sun does not light entire
// planes at once. Keep both sides of the leaves bright in backlight.
function foliage(group, rows, ground, material, shade, close) {
  const pos = [],
    norm = [],
    uv = [],
    color = [],
    indices = []
  const foot = [],
    coords = [],
    faces = []
  for (const { x, z, h, w, tile, k } of rows) {
    const y = ground(x, z)
    const yaw = rand(k + 37) * Math.PI
    const tint = 1.02 + rand(k + 12) * 0.74
    const r = tint * (0.72 + 0.3 * rand(k + 9)),
      g = tint * (0.94 + 0.26 * rand(k + 10)),
      b = tint * (0.8 + 0.41 * rand(k + 22))
    const bottom = y - 0.12
    function panel(t, X, Z, Y, width, height, index) {
      const cx = Math.cos(t),
        cz = Math.sin(t)
      const o = pos.length / 3
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        const l = (u - (index === 3 ? 0.47 : 0.5)) * width
        pos.push(x + v * (X - x) + cx * l, Y + v * height, z + v * (Z - z) + cz * l)
        const d = (u - 0.5) * 1.15
        norm.push(d * cx, 0.78, d * cz)
        uv.push(((index % 4) + 0.011 + u * 0.978) / 4, (3 - Math.floor(index / 4) + 0.005 + v * 0.987) / 4)
        const tone = v ? 1.22 : 0.57
        color.push(r * tone, g * tone, b * tone)
      }
      indices.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
    for (let j = 0; j < 2; j++) panel(yaw + (j * Math.PI) / 2, x, z, bottom, w, h, tile)
    if (!close) continue
    if (tile !== 6) {
      // Give adjacent crowns their own depth and open gaps between boughs.
      for (let j = 0; j < 3; j++) {
        const t = yaw + (j * Math.PI * 2) / 3
        const reach = w * (tile < 2 ? 0.155 : 0.192)
        const height = 0.41 + rand(k + j * 3) * 0.19
        panel(
          t + 0.96,
          x + Math.cos(t) * reach,
          z + Math.sin(t) * reach,
          bottom + h * (0.27 + 0.085 * rand(k + 71 + j)),
          w * height * (tile > 1 ? 1.2 : 1.02),
          h * height,
          tile < 2 ? tile : j === 2 ? 0 : tile,
        )
      }
    }
    const o = foot.length / 3
    for (const [a, c] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const X = x + a * w * 0.5,
        Z = z + c * w * 0.42
      foot.push(X, ground(X, Z) + 0.052, Z)
      coords.push(a, c)
    }
    faces.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  function make(points, coords, order, mat) {
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geom.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
    geom.setIndex(order)
    const mesh = new T.Mesh(geom, mat)
    group.add(mesh)
    return mesh
  }
  const crowns = make(pos, uv, indices, material)
  crowns.geometry.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  crowns.geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  crowns.castShadow = close
  return close ? [crowns, make(foot, coords, faces, shade)] : [crowns]
}
export function createTrees(city, group, ground) {
  const rows = landscape(city),
    live = new Map()
  const leaves = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, alphaTest: 0.195 })
  leaves.onBeforeCompile = (shader) => {
    // Avoid filtering into neighbouring atlas cells at oblique angles.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      vec2 rim=.5-abs(fract(vMapUv*4.)-.5);
      float safeMip=clamp(min(rim.x,rim.y)*315.,1.,54.);
      float footprint=2048.*max(length(dFdx(vMapUv)),length(dFdy(vMapUv)));
      diffuseColor*=textureLod(map,vMapUv,log2(clamp(footprint,1.,safeMip)));
    `,
      )
      .replace(
        '#include <normal_fragment_begin>',
        T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
      )
  }
  const shade = new T.MeshBasicMaterial({
    color: 0x121809,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: T.DoubleSide,
  })
  shade.forceSinglePass = true
  shade.defines = { USE_UV: '' }
  shade.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      float r=length(vUv);
      diffuseColor.a*=.68*(1.-smoothstep(.05,1.,r))+.32*(1.-smoothstep(.03,.28,r));
    `,
    )
  }
  function remove(list) {
    for (const m of list) {
      m.removeFromParent()
      m.geometry.dispose()
    }
  }
  let lastX = Infinity,
    lastZ = Infinity,
    lastEco
  return {
    update(x, z, eco, atlas) {
      if (!leaves.map) leaves.map = atlas
      if (eco === lastEco && (x - lastX) ** 2 + (z - lastZ) ** 2 < 225) return
      lastX = x
      lastZ = z
      lastEco = eco
      const wanted = new Set()
      for (let i = Math.floor(x / size) - 4; i <= Math.floor(x / size) + 4; i++) {
        for (let j = Math.floor(z / size) - 4; j <= Math.floor(z / size) + 4; j++) {
          const id = i * 1000 + j,
            batch = rows.get(id)
          if (!batch) continue
          const d = Math.hypot(x - (i + 0.5) * size, z - (j + 0.5) * size)
          if (d > (eco ? 900 : 1140)) continue
          wanted.add(id)
          const prev = live.get(id)
          const near = d < (prev?.close ? 349 : 309)
          if (prev?.close === near) continue
          if (prev) remove(prev.meshes)
          live.set(id, { close: near, meshes: foliage(group, batch, ground, leaves, shade, near) })
        }
      }
      for (const [id, v] of live)
        if (!wanted.has(id)) {
          remove(v.meshes)
          live.delete(id)
        }
    },
    dispose() {
      for (const v of live.values()) remove(v.meshes)
      live.clear()
      rows.clear()
      leaves.dispose()
      shade.dispose()
    },
  }
}
