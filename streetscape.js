import * as T from 'three'
import { rand, clamp } from './road.js'

// The middle distance is built from a continuous atlas of windows and
// individual, stepped 3-D building envelopes. There are no flat skyline cards.
const pi = Math.PI
const materials = {
  trim: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  masonry: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  field: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  shadows: new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    color: 0x141519,
    opacity: 0.53,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }),
}
const palette = new Map()
function rgb(code) {
  if (!palette.has(code)) palette.set(code, new T.Color(code).toArray())
  return palette.get(code)
}
function canvas(size, paint, srgb = true) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  paint(c.getContext('2d'), size)
  const t = new T.CanvasTexture(c)
  if (srgb) t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 2
  return t
}
function init() {
  if (materials.masonry.map) return
  function windows(ctx, n, lights) {
    for (let i = 0; i < 4; i++) {
      const base = ['#afaba5', '#7491a5', '#dedad3', '#b27964'][i]
      const h = 32,
        w = [16, 12, 22, 16][i],
        x = (i * n) / 4
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, 0, n / 4, n)
      ctx.clip()
      ctx.fillStyle = lights ? '#000' : base
      ctx.fillRect(x, 0, n / 4, n)
      for (let y = 0; y < n; y += h) {
        const a = rand(y + i)
        if (!lights) {
          ctx.fillStyle = 'rgba(0,0,0,.26)'
          ctx.fillRect(x, y, n / 4, 3)
          ctx.fillStyle = 'rgba(255,255,255,.45)'
          ctx.fillRect(x, y + h - 1, n / 4, 1)
        }
        for (let j = 0; j < n / 4; j += w) {
          const b = rand(y * 103 + j + 421 * i),
            lit = b < 0.14 || a < 0.085
          const u = x + j + [2, 0.5, 3, 3][i],
            v = y + [6, 2, 3, 5][i]
          const ww = w - [4, 1, 4, 6][i],
            hh = h - [12, 4, 9, 13][i]
          ctx.fillStyle = lights
            ? lit
              ? b < 0.06
                ? '#e8ebff'
                : '#ffce86'
              : '#000'
            : ['#344552', '#608198', '#374959', '#3b363a'][i]
          ctx.fillRect(u, v, ww, hh)
          if (lights) continue
          ctx.fillStyle = 'rgba(193,211,228,' + (b * 0.28 + a * 0.15) + ')'
          ctx.fillRect(u + 1, v + 2, ww - 1, hh - 2)
          ctx.fillStyle = 'rgba(22,32,36,.53)'
          ctx.fillRect(u, v + 5, ww, 1.4)
          if (i === 2 || i === 3) ctx.fillRect(u + ww * 0.5, v, 1, hh)
          if (b > 0.67) {
            ctx.fillStyle = 'rgba(240,232,214,.38)'
            ctx.fillRect(u + 1, v + 1, ww - 2, b * hh * 0.58)
          }
        }
      }
      ctx.restore()
    }
  }
  // Reuse the same envelopes at long range. Scale only the fog
  // coordinate, keeping the geometry and its depth exactly the same.
  materials.roof = materials.trim.clone()
  for (const mat of [materials.masonry, materials.roof])
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <fog_vertex>',
        `
    #include <fog_vertex>
    #ifdef USE_FOG
      vFogDepth*=.34;
    #endif
    `,
      )
    }
  materials.masonry.map = canvas(1024, (x, n) => windows(x, n, false))
  materials.masonry.emissiveMap = canvas(1024, (x, n) => windows(x, n, true))
  materials.masonry.emissive.set(0xffe4c3)
  materials.masonry.emissiveIntensity = 0
  materials.shadows.map = canvas(128, (x, n) => {
    for (let j = 0; j < 22; j++) {
      x.fillStyle = 'rgba(255,255,255,.087)'
      x.beginPath()
      x.roundRect(j, j, n - j * 2, n - j * 2, 18 - j * 0.6)
      x.fill()
    }
  })
  // Row spacing is in world metres. Mipmaps blend the fine furrows at distance.
  materials.field.map = canvas(256, (x, n) => {
    x.fillStyle = '#aaa99b'
    x.fillRect(0, 0, n, n)
    for (let j = 0; j < n; j += 16) {
      x.fillStyle = '#64604b'
      x.fillRect(j, 0, 4, n)
      x.fillStyle = '#d2d4b1'
      x.fillRect(j + 5, 0, 5, n)
    }
    for (let j = 0; j < 9200; j++) {
      x.fillStyle = rand(j) < 0.51 ? 'rgba(255,244,188,.21)' : 'rgba(57,72,33,.25)'
      x.fillRect(rand(288 + j * 13) * n, rand(18 + j * 81) * n, 2, 5)
    }
  })
}
export function districtLight(night, snow) {
  materials.masonry.emissiveIntensity = night * 0.95
  materials.field.color.setScalar(1 + snow * 1.5)
}
const parked = [
  'silver-sedan-car',
  'compact-pickup-truck',
  'black-suv',
  'white-delivery-van',
  'red-sports-car',
]
const vehicleTints = [0xfffcf2, 0xfdfbf5, 0x899aa5, 0xa6a29a, 0xb79885, 0x75828b, 0xe7e0d6]
const walls = [0xfffef6, 0xf2eee9, 0xf1e1cd, 0xe1e3e0, 0xcacbd0, 0xd7c7bb, 0xe8dcd7]
const extras = [
  'red-fire-hydrant',
  'green-utility-box',
  'wheeled-trash-bin',
  'newspaper-vending-box',
  'steel-bike-rack',
  'metal-street-trash-can',
]
const cropPalette = [0xc5ba6a, 0x9db251, 0xb4b354, 0xdfba6e, 0x77973c, 0x897144, 0x91a451]
export function cropTone(m, side) {
  const n = Math.floor((m + side * 173) / 390)
  return rgb(cropPalette[Math.floor(rand(n * 71 + side * 43) * cropPalette.length)])
}
export function streetscape({
  root,
  Surface,
  loc,
  add,
  road,
  s,
  end,
  index,
  plan,
  blocked,
  relief,
  onSpan,
  overhead,
  grass,
  quality,
  skyOnly = false,
}) {
  init()
  const stone = new Surface(),
    shade = new Surface(),
    city = new Surface()
  const wirePts = []
  const top = (a, b, c, d, tint) => stone.panel(a, b, c, d, 0, 0, 1, 1, rgb(tint))
  function deck(m, x, l, w, h, col) {
    const H = typeof h === 'function' ? h : () => h
    const p = (a, b) => loc(a, b, H(a, b))
    top(
      p(m - l / 2, x - w / 2),
      p(m - l / 2, x + w / 2),
      p(m + l / 2, x + w / 2),
      p(m + l / 2, x - w / 2),
      col,
    )
  }
  function shadow(m, x, l, w, h) {
    shade.panel(
      loc(m - l / 2, x - w / 2, h),
      loc(m - l / 2, x + w / 2, h),
      loc(m + l / 2, x + w / 2, h),
      loc(m + l / 2, x - w / 2, h),
      0,
      0,
      1,
      1,
    )
  }
  // Batch structural posts, caps, rails and foundations by material.
  function beam(a, b, w, d, col) {
    const v = b.clone().sub(a)
    if (v.lengthSq() < 0.00001) return
    v.normalize()
    const x = new T.Vector3(Math.abs(v.y) > 0.94 ? 1 : 0, Math.abs(v.y) > 0.94 ? 0 : 1, 0)
    const z = x
      .clone()
      .cross(v)
      .normalize()
      .multiplyScalar(d * 0.5)
    x.crossVectors(v, z)
      .normalize()
      .multiplyScalar(w * 0.5)
    let last, first
    for (let i = 0; i < 4; i++) {
      const e = x
        .clone()
        .multiplyScalar(i === 0 || i === 3 ? -1 : 1)
        .addScaledVector(z, i < 2 ? -1 : 1)
      const next = [a.clone().add(e), b.clone().add(e)]
      if (last) top(...last, next[1], next[0], col)
      else first = next
      last = next
    }
    top(...last, first[1], first[0], col)
  }
  function skyline(zone) {
    const { core, urban, side, kind, r } = zone
    if (!urban && !(r.highway && zone.dense > 0.39) && kind !== 'industry') return
    for (let row = 0; row < (core ? 2 : 1); row++) {
      const n = row ? 2 : 3
      for (let i = 0; i < n; i++) {
        const k = index * 171 + side * 9643 + i * 17 + row * 103
        if (rand(k + 5) > (core ? 0.94 : urban ? 0.71 : 0.53)) continue
        const m = s + (150 * (i + 0.5)) / n + rand(k + 3) * 6
        const off = (row ? 123 : 66) + (r.highway ? 86 : 0) + rand(k + 6) * 14
        const a = road.at(m)
        if (Math.abs(a.curve) * off > 0.57 || overhead.some((t) => Math.abs(t - m) < 28)) continue
        const span = road.structures.find(([l, h]) => m >= l - 12 && m < h + 12)
        if (span && span[2] !== 'viaduct') continue
        const p = road.point(m, side * off)
        let clear = true
        for (let j = -270; j <= 270; j += 15) {
          const q = road.point(m + j)
          if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 38 * 38) {
            clear = false
            break
          }
        }
        if (!clear) continue
        const point = loc(m, side * off, -4 - (road.lift?.(m) || 0))
        const u = new T.Vector3(p.ca, 0, p.sa),
          v = new T.Vector3(-p.sa, 0, p.ca)
        const width = 21 + rand(k + 23) * 14,
          depth = 20 + rand(k + 21) * 15
        const floors = Math.floor(
          (core ? (row ? 14 : 7) : urban ? 3 : 2) +
            rand(k + 14) ** 1.8 * (core ? (row ? 39 : 21) : kind === 'midtown' ? 10 : 4),
        )
        const skin = Math.floor(rand(k + 9) * 4),
          tint = rgb(walls[Math.floor(rand(k + 10) * walls.length)])
        const P = (x, z, y) =>
          point
            .clone()
            .addScaledVector(u, x)
            .addScaledVector(v, z)
            .add(new T.Vector3(0, y, 0))
        function volume(w, d, y, h, wall) {
          let pts = [
            [-w, -d],
            [w, -d],
            [w, d],
            [-w, d],
          ].map(([x, z]) => [P(x * 0.5, z * 0.5, y), P(x * 0.5, z * 0.5, y + h)])
          for (let j = 0; j < 4; j++) {
            const [a, b] = pts[j],
              [c, e] = pts[(j + 1) % 4]
            if (wall) city.panel(a, c, e, b, skin * 0.25 + 0.001, 0, skin * 0.25 + 0.249, h / 105, tint)
            else top(a, c, e, b, 0x7e807f)
          }
          top(...pts.map((q) => q[1]), 0x696966)
        }
        const h = floors * 3.4 + 4
        const tier = floors > 10 && rand(k + 18) < 0.66
        const h1 = tier ? h - 3.4 * Math.ceil(floors * 0.31) : h
        volume(width, depth, 0, h1, true)
        volume(width + 0.5, depth + 0.5, h1, 0.57, false)
        if (tier) volume(width * 0.77, depth * 0.83, h1 + 0.5, h - h1, true)
        volume(width * 0.41, depth * 0.47, h, 2 + rand(k + 45) * 4, false)
        if (floors > 18 && rand(k + 64) < 0.44) beam(P(0, 0, h), P(0, 0, h + 17), 0.36, 0.36, 0x939997)
      }
    }
  }
  if (skyOnly) {
    for (const z of plan.sides) if (z.side !== 1 || !road.hub(s + 75, 105)) skyline(z)
    city.finish(root, materials.masonry)
    stone.finish(root, materials.roof)
    return
  }
  function car(m, x, k, angle, base = 0.06) {
    const j = Math.floor(rand(k + 13) * parked.length)
    add(
      parked[j],
      m,
      x,
      [4.64, 5.25, 4.91, 5.4, 4.52][j],
      angle,
      'foot',
      base,
      vehicleTints[Math.floor(rand(k + 44) * vehicleTints.length)],
    )
    const side = Math.abs(Math.sin(angle)) > 0.5
    shadow(m, x, side ? 3.1 : 5.8, side ? 5.8 : 3.1, base + 0.018)
  }
  for (const lot of plan.lots) {
    const { m, side, x, w, key, seed: k, type, zone: z, back } = lot
    const r = road.at(m),
      e = r.edge
    const home = type === 'homes' || type === 'edge' || type === 'farmhouse'
    const rural = type === 'barn' || type === 'silo' || type === 'farmhouse'
    const store = type === 'retail' || type === 'industry'
    const setback = x - w / 2
    const h = relief(m, side, x) + 0.09
    const slope = Math.abs(r.grade)
    const yaw = -side * (pi / 2 - (0.016 + rand(k + 25) * (rural ? 0.29 : home ? 0.13 : 0.073)))
    const width = w * (key === 'corner-cafe-building' || key === 'country-general-store' ? 0.71 : 1)
    const lift = store || home ? 0.9 + rand(k + 252) * 0.16 : 0.88 + rand(k + 184) * 0.26
    add(key, m, side * x, width, yaw, 'foot', h, walls[Math.floor(rand(k + 57) * walls.length)], lift)
    // Dark contact band and a recessed foundation in sloping streets.
    shadow(m, side * x, w * 1.34, w * 1.3, h + (z.urban && !r.highway ? 0.075 : 0.022))
    if (slope > 0.01 || rural) {
      const p = road.point(m),
        o = loc(m, x * side, h)
      let a = new T.Vector3(p.ca, 0, p.sa),
        b = new T.Vector3(-p.sa, 0, p.ca)
      const foot = (x, z) =>
        o
          .clone()
          .addScaledVector(a, x * width * 0.34)
          .addScaledVector(b, z * width * 0.39)
      let last = foot(-1, -1)
      for (let [dx, dz] of [
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ]) {
        let next = foot(dx, dz)
        const v = new T.Vector3(0, -1.6, 0)
        top(last, next, next.clone().add(v), last.clone().add(v), 0x77746b)
        last = next
      }
    }
    if (back || r.highway) continue
    if (home || rural) {
      if (type === 'silo') continue
      const driveway = m + (rand(k + 192) > 0.5 ? 1 : -1) * Math.min(w * 0.25, 5.7)
      const low = e + 1.9,
        high = x - w * 0.31
      deck(
        driveway,
        side * (low + high) * 0.5,
        rural ? 3.9 : 3.65,
        high - low,
        (_, l) => Math.max(0.045, relief(m, side, Math.abs(l)) + 0.06),
        rural ? 0xab9a7d : 0xb0ada1,
      )
      if (!rural) {
        deck(m - side * 2, (side * (e + 5.1 + setback)) / 2, 1.1, setback - e - 5.1, 0.045, 0xc8c4b7)
        if (rand(k + 61) > 0.61) car(driveway, side * (e + 8.1), k, (-side * pi) / 2, 0.065)
        if (rand(k + 270) < 0.48)
          add(
            'tree_small_02',
            m - 10,
            side * (e + 7.35),
            5.2 + rand(k + 190) * 3.5,
            rand(k + 145) * 5,
            'y',
            -0.24,
          )
        if (rand(k + 312) < 0.21)
          add('wheeled-trash-bin', driveway + 2.42, side * (e + 6.5), 1.03, (side * pi) / 2, 'y', -0.13)
        if (rand(k + 19) > 0.5)
          for (let i = 0; i < 4; i++)
            add(
              'shrub_02',
              m - 8 + i * 4.1,
              side * (x + w * 0.59),
              1.7 + rand(k + 169 + i),
              i * 1.6,
              'y',
              -0.31,
            )
        if (rand(k + 46) < 0.58) {
          const z = side * (e + 6.25)
          beam(loc(driveway - 2.35, z, -0.2), loc(driveway - 2.35, z, 1.07), 0.1, 0.1, 0x7e6048)
          beam(
            loc(driveway - 2.35, z - 0.29, 1.06),
            loc(driveway - 2.35, z + 0.29, 1.06),
            0.26,
            0.26,
            0x39474c,
          )
        }
        if (rand(k + 92) > 0.46) {
          for (let j = 0; j < 6; j++) {
            const q = m + 11.6,
              px = side * (e + 7.6 + j * 3)
            beam(loc(q, px, -0.23), loc(q, px, 1.08), 0.13, 0.13, 0x9d8666)
            if (j)
              for (let y of [0.33, 0.9]) beam(loc(q, px, y), loc(q, px - side * 3, y), 0.13, 0.09, 0xa78d6e)
          }
        }
      }
    } else if (store) {
      // A pair of drive aisles and marked bays separate shops from through traffic.
      const front = e + 6,
        back = setback + 1.6,
        center = (front + back) * 0.5
      deck(m, side * center, 40, back - front, 0.021, 0x5d5e5c)
      for (const direction of [-1, 1]) deck(m + 16 * direction, side * (e + 4.3), 5, 5, 0.035, 0x5d5e5c)
      for (let i = -4; i <= 4; i++) {
        deck(m + i * 3, side * (front + 3.5), 0.085, 5.2, 0.044, 0xe4e1c9)
        if (i < 4 && rand(k + i + 109) < 0.29 && quality !== 'Eco')
          car(m + i * 3 + 1.5, side * (front + 3.6), k + i * 51, pi * 0.5, 0.052)
      }
      if (rand(k + 125) > 0.5)
        add('green-utility-box', m + 13, side * (e + 5.85), 1.05, (-side * pi) / 2, 'y', -0.12)
    } else {
      deck(m, (side * (e + 5 + x)) / 2, Math.min(w * 1.18, 26), x - (e + 5), 0.023, 0xaca9a3)
      if (rand(k + 5) > 0.54) {
        const id = extras[[0, 3, 4, 5][Math.floor(rand(k + 19) * 4)]]
        add(
          id,
          m - 4,
          side * (e + 3.54),
          id === 'red-fire-hydrant' ? 0.8 : 1.13,
          (-side * pi) / 2,
          'y',
          0.094,
        )
      }
    }
  }
  for (const z of plan.sides) {
    const side = z.side
    if (side === 1 && road.hub(s + 75, 105)) continue
    skyline(z)
    if (z.urban && !z.r.highway) {
      // Street trees in sidewalk cutouts, spaced clear of crosswalks and doors.
      const rhythm = rand(Math.floor(index / 3) * 57 + side * 377)
      for (let j = 0; j < 5; j++) {
        const m = s + 9 + j * 30,
          k = index * 811 + side * 858 + j * 97
        const e = road.at(m).edge,
          off = side * (e + 3.5)
        if (blocked(m) || road.highway(m) || rand(k + 4) < 0.18 + rhythm * 0.4) continue
        deck(m, off, 1.85, 1.8, 0.102, 0x675942)
        shadow(m, off, 6.4, 5.8, 0.118)
        add('tree_small_02', m, off, 4.8 + rand(k + 79) * 2.75, rand(k + 9) * 6, 'y', 0.018)
        if (rand(k + 10) < 0.24) add('wooden-park-bench', m + 2.8, off, 1.72, (-side * pi) / 2, 'foot', 0.1)
      }
    }
    if (z.street && z.r.highway) {
      // Short roadside rails with breaks for turnouts and the bridge approach rails.
      for (let i = 0; i < 25; i++) {
        const m = s + i * 6
        if (onSpan(m, 69) || road.underpassAt(m, 10) || (blocked(m) && !road.underpassAt(m, 34))) continue
        const p = (q, h) => loc(q, side * (road.at(q).edge + 2.43), h)
        beam(p(m, -0.22), p(m, 0.71), 0.115, 0.128, 0x646d73)
        beam(p(m, 0.59), p(m + 6, 0.59), 0.245, 0.095, 0x9a9d9b)
      }
    }
    if (z.water) continue
    const field = z.farm
    if (field) {
      // Open post-and-wire fences with occasional windbreaks and entrances.
      const rail = rand(Math.floor((s + side * 300) / 600) * 45 + side * 71) < 0.55
      if (rail)
        for (let i = 0; i < 15; i++) {
          const m = s + i * 10,
            r = road.at(m)
          if (blocked(m) || blocked(m + 10) || plan.lots.some((l) => Math.abs(l.m - m) < 13)) continue
          const p = (m, y) => loc(m, side * (road.at(m).edge + 8), y)
          beam(p(m, -0.25), p(m, 1.03), 0.108, 0.108, 0x867159)
          for (let y of [0.25, 0.63, 0.93]) wirePts.push(p(m, y), p(m + 10, y))
        }
    }
    if (z.street && z.r.highway && !z.urban) {
      // Local frontage road, with an open grass buffer beside the freeway.
      for (let m = s; m < end; m += 6) {
        if (blocked(m) || onSpan(m, 20) || overhead.some((n) => Math.abs(m - n) < 30)) continue
        const x = side * (z.r.edge + 17)
        deck(m + 3, x, 6, 7.8, 0.02, 0x625f5e)
        if (m % 12 === 0) deck(m + 1.5, x, 3, 0.13, 0.036, 0xffc153)
      }
    }
  }
  // Utility lines follow the outside of the road in low-rise areas.
  const zone = plan.sides[1]
  if (!zone.r.highway && !zone.urban && !zone.water && (zone.street || zone.farm || zone.kind === 'edge')) {
    for (let m = s; m < end; m += 50) {
      if (blocked(m) || Math.abs(road.at(m).curve) > 0.006) continue
      const p = (t, l, y) => loc(t, road.at(t).edge + 6.65 + l, y)
      beam(p(m, 0, -0.3), p(m, 0, 9.62), 0.19, 0.18, 0x665142)
      beam(p(m, -1.53, 9), p(m, 1.53, 9), 0.18, 0.16, 0x665142)
      for (const x of [-1.32, 0, 1.32]) {
        beam(p(m, x, 9), p(m, x, 9.36), 0.13, 0.12, 0x59636a)
        if (blocked(m + 50) || Math.abs(road.at(m + 50).curve) > 0.006 || onSpan(m + 25, 25)) continue
        const a = p(m, x, 9.36),
          b = p(m + 50, x, 9.36)
        let last = a
        for (let j = 1; j <= 7; j++) {
          const point = a.clone().lerp(b, j / 7)
          point.y -= Math.sin((j * pi) / 7) * 0.91
          wirePts.push(last, point)
          last = point
        }
      }
    }
  }
  if (wirePts.length) {
    const lines = new T.LineSegments(new T.BufferGeometry().setFromPoints(wirePts), wireMaterial)
    lines.userData.single = true
    root.add(lines)
  }
  shade.finish(root, materials.shadows)
  stone.finish(root, materials.trim)
  city.finish(root, materials.masonry, true)
  grass.finish(root, materials.field)
}
const wireMaterial = new T.LineBasicMaterial({ color: 0x33373a, transparent: true, opacity: 0.64 })
