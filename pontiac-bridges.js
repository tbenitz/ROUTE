import * as T from 'three'

// Dimensions are inferred from the baked street edges, in the local I-55 frame.
// Station, skew (along highway per metre across), paint, [centre, half width]
// for each separate deck. The north junction has a single connected apron.
const spans = [
  [152838, -0.599, 0x4f706b, [[-1.97, 12.1]]],
  [156480, -0.623, 0x825846, [[-1.94, 8.98]]],
  [
    159060,
    0,
    0x597575,
    [
      [-6.68, 5.87],
      [7.41, 5.87],
    ],
  ],
]
export const underDeck = (m) => spans.some(([s]) => Math.abs(s - m) < 46)
const V = T.Vector3
const up = new V(0, 1, 0)
const grey = 0xe9e6df,
  greyEdge = 0xc3bfb4,
  stone = 0xada899
const zinc = 0xa2a8a8,
  dark = 0x373b38

// One indexed draw per material per crossing. Lighting, including shadows,
// follows the same sun and local coordinates as the lifted street surface.
class Batch {
  vertices = []
  uv = []
  colors = []
  faces = []
  quad(a, b, c, d, color, fade = 1) {
    const i = this.vertices.length / 3
    const tint = new T.Color(color)
    const w = a.distanceTo(b) / 3.15,
      h = a.distanceTo(d) / 3.15
    this.uv.push(0, 0, w, 0, w, h, 0, h)
    for (const v of [a, b, c, d]) {
      this.vertices.push(v.x, v.y, v.z)
      const k = v === a || v === b ? fade : 1
      this.colors.push(tint.r * k, tint.g * k, tint.b * k)
    }
    this.faces.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  beam(a, b, w, h, color) {
    const axis = b.clone().sub(a).normalize()
    const right = axis
      .clone()
      .cross(Math.abs(axis.y) > 0.99 ? new V(1, 0, 0) : up)
      .normalize()
    const lift = right
      .clone()
      .cross(axis)
      .multiplyScalar(h * 0.5)
    right.multiplyScalar(w * 0.5)
    const end = (p) => [
      p.clone().sub(right).sub(lift),
      p.clone().add(right).sub(lift),
      p.clone().add(right).add(lift),
      p.clone().sub(right).add(lift),
    ]
    const A = end(a),
      B = end(b)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      this.quad(A[i], B[i], B[j], A[j], color, i % 2 ? 0.8 : 1)
    }
    this.quad(...A, color)
    this.quad(...B.reverse(), color)
  }
  flush(parent, material) {
    if (!this.faces.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.faces)
    g.computeVertexNormals()
    const m = new T.Mesh(g, material)
    m.castShadow = m.receiveShadow = m.userData.single = true
    parent.add(m)
  }
}
function crossing(city, concrete, metal, [station, skew, enamel, decks]) {
  const r = city.road.point(station)
  // Across the highway, height above local grade, along the highway.
  const base = (x, y, z) => {
    const u = r.x - city.x + x * r.ca + z * r.sa,
      v = r.z - city.z + x * r.sa - z * r.ca
    return new V(u, city.ground(u, v) - city.level + y, v)
  }
  for (const [center, half] of decks) {
    const point = (x, y, z) => base(x, y, center + z + x * skew)
    const count = Math.ceil((2 * half) / 2.62)
    const col = Math.ceil((2 * half) / 5.2)
    // The cap and all vertical loads stay entirely within the centre median.
    concrete.beam(point(0, 4.77, -half + 0.18), point(0, 4.77, half - 0.18), 1.54, 0.91, greyEdge)
    for (let i = 0; i < col; i++) {
      const z = half * (((i + 0.5) * 2) / col - 1)
      concrete.beam(point(0, -1.8, z), point(0, 4.37, z), 1.1, 1.14, grey)
      concrete.beam(point(0, -0.55, z), point(0, 0.68, z), 1.57, 1.53, stone)
      concrete.beam(point(0, 4.05, z), point(0, 4.33, z), 1.45, 1.4, greyEdge)
    }
    // I-beams, bottom flange, seat pads, stiffeners and transverse diaphragms.
    for (let i = 0; i < count; i++) {
      const z = half * (((i + 0.5) * 2) / count - 1)
      metal.beam(point(-22, 5.98, z), point(22, 5.98, z), 0.21, 1.04, enamel)
      metal.beam(point(-22, 5.47, z), point(22, 5.47, z), 0.59, 0.107, enamel)
      metal.beam(point(-22, 6.32, z), point(22, 6.32, z), 0.53, 0.09, dark)
      for (const x of [-21.55, 0, 21.55]) metal.beam(point(x, 5.19, z), point(x, 5.44, z), 0.66, 0.57, dark)
      if (i === 0 || i === count - 1) {
        for (let j = -6; j <= 6; j++) {
          const x = j * 3.53
          metal.beam(point(x, 5.5, z), point(x, 6.36, z), 0.107, 0.52, enamel)
        }
      }
    }
    for (const x of [-21.6, -11, -0.48, 0.48, 11, 21.6])
      metal.beam(point(x, 5.96, -half + 1), point(x, 5.96, half - 1), 0.18, 0.48, enamel)
    // Composite slab soffit. Its top stays just below the joined pavement.
    const lo = half - 0.03
    concrete.quad(
      point(-22, 6.33, -lo),
      point(22, 6.33, -lo),
      point(22, 6.33, lo),
      point(-22, 6.33, lo),
      stone,
    )
    for (const sign of [-1, 1]) {
      const edge = sign * lo
      concrete.quad(
        point(-22, 6.33, edge),
        point(22, 6.33, edge),
        point(22, 6.62, edge),
        point(-22, 6.62, edge),
        greyEdge,
        0.47,
      )
      // Concrete abutments, panel seams, stepped wing walls and crash rails.
      const x = sign * 22
      concrete.beam(point(x, 1, -half), point(x, 1, half), 1.38, 8.41, greyEdge)
      concrete.beam(point(x, 4.88, -half - 0.28), point(x, 4.88, half + 0.28), 2.06, 0.69, stone)
      concrete.beam(
        point(x + sign * 0.47, 5.83, -half),
        point(x + sign * 0.47, 5.83, half),
        0.5,
        1.39,
        greyEdge,
      )
      for (let z = -half + 2.4; z < half; z += 2.4) {
        concrete.beam(point(x - sign * 0.693, -2, z), point(x - sign * 0.693, 4.58, z), 0.029, 0.039, stone)
      }
      for (const dir of [-1, 1]) {
        const z = dir * (half + 0.09)
        concrete.beam(point(x, 1.7, z), point(x + sign * 7, 1.67, z), 0.4, 8.84, greyEdge)
        concrete.beam(point(x, 6.15, z), point(x + sign * 7, 6.12, z), 0.47, 0.22, grey)
      }
    }
  }
  // A low median crash wall with tapered ends keeps the columns protected.
  const low = decks[0][0] - decks[0][1] - 1.5,
    high = decks.at(-1)[0] + decks.at(-1)[1] + 1.5
  for (const side of [-1, 1]) {
    // Galvanized W-beam, flared out beyond the shoulder at either end.
    // Set the run length to the actual skew of the structure, with a
    // longer lead-in on the side exposed to approaching traffic.
    const reach = Math.ceil((high - low + 51) / 1.95)
    const edge = side * 13.12
    const start = (side === 1 ? low : -high) - 37 + 13.12 * skew
    const guard = (i, h, l = 0) => {
      const flare = 0.045 * Math.max(0, 6 - i, 6 + i - reach) ** 2
      return base(edge + side * (l + flare), h, side * (start + i * 1.95))
    }
    const profile = [
      [0.47, 0],
      [0.54, -0.079],
      [0.61, -0.013],
      [0.69, -0.079],
      [0.76, 0],
    ]
    const sheets = (i) => profile.map(([h, x]) => guard(i, h, x))
    let prev = sheets(0)
    for (let i = 0; i <= reach; i++) {
      metal.beam(guard(i, -1.55, 0.092), guard(i, 0.741, 0.092), 0.14, 0.145, 0x5b5449)
      if (i % 4 === 2) metal.beam(guard(i, 0.74, 0.061), guard(i, 0.89, 0.061), 0.063, 0.089, 0xfff9d0)
      if (!i) continue
      const row = sheets(i)
      for (let j = 1; j < row.length; j++) {
        metal.quad(prev[j - 1], row[j - 1], row[j], prev[j], j % 2 === 1 ? 0x818789 : 0xb4bab9)
      }
      prev = row
    }
    metal.beam(guard(-0.11, 0.61), guard(0.26, 0.61), 0.33, 0.4, zinc)
    metal.beam(guard(-0.13, 0.61), guard(-0.1, 0.61), 0.3, 0.35, 0xf1bc43)
    concrete.beam(base(side * 0.72, 0.48, low), base(side * 0.72, 0.48, high), 0.38, 0.94, greyEdge)
    for (const [start, sign] of [
      [low, -1],
      [high, 1],
    ]) {
      concrete.beam(
        base(side * 0.72, 0.48, start),
        base(side * 0.21, 0.26, start + sign * 8),
        0.38,
        0.94,
        greyEdge,
      )
      for (let i = 1; i < 8; i += 2)
        metal.beam(
          base(side * (0.92 - i * 0.064), 0.47, start + sign * i),
          base(side * (0.92 - i * 0.064), 0.63, start + sign * i),
          0.038,
          0.18,
          0xffbd43,
        )
    }
  }
}

