import * as T from 'three'
import { loadSurface } from './pontiac-surface.js'
import { configurePontiac, highwayMin, highwayMax, mapStops } from './pontiac-course.js'
import { rand } from './road.js'
import { roadPacks } from './pontiac-packs.js'
import { addBridges, underDeck } from './pontiac-bridges.js'
import { createTrees } from './pontiac-trees.js'
import { boundary } from './pontiac-boundary.js'
import { createPasture } from './pontiac-land.js'
function geometry(root, positions, uv, course, mat, order = 0) {
  if (!positions.length) return
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('course', new T.Float32BufferAttribute(course, 3))
  g.computeVertexNormals()
  const m = new T.Mesh(g, mat)
  m.userData.single = m.receiveShadow = true
  m.renderOrder = order
  root.add(m)
  return m
}
function tile(src, city, kit, details) {
  const group = new T.Group(),
    { x, z, a } = src
  group.position.set(x, city.ground(x, z) - city.level, z)
  const batches = [[], [], []]
  for (let i = 0; i < a.length; i += 10) {
    const k = a[i]
    // Omit the uniform, pre-baked town crack ribbons.
    if (k === 6) continue
    if (!details && (k === 3 || k === 7 || k === 8 || k === 9)) continue
    const paint = k === 4 || k === 5 || k === 10
    batches[paint || k === 17 ? 2 : (k >= 3 && k < 10) || k === 16 ? 1 : 0].push(i)
  }
  batches.forEach((ids, batch) => {
    const xyz = new Float32Array(ids.length * 9),
      uv = new Float32Array(ids.length * 6),
      tag = new Float32Array(xyz.length)
    let p = 0,
      q = 0
    for (const i of ids) {
      const k = a[i]
      for (let j = i + 1; j < i + 10; j += 3) {
        const u = a[j] * 0.01,
          v = a[j + 1] * 0.01,
          h = a[j + 2] * 0.001
        if (k === 12 || k === 13) {
          uv[q++] = x + u + 0.82 * (z + v)
          uv[q++] = h
        } else {
          uv[q++] = x + u
          uv[q++] = z + v
        }
        tag[p] = k
        xyz[p++] = u
        xyz[p++] = h + city.slopeX * u + city.slopeZ * v
        xyz[p++] = v
      }
    }
    geometry(group, xyz, uv, tag, batch ? kit.overlay : kit.surface, batch)
  })
  return group
}
function signKit(city, stops) {
  const things = new T.Group()
  const blades = document.createElement('canvas')
  blades.width = 2048
  blades.height = 2048
  const names = blades.getContext('2d')
  names.font = 'bold 29px Arial'
  names.textAlign = 'center'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')
  c.fillStyle = '#ad1414'
  c.fillRect(0, 0, 256, 256)
  c.strokeStyle = 'white'
  c.lineWidth = 8
  c.beginPath()
  for (let i = 0; i < 8; i++) {
    const t = ((i + 0.5) * Math.PI) / 4
    c.lineTo(128 + Math.cos(t) * 130, 128 + Math.sin(t) * 130)
  }
  c.closePath()
  c.stroke()
  c.fillStyle = 'white'
  c.textAlign = 'center'
  c.font = 'bold 73px Arial'
  c.fillText('STOP', 128, 154, 206)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const shape = new T.CircleGeometry(0.445, 8, Math.PI / 8)
  const fronts = new T.InstancedMesh(
    shape,
    new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0x303030 }),
    stops.length,
  )
  const steel = new T.MeshStandardMaterial({ color: 0x959991 })
  const posts = new T.InstancedMesh(new T.BoxGeometry(0.064, 2.77, 0.061), steel, stops.length)
  const backs = new T.InstancedMesh(shape, steel, stops.length)
  const bladeGeo = new T.BufferGeometry()
  const nameMap = new T.CanvasTexture(blades)
  nameMap.colorSpace = T.SRGBColorSpace
  const plate = new T.MeshLambertMaterial({ map: nameMap, emissiveMap: nameMap, emissive: 0x393939 })
  const p = [],
    uv = [],
    indices = []
  stops.forEach(([x, z, a, street], i) => {
    const y = city.ground(x, z) - city.level
    const u = (i % 6) * 340,
      v = Math.floor(i / 6) * 48
    names.fillStyle = '#075544'
    names.fillRect(u, v, 340, 48)
    names.strokeStyle = '#eaf1e8'
    names.lineWidth = 2
    names.strokeRect(u + 3, v + 3, 334, 42)
    names.fillStyle = 'white'
    names.fillText(
      street.replace('Street', 'St').replace('Avenue', 'Ave').replace('North ', 'N ').replace('West ', 'W '),
      u + 170,
      v + 34,
      310,
    )
    const first = p.length / 3
    for (let j = 0; j < 4; j++) {
      const l = ((j % 2) - 0.5) * 1.75
      p.push(x + l * Math.cos(a), y + 2.56 + (j > 1 ? 0.255 : 0), z - l * Math.sin(a))
      uv.push((u + (j % 2) * 340) / 2048, 1 - (v + (j > 1 ? 0 : 48)) / 2048)
    }
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
    fronts.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(a)
        .setPosition(x + Math.sin(a) * 0.043, y + 2.08, z + Math.cos(a) * 0.043),
    )
    backs.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(a + Math.PI)
        .setPosition(x + Math.sin(a) * 0.034, y + 2.08, z + Math.cos(a) * 0.034),
    )
    posts.setMatrixAt(i, new T.Matrix4().makeTranslation(x, y + 1.32, z))
  })
  for (const m of [posts, fronts, backs]) {
    m.castShadow = true
    things.add(m)
  }
  bladeGeo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  bladeGeo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  bladeGeo.setIndex(indices)
  bladeGeo.computeVertexNormals()
  things.add(new T.Mesh(bladeGeo, plate))
  return {
    things,
    dispose() {
      things.removeFromParent()
      for (const m of [posts, fronts, backs]) m.dispose()
      plate.dispose()
      bladeGeo.dispose()
      nameMap.dispose()
      map.dispose()
      steel.dispose()
      shape.dispose()
      fronts.material.dispose()
      posts.geometry.dispose()
    },
  }
}
// Each carriageway has a shallow crown. Fade to grade at the mapped ramp
// handoffs so the planar street mesh does not need a second height correction.
function pavementHeight(city, s, l) {
  if (s <= highwayMin || s >= highwayMax) return 0
  let fade = Math.min(1, (s - highwayMin) / 75, (highwayMax - s) / 75)
  for (const gate of city.gates) fade = Math.min(fade, Math.max(0, (Math.abs(s - gate) - 283) / 83))
  if (fade === 0) return 0
  const x = Math.abs(l),
    crossfall = Math.max(0, Math.min((x - 1.85) / 3.7, (11.25 - x) / 5.7))
  const a = city.road.heading,
    i = Math.round(s / 5)
  const bank = Math.max(-0.014, Math.min(0.014, (a[i + 10] - a[i - 10]) * 0.52))
  return crossfall * fade * (0.061 - bank * Math.sign(l) * 2.5)
}
// Transverse sealant and patches belong to specific stretches, never to the
// repeating texture. A shared resurfacing age leaves whole sections intact.
function highwayWear(m, side, strip, vertex) {
  if (m % 15) return
  const older = rand(Math.floor((m + 73 * side) / 312) * 17 + side)
  let seed = m * 257 + side
  const pick = () => rand((seed += 13))
  if (older < 0.38 || pick() > 0.195 * older) return
  const a = m + 1.7 + 5.4 * pick(),
    lane = pick() < 0.73 ? 7.4 : 3.7,
    x = lane + (pick() < 0.5 ? -1 : 1) * (0.4 + 0.57 * pick())
  if (pick() < 0.34) {
    // Mill-and-fill cuts, ranging from a narrow wheel-path repair to almost
    // a whole lane. Keep outside the stripe and within this chunk.
    const b = a + 0.9 + 5.9 * pick(),
      w = 0.33 + 1.04 * pick(),
      center = lane + (x - lane) * (1.53 - w) * 0.8
    strip(
      7,
      a,
      b,
      side * (center - w),
      side * (center + w),
      side * (center - w + 0.1 * pick()),
      side * (center + w - 0.1 * pick()),
      0.005,
    )
    return
  }
  // Taper both ends. A short fork is occasionally left by an older split.
  function seam(start, at, dx, ds, width, branch) {
    const count = Math.ceil(Math.hypot(dx, ds) * 7),
      angle = Math.atan2(ds, dx),
      dsPerp = Math.cos(angle),
      dxPerp = -Math.sin(angle)
    let last,
      offset = 0
    for (let i = 0; i <= count; i++) {
      const t = i / count
      offset = offset * 0.72 + (pick() - 0.5) * 0.123
      const s = start + ds * t + dsPerp * offset,
        l = at + dx * t + dxPerp * offset
      if (l < 2.12 || l > 9.06 || s < m || s > m + 15) break
      const r = width * (0.62 + pick() * 0.49) * Math.min(1, 0.11 + 5 * Math.min(t, 1 - t))
      const pair = [-r, r].map((o) => [s + o * dsPerp, side * (l + o * dxPerp)])
      if (last) {
        for (const p of [last[0], last[1], pair[1], last[0], pair[1], pair[0]]) vertex(...p)
      }
      if (branch && i === Math.floor(count * 0.4)) {
        seam(s, l, dxPerp * 0.8 + dx * 0.24, dsPerp * 0.8 + ds * 0.24, width * 0.57, false)
      }
      last = pair
    }
  }
  const longitudinal = pick() < 0.4
  seam(
    a,
    x,
    longitudinal ? pick() * 0.36 - 0.18 : (lane > 5 ? -1 : 1) * (0.72 + pick() * 3.91),
    longitudinal ? 1.2 + pick() * 5 : pick() * 2.8 - 1.4,
    0.007 + pick() * 0.021,
    pick() < 0.38,
  )
}
// A single precision-stable frame makes the texture continuous at chunk and mesh boundaries.
function interstate(root, city, s, origin, kit) {
  const main = [[], [], []],
    paint = [[], [], []],
    road = city.road
  function strip(k, a, b, l, r, L = l, R = r, y = 0.016, Y = y) {
    const dst = k === 14 || k === 2 ? main : paint
    const start = road.point(a),
      end = road.point(b)
    function vertex(p, t, f, h) {
      const x = p.x + f * p.ca,
        z = p.z + f * p.sa
      dst[0].push(x - origin.x, p.y - origin.y + h + pavementHeight(city, t, f), z - origin.z)
      dst[1].push(x - city.x, z - city.z)
      dst[2].push(k, f, t)
    }
    vertex(start, a, l, y)
    vertex(start, a, r, y)
    vertex(end, b, R, Y)
    vertex(start, a, l, y)
    vertex(end, b, R, Y)
    vertex(end, b, L, Y)
  }
  for (let m = s; m < s + 150; m += 3) {
    const cuts = [-11.25, -5.55, -1.85, 1.85, 5.55, 11.25]
    for (let i = 1; i < cuts.length; i++) strip(14, m, m + 3, cuts[i - 1], cuts[i], cuts[i - 1], cuts[i], 0)
    let gate = null
    for (const [, q] of city.off) if (m >= q - 3 && m < q + 210) gate = [q, 1]
    for (const [, q] of city.on) if (m < q + 3 && m >= q - 262) gate = [q, -1]
    for (const side of [-1, 1]) {
      const x = side * 9.25
      if (!(side === 1 && gate)) {
        strip(4, m, m + 3, x - 0.08, x + 0.08)
        // Gravel feathers into the land beyond the two-metre hard shoulder.
        strip(2, m, m + 3, 11.24 * side, 12.43 * side, 11.24 * side, 12.43 * side, -0.016)
      } else {
        const [q, dir] = gate,
          t = (m + 1.5 - q) * dir
        const gore = q === 159650 ? 182 : q === 158490 ? 134 : q === 152210 ? 123 : 102
        if (t > gore) strip(4, m, m + 3, x - 0.088, x + 0.088)
        else if (m % 6 === 0) strip(4, m, m + 1.1, x - 0.095, x + 0.095)
        if (t > gore + 11 && m % 9 === 0 && t < gore + 60) {
          strip(4, m, m + 1.75, x + 0.12, x + 0.53, x + 1.24, x + 1.65)
        }
      }
      strip(5, m, m + 3, side * 1.85 - 0.075, side * 1.85 + 0.075)
      if (m % 12 === 0) strip(4, m, m + 3, x - side * 3.7 - 0.078, x - side * 3.7 + 0.078)
      if (m % 24 === 6)
        strip(
          11,
          m,
          m + 0.12,
          side * 5.55 - 0.066,
          side * 5.55 + 0.066,
          side * 5.55 - 0.066,
          side * 5.55 + 0.066,
          0.033,
        )
      highwayWear(m, side, strip, (station, left) => {
        const p = road.point(station, left)
        paint[0].push(
          p.x - origin.x,
          p.y - origin.y + 0.006 + pavementHeight(city, station, left),
          p.z - origin.z,
        )
        paint[1].push(p.x - city.x, p.z - city.z)
        paint[2].push(6, left, station)
      })
    }
  }
  geometry(root, ...main, kit.surface)
  geometry(root, ...paint, kit.overlay, 2)
}
export async function initPontiac(road, renderer, interstateOnly = false) {
  const [p, q] = await Promise.allSettled([loadSurface(renderer), roadPacks(interstateOnly)])
  if (q.status === 'rejected') {
    p.value?.dispose()
    throw q.reason
  }
  if (p.status === 'rejected') throw p.reason
  const city = configurePontiac(road)
  mapStops(city, q.value.controls)
  const kit = p.value,
    { grid, stops } = q.value
  const live = new Map(),
    signs = signKit(city, stops)
  const group = new T.Group()
  group.add(signs.things)
  const releaseBridges = addBridges(group, city, kit, grid)
  const land = createPasture(city, group, kit)
  let trees
  function remove(g) {
    g.removeFromParent()
    g.traverse((m) => {
      if (m.userData.single) m.geometry.dispose()
    })
  }
  city.gates = city.off.concat(city.on).map((g) => g[1])
  city.art = {
    height: (s, l) => pavementHeight(city, s, l),
    kit,
    underDeck,
    median: land.median,
    active(s) {
      return s >= highwayMin && s < highwayMax
    },
    build(root, s, origin) {
      interstate(root, city, s, origin, kit)
      boundary(root, city, land, s, origin)
    },
    update(scene, pivot, eco, w, atlas, free, time, station) {
      if (station < highwayMin - 1220 || station > highwayMax + 1220) {
        if (group.parent) {
          group.removeFromParent()
          for (const t of live.values()) remove(t.group)
          live.clear()
          land.clear()
          trees?.dispose()
          trees = null
        }
        return
      }
      if (!group.parent) scene.add(group)
      kit.update(w)
      const x = pivot.x - city.x,
        z = pivot.z - city.z
      group.position.set(-x, city.level - pivot.y, -z)
      land.update(x, z, eco, w, time, station < highwayMin - 155 || station > highwayMax + 155)
      trees ??= createTrees(city, group, land.ground)
      trees.update(x, z, eco, atlas)
      if (free) q.value.approach(x, z)
      const wanted = new Set()
      const X = Math.floor(x / 360),
        Z = Math.floor(z / 360)
      for (let i = X - 3; i <= X + 3; i++)
        for (let j = Z - 3; j <= Z + 3; j++) {
          const key = i * 1000 + j,
            src = grid.get(key)
          if (!src) continue
          const dist = Math.hypot(x - src.x, z - src.z)
          if (dist > (eco ? 560 : 725)) continue
          wanted.add(key)
          const old = live.get(key),
            detail = dist < (old?.detail ? 460 : 388)
          if (old && old.detail === detail) continue
          if (old) remove(old.group)
          const g = tile(src, city, kit, detail)
          group.add(g)
          live.set(key, { group: g, detail })
        }
      for (const [key, t] of live)
        if (!wanted.has(key)) {
          remove(t.group)
          live.delete(key)
        }
    },
    dispose() {
      signs.dispose()
      releaseBridges()
      trees?.dispose()
      land.dispose()
      q.value.dispose()
      remove(group)
      live.clear()
      grid.clear()
      kit.dispose()
    },
  }
}