// Return parapets and grade-separated embankments follow the actual elevated
// links, including their curved approaches. Clip fill out of the entire span.
function approach(city, e, r, concrete, metal, soil) {
  const x = e.x,
    z = e.z,
    dx = e.dx / e.len,
    dz = e.dz / e.len
  const off = (t, l, y) => {
    const u = x + t * e.dx - dz * l,
      v = z + t * e.dz + dx * l
    return new V(u, city.ground(u, v) - city.level + y, v)
  }
  const height = (t) => e.h + e.dh * t
  const deck = (t, l, y) => off(t, l, height(t) + y)
  const across = (p) => (!r ? 300 : (p.x + city.x - r.x) * r.ca + (p.z + city.z - r.z) * r.sa)
  const mid = Math.abs(across(deck(0.5, 0, 0)))
  for (const side of [-1, 1]) {
    const w = side * e.width,
      c = side * (e.width + 1.93)
    if (r && height(0.5) > 0.52) {
      if (mid < 68) {
        concrete.beam(deck(0, w, 0.22), deck(1, w, 0.22), 0.34, 0.77, grey)
        concrete.beam(deck(0, w, 0.077), deck(1, w, 0.077), 0.51, 0.29, greyEdge)
        metal.beam(deck(0, w, 0.79), deck(1, w, 0.79), 0.156, 0.135, zinc)
      } else {
        metal.beam(deck(0, w, 0.56), deck(1, w, 0.56), 0.12, 0.23, zinc)
        metal.beam(deck(0, w, 0.68), deck(1, w, 0.68), 0.17, 0.058, 0xc6c8c3)
      }
      const n = Math.ceil(e.len / 2.4)
      for (let j = 0; j < n; j++) {
        const t = j / n
        metal.beam(
          deck(t, w, mid < 68 ? 0.55 : -0.2),
          deck(t, w, mid < 68 ? 0.8 : 0.66),
          0.095,
          0.103,
          mid < 68 ? zinc : dark,
        )
        if (j === 0)
          metal.beam(
            deck(t, w - side * 0.092, 0.703),
            deck(t, w - side * 0.092, 0.82),
            0.051,
            0.1,
            side > 0 ? 0xfff9d9 : 0xe7b648,
          )
      }
    }
    // Exit 201 shares a narrow centre apron. A second shoulder would protrude
    // through the pavement of the opposing carriageway along the approach.
    if (side < 0 && e.one && e.name === 'North 1500 East Road') continue
    // Shoulder apron with concrete fascia just below the paved edge.
    concrete.quad(
      deck(0, c, -0.38),
      deck(1, c, -0.38),
      deck(1, c, -0.039),
      deck(0, c, -0.039),
      greyEdge,
      0.55,
    )
    // Trim each approach against the bridge abutment even at a skew crossing.
    const A = across(deck(0, c, 0)),
      B = across(deck(1, c, 0))
    if (Math.max(Math.abs(A), Math.abs(B)) < 22) continue
    const cut = (Math.sign(Math.abs(A) > Math.abs(B) ? A : B) * 22 - A) / (B - A || 0.001)
    const a = Math.abs(A) < 22 ? cut : 0,
      b = Math.abs(B) < 22 ? cut : 1
    const slope = (t, k) => {
      const h = height(t)
      const v = off(t, c + side * k * (1.2 + 1.61 * h), h * (1 - k) - 0.23 - k * 2.91)
      const d = across(v)
      if (Math.abs(d) < 22) {
        const f = Math.sign(d) * 22 - d
        v.x += f * r.ca
        v.z += f * r.sa
      }
      return v
    }
    soil.quad(slope(a, 0), slope(b, 0), slope(b, 0.55), slope(a, 0.55), 0xdfecbd, 0.76)
    soil.quad(slope(a, 0.55), slope(b, 0.55), slope(b, 1), slope(a, 1), 0xdce4bc)
    // Road stubs end in retained fill, never a suspended sheet.
    for (const [node, t, dir] of [
      [e.a, 0, -1],
      [e.b, 1, 1],
    ]) {
      if (height(t) < 0.25 || city.neighbors[node].length > 1) continue
      const end = (l, h) => off(t + (dir * 1.98) / e.len, l, h)
      concrete.quad(end(0, -3), end(c, -3), end(c, height(t) - 0.06), end(0, height(t) - 0.06), stone, 0.55)
      concrete.quad(off(t, c, -3), end(c, -3), end(c, height(t) - 0.06), deck(t, c, -0.1), stone, 0.55)
    }
  }
}
// Soft occlusion under the deck supplements dynamic daylight shadows. Feed
// alpha per vertex for the shoulder fade and the penumbra at each end.
function deckShade(group, city, material, [station, skew, , decks]) {
  const pos = [],
    tint = [],
    index = []
  const left = decks[0][0] - decks[0][1],
    right = decks.at(-1)[0] + decks.at(-1)[1]
  const cuts = [-13, -11.1, -5.55, -1.86, 1.86, 5.55, 11.1, 13]
  const rows = [
    [left - 2.5, 0],
    [left + 0.2, 0.12],
    [left + 3, 0.29],
    [right - 3, 0.29],
    [right - 0.2, 0.12],
    [right + 2.5, 0],
  ]
  rows.forEach(([dz, a], i) => {
    cuts.forEach((x, j) => {
      const v = city.road.point(station + x * skew + dz, x)
      const n = pos.length / 3
      const crown = Math.abs(x) === 5.55 ? 0.095 : 0.044
      pos.push(v.x - city.x, v.y - city.level + crown, v.z - city.z)
      tint.push(0.003, 0.006, 0.015, Math.abs(x) > 12 ? 0 : a)
      if (i && j) index.push(n - 1, n, n - cuts.length, n - 1, n - cuts.length, n - 1 - cuts.length)
    })
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 4))
  g.setIndex(index)
  const shade = new T.Mesh(g, material)
  shade.userData.single = true
  shade.renderOrder = 4
  group.add(shade)
}
export function addBridges(group, city, kit) {
  const opts = { vertexColors: true, side: T.DoubleSide }
  const concreteMaterial = new T.MeshLambertMaterial({ ...opts, map: kit.concrete ?? null })
  // Desaturate the ochre in the brushed-concrete scan for structural castings.
  concreteMaterial.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #ifdef USE_MAP
      vec3 cement = texture2D(map,vMapUv).rgb;
      diffuseColor.rgb *= mix(vec3(dot(cement,vec3(.38,.48,.14))),cement,.11)*3.42;
      #endif
    `,
    )
  }
  const shadeMat = new T.MeshBasicMaterial({
    ...opts,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
  })
  const metalMaterial = new T.MeshLambertMaterial(opts)
  const fillMaterial = new T.MeshLambertMaterial({ ...opts, map: kit.grass ?? null })
  const buckets = new Map()
  const bucket = (k) => {
    if (!buckets.has(k)) buckets.set(k, [new Batch(), new Batch(), new Batch()])
    return buckets.get(k)
  }
  for (const span of spans) {
    const [concrete, metal] = bucket(span[0])
    crossing(city, concrete, metal, span)
    deckShade(group, city, shadeMat, span)
  }
  const frames = spans.map(([s]) => city.road.point(s))
  for (const e of city.edges) {
    if (Math.max(e.h, e.h + e.dh) < 0.04 || e.len < 0.02) continue
    let nearest = Infinity,
      idx
    for (const [i, f] of frames.entries()) {
      const d = Math.hypot(f.x - city.x - e.x, f.z - city.z - e.z)
      if (d < nearest) {
        idx = i
        nearest = d
      }
    }
    const k = nearest < 265 ? spans[idx][0] : Math.floor(e.z / 450)
    approach(city, e, nearest < 265 ? frames[idx] : null, ...bucket(k))
  }
  for (const [concrete, metal, soil] of buckets.values()) {
    concrete.flush(group, concreteMaterial)
    metal.flush(group, metalMaterial)
    soil.flush(group, fillMaterial)
  }
  return () => {
    concreteMaterial.dispose()
    metalMaterial.dispose()
    fillMaterial.dispose()
    shadeMat.dispose()
  }
}
