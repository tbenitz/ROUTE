import * as T from 'three'
import { rand, clamp } from './road.js'
const pi = Math.PI
const smallSign = new T.PlaneGeometry()
const girder = new T.MeshLambertMaterial({ color: 0x506b69, side: T.DoubleSide })
const oxblood = new T.MeshLambertMaterial({ color: 0x803e31, side: T.DoubleSide })
const galvanized = new T.MeshLambertMaterial({ color: 0x878e95, side: T.DoubleSide })
const shade = new T.MeshBasicMaterial({
  color: 0x121520,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  side: T.DoubleSide,
})
const roadbed = new T.MeshLambertMaterial({ color: 0x454548, side: T.DoubleSide })
const fleck = new T.MeshLambertMaterial({ color: 0xd8d7cc, side: T.DoubleSide })
const up = new T.Vector3(0, 1, 0)
const east = new T.Vector3(1, 0, 0)
// Every beam of a material shares a buffer in this 150 m section.
function beam(out, a, b, width, depth = width) {
  const axis = b.clone().sub(a).normalize()
  const across = new T.Vector3().crossVectors(axis, Math.abs(axis.y) > 0.99 ? east : up).normalize()
  const vertical = new T.Vector3().crossVectors(across, axis).multiplyScalar(depth * 0.5)
  across.multiplyScalar(width * 0.5)
  const quad = (p) => [
    p.clone().sub(across).sub(vertical),
    p.clone().add(across).sub(vertical),
    p.clone().add(across).add(vertical),
    p.clone().sub(across).add(vertical),
  ]
  const A = quad(a),
    B = quad(b)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    out.panel(A[i], A[j], B[j], B[i], 0, 0, 1, 1)
  }
  out.panel(A[3], A[2], A[1], A[0], 0, 0, 1, 1)
  out.panel(B[0], B[1], B[2], B[3], 0, 0, 1, 1)
}
// A cross street passes over the player's highway. The supports and batter
// walls are kept clear of both shoulders, even on curves and lane tapers.
function flyover(
  road,
  m,
  local,
  { cement, steelwork, metal, deck, stripe, shadow, white, root, mesh, signMaterial, crossTraffic },
) {
  const pt = road.point(m)
  const skew = (rand(m * 17) - 0.5) * 0.4
  const P = (x, y, z = 0) => {
    const p = local(pt, x, y)
    p.x += (z + x * skew) * pt.sa
    p.z -= (z + x * skew) * pt.ca
    return p
  }
  const half = 4.8 + rand(m * 0.59) * 2.8,
    h = 7.65 + rand(m * 3) * 1.65
  const edge = Math.max(road.at(m - 15).edge, road.at(m).edge, road.at(m + 15).edge) + 5.8
  const beamColor = rand(m * 2.7) > 0.3 ? steelwork : metal
  const Y = (x) => h - clamp((Math.abs(x) - edge - 12) / (161 - edge - 12)) * h
  crossTraffic?.(m, 138, (x, dir) => P(x, Y(x) + 0.09, -dir * 2.12))
  // Sweep exact cross sections instead of tilting independent boxes.
  // The vertical joint plane stays identical at the crest and both toes,
  // including when the deck crosses the interstate on a skew.
  const spans = [-161, -83, -edge - 12, edge + 12, 83, 161]
  function sweep(surface, z, width, bottom, top) {
    const ring = (x) => {
      const a = z - width * 0.5,
        b = z + width * 0.5,
        h = Y(x)
      return [P(x, h + bottom, a), P(x, h + bottom, b), P(x, h + top, b), P(x, h + top, a)]
    }
    let prev = ring(spans[0])
    surface.panel(...prev, 0, 0, 1, 1)
    for (let j = 1; j < spans.length; j++) {
      const next = ring(spans[j])
      for (let k = 0; k < 4; k++) {
        const l = (k + 1) % 4
        const length = prev[k].distanceTo(next[k])
        surface.panel(prev[k], next[k], next[l], prev[l], 0, 0, length / 3, prev[k].distanceTo(prev[l]) / 3)
      }
      prev = next
    }
    surface.panel(...prev.reverse(), 0, 0, 1, 1)
  }
  sweep(cement, 0, half * 2, -0.48, 0.04)
  sweep(deck, 0, half * 2 - 0.4, 0.0175, 0.0825)
  sweep(stripe, 0, 0.15, 0.077, 0.115)
  for (const side of [-1, 1]) {
    const front = side * (half - 0.21)
    sweep(cement, front, 0.44, 0.025, 0.935)
    sweep(beamColor, front, 0.18, 0.914, 1.035)
    for (const l of [0.36, 0.89]) {
      const u = side * half * l
      sweep(beamColor, u, 0.28, -1.48, -0.44)
      sweep(beamColor, u, 0.58, -1.5225, -1.4175)
    }
    // Return the last span to land with an abutment and tapered wing
    // walls. Extend below the lowest roadside grade to anchor both ends.
    const start = side * 110,
      end = side * 161
    const edgePoint = (x, z) => P(x, Y(x) - 0.31, z)
    for (const z of [-half, half])
      cement.panel(P(start, -11, z), P(end, -11, z), edgePoint(end, z), edgePoint(start, z), 0, 0, 15, 3)
    for (const x of [start, end])
      cement.panel(P(x, -11, -half), P(x, -11, half), edgePoint(x, half), edgePoint(x, -half), 0, 0, 4, 3)
  }
  for (let side of [-1, 1]) {
    const x = side * edge
    for (let z of [-0.58 * half, 0.58 * half]) {
      shadow.panel(
        P(x - 1.83, 0.09, z - 1.85),
        P(x + 1.83, 0.09, z - 1.85),
        P(x + 1.83, 0.09, z + 1.85),
        P(x - 1.83, 0.09, z + 1.85),
        0,
        0,
        1,
        1,
      )
    }
    for (let z of [-0.58 * half, 0.58 * half]) {
      beam(cement, P(x, -5, z), P(x, h - 2.3, z), 1.07, 1.37)
      beam(cement, P(x, -0.15, z), P(x, 0.68, z), 1.88, 1.84)
      beam(cement, P(x, h - 2.88, z), P(x, h - 2.3, z), 1.75, 1.75)
    }
    beam(cement, P(x, h - 1.94, -half), P(x, h - 1.94, half), 1.72, 0.94)
    for (let off of [42, 76, 110]) {
      const xx = side * off
      beam(cement, P(xx, -11), P(xx, Y(xx) - 1.78), 3.9, 1.7)
      beam(cement, P(xx, Y(xx) - 1.89, -half), P(xx, Y(xx) - 1.89, half), 1.95, 0.87)
    }
    for (let off of [12, 48, 86]) {
      const xx = side * off,
        y = Y(xx),
        z = -half + 0.52
      beam(metal, P(xx, y + 0.7, z), P(xx, y + 6.1, z), 0.12)
      beam(metal, P(xx, y + 6.1, z), P(xx, y + 6.37, z + 1.62), 0.11)
      beam(white, P(xx, y + 6.32, z + 1.35), P(xx, y + 6.32, z + 2), 0.28, 0.105)
    }
  }
  // Stay outside the road envelope. Signs use the same reference-counted
  // material cache as the rest of the highway, and are released with it.
  const name = road.streetNames[m]
  const z = -half - 0.15
  if (name && signMaterial) {
    const material = signMaterial(name, '', '#116048')
    material.userData.refs++
    const pos = road.at(m).edge * 0.58
    const width = clamp(0.53 * name.length + 1.46, 4.1, 8.6)
    mesh(root, smallSign, material, P(pos, h + 0.045, z - 0.1), width, 1.51, 1, -pt.a + Math.atan(skew))
    for (let k of [-1, 1]) {
      const x = pos + k * width * 0.39
      beam(metal, P(x, h - 0.81, z), P(x, h + 0.85, z), 0.17)
    }
  }
  if (road.near(m).urban > 0.28 || rand(m) > 0.57) {
    // Safety rails above the parapet
    for (let y of [1.44, 1.95]) {
      beam(steelwork, P(-edge - 12, h + y, z + 0.29), P(edge + 12, h + y, z + 0.29), 0.113)
    }
    for (let i = -7; i <= 7; i++) {
      const x = ((edge + 12) * i) / 7
      beam(steelwork, P(x, h + 0.77, z + 0.29), P(x, h + 1.99, z + 0.29), 0.124)
    }
  }
  for (let j = 0; j < 4; j++) {
    const x = (j / 3 - 0.5) * (edge * 1.56)
    beam(white, P(x - 0.34, h - 1.54, -1), P(x + 0.34, h - 1.54, -1), 0.19, 0.055)
  }
  // Contact shade follows all four corners of the road, including uphill sections.
  for (let t = -half; t < half; t += 1.5) {
    const S = (x, f) => local(road.point(m + f + x * skew), x, 0.066)
    shadow.panel(S(-edge, t), S(edge, t), S(edge, t + 1.5), S(-edge, t + 1.5), 0, 0, 1, 1)
  }
}
// Elevation changes with the road, so a long steel span can be streamed
// one frame at a time without snapping cable ends between chunks.
function steelSpan(road, from, to, s, end, local, { cement, steelwork, metal, red, white }) {
  const type = road.bridgeTypes[from]
  if (!type) return
  const length = to - from
  let width = 0
  for (let k = from; k < to + 45; k += 45) width = Math.max(width, road.at(k).edge + 3.52)
  const P = (d, k, h, dx = 0) => local(road.point(d), k * (width + dx), h)
  if (type === 16) {
    // Movable river crossings have paired operating houses, gates and lights.
    if (length > 320) return
    for (let [d, k] of [
      [from + 9, -1],
      [to - 9, 1],
    ]) {
      if (d < s || d >= end) continue
      beam(cement, P(d, k, -10, 1.9), P(d, k, 3.08, 1.9), 4.8, 4.4)
      beam(red, P(d - 2.34, k, 2.8, 1.9), P(d + 2.34, k, 2.8, 1.9), 5.05, 0.27)
      beam(metal, P(d - 1.8, k, 4, 1.9), P(d + 1.8, k, 4, 1.9), 3.79, 1.83)
      for (let dx of [0.08, 1.9, 3.72])
        for (let u of [-1.73, 1.73]) beam(cement, P(d + u, k, 3.02, dx), P(d + u, k, 5.05, dx), 0.19)
      beam(red, P(d - 2.5, k, 5, 1.9), P(d + 2.5, k, 5, 1.9), 4.9, 0.42)
      beam(white, P(d, k, 5.31, 1.9), P(d, k, 5.64, 1.9), 0.36)
      for (let sign of [-1, 1]) {
        beam(red, P(d, sign, 0.1, -0.35), P(d, sign, 5.86, -0.35), 0.13)
        beam(white, P(d, sign, 5.87, -0.35), P(d, sign, 6.12, -0.35), 0.26)
      }
    }
    return
  }
  const suspend = type === 13 || type === 14
  const extent = Math.min(length * 0.91, suspend ? 2230 : type === 12 ? 415 : 475)
  const start = (from + to - extent) / 2
  const steps = Math.max(10, 2 * Math.round(extent / (suspend ? 29 : 18)))
  const spacing = extent / steps
  const height = suspend
    ? Math.min(132, extent * 0.127)
    : type === 12
      ? Math.min(45, extent * 0.176)
      : Math.min(14.2, extent * 0.124)
  const tower = Math.round(steps * 0.205)
  const crown = (j) => {
    const t = j / steps
    if (suspend) {
      const x = Math.min(j, steps - j)
      return x < tower
        ? 1.7 + ((height - 1.7) * x) / tower
        : height * (0.22 + 0.78 * ((x - steps / 2) / (tower - steps / 2)) ** 2)
    }
    return type === 12 ? 1.22 + height * 4 * t * (1 - t) : height * (0.88 + 0.12 * Math.sin(t * pi))
  }
  for (let i = 0; i < steps; i++) {
    const a = start + i * spacing,
      b = a + spacing
    if (a < s || a >= end) continue
    const A = crown(i),
      B = crown(i + 1)
    const frame = type === 10 ? steelwork : cement
    for (let k of [-1, 1]) {
      beam(frame, P(a, k, A), P(b, k, B), suspend ? 0.64 : 0.82, suspend ? 0.64 : 1.06)
      if (suspend && (i === tower || i === steps - tower)) {
        beam(cement, P(a, k, -11), P(a, k, A + 3), 3.7, 5.7)
        beam(steelwork, P(a, k, A + 3), P(a, k, A + 4), 4.05, 6)
        beam(white, P(a, k, A + 4), P(a, k, A + 4.5), 0.74)
        if (k === 1)
          for (let h of [0.35, 0.65, 0.88]) {
            beam(cement, P(a, -1, A * h), P(a, 1, A * h), 3.3, 2.95)
            beam(cement, P(a, -1, A * h - 7), P(a, 0, A * h), 1.5, 1.15)
            beam(cement, P(a, 1, A * h - 7), P(a, 0, A * h), 1.5, 1.15)
          }
      } else if (A > 2) beam(frame, P(a, k, -0.59), P(a, k, A), suspend ? 0.117 : type === 12 ? 0.16 : 0.43)
      if (type === 10) beam(steelwork, P(a, k, i % 2 ? A : 0.9), P(b, k, i % 2 ? 0.9 : B), 0.4, 0.53)
    }
    if (!suspend && A > 7.5 && B > 7.5) {
      beam(frame, P(a, -1, A), P(a, 1, A), 0.59, 0.58)
      if (type === 10 || i % 2 === 0) for (let k of [-1, 1]) beam(frame, P(a, k, A), P(b, -k, B), 0.26, 0.29)
    }
  }
}
// Sweep the lining, barriers and deck along the same cross sections as the
// pavement. Each material is submitted once per chunk, including the lights.
const lining = new T.MeshBasicMaterial({ color: 0xa3a19b, side: T.DoubleSide })
const arch = new T.MeshLambertMaterial({ color: 0x50555c, emissive: 0x1c1813, side: T.DoubleSide })
const concrete = new T.MeshLambertMaterial({ color: 0x8e8f8d, side: T.DoubleSide })
const beacon = new T.MeshBasicMaterial({ color: 0xffc469, side: T.DoubleSide, toneMapped: false })
const led = new T.MeshBasicMaterial({ color: 0xfff6df, side: T.DoubleSide, toneMapped: false })
function buildLining() {
  if (lining.map) return
  // A light cast-concrete surface with subtle form joints and aggregate.
  const n = 256
  const aggregate = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4
      const fleck = rand(x + y * 37)
      const v =
        193 +
        (fleck - 0.5) * 47 +
        (rand(x * 17) - 0.5) * 11 +
        Math.cos(x * 0.27 + y * 0.012) * 5 -
        (x < 2 || y < 2 ? 25 : 0) -
        (fleck < 0.025 ? 37 : 0)
      aggregate.set([v + 5, v + 3, v, 255], i)
    }
  const aggregateMap = new T.DataTexture(aggregate, n, n)
  aggregateMap.wrapS = aggregateMap.wrapT = T.RepeatWrapping
  aggregateMap.colorSpace = T.SRGBColorSpace
  aggregateMap.generateMipmaps = true
  aggregateMap.minFilter = T.LinearMipmapLinearFilter
  aggregateMap.needsUpdate = true
  concrete.map = aggregateMap
  concrete.color.set(0xc7c7c7)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const x = canvas.getContext('2d')
  for (let y = 0; y < 256; y += 12)
    for (let u = 0; u < 512; u += 32) {
      let k = 141 + Math.floor(rand(u + y * 8) * 19)
      x.fillStyle = 'rgb(' + k + ',' + k + ',' + (k - 7) + ')'
      x.fillRect(u, y, 31.4, 11.4)
    }
  x.fillStyle = '#445b5f'
  x.fillRect(0, 152, 512, 26)
  x.fillStyle = '#cf7a2c'
  x.fillRect(0, 152, 512, 5)
  let g = x.createRadialGradient(256, 12, 0, 256, 18, 255)
  g.addColorStop(0, 'rgba(255,240,197,.9)')
  g.addColorStop(0.54, 'rgba(48,42,35,.18)')
  g.addColorStop(1, 'rgba(15,17,19,.66)')
  x.fillStyle = g
  x.fillRect(0, 0, 512, 256)
  const tex = (lining.map = new T.CanvasTexture(canvas))
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
}
export function construction(
  root,
  road,
  local,
  spans,
  s,
  end,
  { Surface, mesh, grassMap, water, dark, signMaterial, crossTraffic },
) {
  const overhead = road.overpasses.filter((k) => k >= s && k < end)
  if (!spans.length && !overhead.length) return
  buildLining()
  const cement = new Surface(),
    tiles = new Surface(),
    vault = new Surface(),
    white = new Surface(),
    amber = new Surface(),
    metal = new Surface(),
    river = new Surface(),
    cliff = new Surface(),
    seam = new Surface(),
    deck = new Surface(),
    steelwork = new Surface(),
    shadow = new Surface(),
    red = new Surface(),
    stripe = new Surface(),
    ground = new Surface()
  const channels = {
    root,
    mesh,
    signMaterial,
    crossTraffic,
    cement,
    steelwork,
    metal,
    deck,
    stripe,
    shadow,
    white,
    red,
  }
  for (const k of overhead) flyover(road, k, local, channels)
  // Carry the outer safety rail along the embankment to each abutment.
  // Test chainage on the global three-metre grid so adjacent chunks meet.
  for (let m = s; m < end; m += 3) {
    const mid = m + 1.5
    if (road.structureAt(mid, 1.499)) continue
    const close = road.structureAt(mid, 51)
    const atPass = road.underpassAt(mid, 21)
    if (!close && !atPass) continue
    if (road.stops.some((stop) => Math.abs(mid - stop.s) < (stop.type === 'service' ? 36 : 11))) continue
    const a = road.point(m),
      b = road.point(m + 3)
    const left = road.at(m).edge + 3.05,
      right = road.at(m + 3).edge + 3.05
    for (let k of [-1, 1]) {
      const A = (x, y) => local(a, k * (left + x), y)
      const B = (x, y) => local(b, k * (right + x), y)
      {
        for (let j = 0; j < 2; j++) {
          const y = 0.42 + j * 0.165
          metal.panel(A(0.09, y), B(0.09, y), B(-0.038, y + 0.082), A(-0.038, y + 0.082), 0, 0, 1, 1)
          metal.panel(
            A(-0.038, y + 0.082),
            B(-0.038, y + 0.082),
            B(0.09, y + 0.165),
            A(0.09, y + 0.165),
            0,
            0,
            1,
            1,
          )
        }
        beam(steelwork, A(0.127, -0.22), A(0.127, 0.78), 0.109, 0.14)
        if (m % 12 === 0) beam(k > 0 ? white : amber, A(0.108, 0.786), A(0.108, 0.906), 0.127, 0.094)
      }
    }
  }
  const endcap = (p, w, h) => {
    const P = (x, y) => local(p, x, y)
    for (let k of [-1, 1]) {
      cement.panel(
        P(k * w, -0.2),
        P(k * (w + 2), -0.2),
        P(k * (w + 2), h + 1.7),
        P(k * w, h + 1.7),
        0,
        0,
        1,
        1,
      )
      for (let j = 0; j < 9; j++) {
        let a = (j * pi) / 18,
          b = ((j + 1) * pi) / 18,
          l = k * w * Math.cos(a),
          r = k * w * Math.cos(b)
        cement.panel(
          P(l, 4.85 + 2.95 * Math.sin(a)),
          P(l, h + 1.7),
          P(r, h + 1.7),
          P(r, 4.85 + 2.95 * Math.sin(b)),
          0,
          0,
          1,
          1,
        )
      }
      cliff.panel(
        P(k * (w + 2), -0.2),
        P(k * (w + 18), -0.2),
        P(k * (w + 7), h + 1.4),
        P(k * (w + 2), h + 1.7),
        0,
        0,
        2,
        1,
      )
    }
  }
  for (const [from, to, kind, , rail] of spans) {
    if (kind === 'bridge') steelSpan(road, from, to, s, end, local, channels)
    const length = to - from
    const cellSize =
      kind === 'viaduct'
        ? length < 210
          ? length
          : length / Math.max(2, Math.round(length / 180))
        : Number.MAX_VALUE
    const datum = road.terrain((from + to) * 0.5) - 8.25
    const lanes = length > 120 && road.highway((from + to) * 0.5) ? 2 : 1
    const tunnel = kind === 'tunnel',
      lo = 3 * Math.floor(from / 3),
      hi = 3 * Math.ceil(to / 3)
    if (kind === 'viaduct' && !rail) {
      for (let center = from + cellSize / 2; center < to; center += cellSize) {
        if (center < s || center >= end) continue
        const p = road.point(center),
          lanesY = Math.max(1.75, lanes * 1.35)
        crossTraffic?.(center, 111, (x, d) => local(road.point(center - lanesY * d), x, -8.056))
      }
    }
    let width = 0
    if (tunnel) for (let m = lo; m <= hi + 24; m += 24) width = Math.max(width, road.at(m).edge + 3.45)
    for (let m = Math.max(lo, s); m < Math.min(hi, end); m += 3) {
      const a = road.point(m),
        b = road.point(m + 3)
      const A = (x, h) => local(a, x, h),
        B = (x, h) => local(b, x, h)
      const wall = (surf, x, y, X, h) => {
        surf.panel(A(x, y), B(X, y), B(X, h), A(x, h), 0, 0, 1, 1)
      }
      const panel = (surf, x, h, y, H, X = x, Y = y, scale = 4) =>
        surf.panel(
          A(x, h),
          A(y, H),
          B(Y, H),
          B(X, h),
          x / scale,
          (m - s) / scale,
          y / scale,
          (m + 3 - s) / scale,
        )
      const w = tunnel ? width : road.at(m).edge + 2.93,
        W = tunnel ? width : road.at(m + 3).edge + 2.93
      const r = road.at(m),
        R = road.at(m + 3)
      if (tunnel) {
        if (m === lo) endcap(a, w, 7.8)
        if (m + 3 === hi) endcap(b, w, 7.8)
        for (let k = 0; k < 18; k++) {
          const u = (k * pi) / 18,
            v = ((k + 1) * pi) / 18
          panel(vault, w * Math.cos(u), 4.85 + 2.95 * Math.sin(u), w * Math.cos(v), 4.85 + 2.95 * Math.sin(v))
        }
        panel(cement, -w - 2, 9.5, w + 2, 9.5)
      } else {
        const viaduct = kind === 'viaduct'
        if (viaduct) {
          const middle = (from + to) * 0.5,
            q = m + 1.5 - middle
          const low = (x, d) => local(road.point(d), x, -8.1)
          const cell = cellSize
          const offset = ((m + 1.5 - from) % cell) - cell * 0.5
          const level = -8.1
          panel(ground, -190, level, 190, level, -190, 190, 12)
          if (rail) {
            if (Math.abs(q) < 3.5) {
              panel(deck, -125, level + 0.01, 125, level + 0.01)
              if (Math.abs(q) < 1.5 || m === Math.floor(middle / 3) * 3) {
                for (let k of [-1, 1])
                  beam(
                    metal,
                    low(-120, middle + k * 0.745).addScaledVector(up, 0.17),
                    low(120, middle + k * 0.745).addScaledVector(up, 0.17),
                    0.165,
                    0.16,
                  )
                for (let x = -107; x < 108; x += 2)
                  beam(
                    red,
                    low(x, middle - 1.26).addScaledVector(up, 0.07),
                    low(x, middle + 1.26).addScaledVector(up, 0.07),
                    0.29,
                    0.13,
                  )
              }
            }
          } else {
            const radius = lanes === 2 ? 8 : 5.8
            if (Math.abs(offset) < radius) {
              panel(deck, -130, level + 0.027, 130, level + 0.027)
              if (Math.abs(offset) < 1.5 || offset === -1.5) {
                const c = m + 1.5 - offset
                for (let k of [-1, 1]) {
                  beam(
                    amber,
                    low(-125, c + k * 0.156).addScaledVector(up, 0.074),
                    low(125, c + k * 0.156).addScaledVector(up, 0.074),
                    0.135,
                    0.025,
                  )
                  beam(
                    stripe,
                    low(-125, c + k * (radius - 1.65)).addScaledVector(up, 0.07),
                    low(125, c + k * (radius - 1.65)).addScaledVector(up, 0.07),
                    0.147,
                    0.027,
                  )
                  for (let x = 23; x <= 93; x += 35) {
                    const post = low(x * k, c + k * (radius + 1.3))
                    beam(metal, post, post.clone().addScaledVector(up, 6.1), 0.16)
                    beam(
                      white,
                      post.clone().addScaledVector(up, 6.1),
                      post.clone().addScaledVector(up, 6.46),
                      0.29,
                    )
                  }
                }
              }
            }
          }
        } else {
          const riverWidth = Math.min(620, Math.max(158, (to - from) * 0.94))
          // Use a single horizontal water datum on modest slopes. A steep
          // gorge still needs a flowing section below each span.
          const l = clamp(datum - a.y, -14, -4.3),
            r = clamp(datum - b.y, -14, -4.3)
          river.panel(
            A(-riverWidth, l),
            A(riverWidth, l),
            B(riverWidth, r),
            B(-riverWidth, r),
            0,
            (m - lo) / 18,
            riverWidth / 13,
            (m - lo + 3) / 18,
          )
        }
        if (m === lo || m + 3 === hi) {
          const P = m === lo ? A : B
          const wing = (m === lo ? w : W) + 6
          const retaining = viaduct || r.urban > 0.37 ? cement : cliff
          for (let k of [-1, 1]) {
            const d = m === lo ? m : m + 3
            const y = road.lift(d)
            const far = viaduct ? 140 : 174
            retaining.panel(P(0, -0.06), P(k * wing, -0.06), P(k * wing, -15), P(0, -15), 0, 0, 2, 1)
            retaining.panel(
              P(k * wing, -0.06),
              P(k * far, -y + 0.15),
              P(k * far, -15),
              P(k * wing, -15),
              0,
              0,
              18,
              1,
            )
          }
          if (retaining === cement) {
            // Cap the retaining wall and keep the top light relative to its footing.
            for (const k of [-1, 1]) {
              const e = viaduct ? 140 : 174
              const y = road.lift(m === lo ? m : m + 3)
              beam(cement, P(k * (wing - 5), -0.18), P(k * wing, -0.18), 0.51, 0.4)
              beam(cement, P(k * wing, -0.18), P(k * e, -y + 0.05), 0.51, 0.4)
            }
          }
        }
        // Seal the whole deck between the *outside* parapet faces. Keep
        // this on the pavement's three-metre grid through bends and joins.
        panel(vault, -w - 0.45, -0.93, w + 0.45, -0.93, -W - 0.45, W + 0.45)
        panel(cement, -w, -0.06, w, -0.06, -W, W)
        for (let k of [-1, 1]) {
          wall(steelwork, k * (w - 0.52), -1.73, k * (W - 0.52), -0.83)
          panel(steelwork, k * (w - 1.1), -1.73, k * (w + 0.12), -1.73, k * (W - 1.1), k * (W + 0.12))
        }
        if (
          m % 42 === 0 &&
          Math.abs(((m - from) % cellSize) - cellSize * 0.5) > 13 &&
          m > lo + 8 &&
          m < hi - 7
        ) {
          beam(cement, A(-w * 0.88, -1.9), A(w * 0.88, -1.9), 2.3, 1.16)
          for (let k of [-1, 1]) beam(cement, A(k * w * 0.57, -15), A(k * w * 0.57, -2.2), 1.7, 1.9)
        }
      }
      for (let side of [-1, 1]) {
        const x = side * w,
          X = side * W
        if (tunnel)
          panel(
            cement,
            side * (r.edge + 1),
            -0.06,
            x + side * 0.55,
            -0.06,
            side * (R.edge + 1),
            X + side * 0.55,
          )
        else if (m === lo || m + 3 === hi) {
          // Cap exposed rail ends and tie the deck into the return wall.
          const P = m === lo ? A : B,
            edge = m === lo ? x : X,
            outside = edge + side * 0.45
          cement.panel(P(edge, -0.06), P(outside, -0.06), P(outside, 0.79), P(edge, 0.79), 0, 0, 0.15, 0.57)
        }
        wall(cement, x, -0.09, X, 0.79)
        panel(cement, x, 0.79, x + side * 0.45, 0.79, X, X + side * 0.45)
        wall(cement, x + side * 0.45, -0.93, X + side * 0.45, 0.79)
        if (m % 15 === 0)
          panel(amber, x - side * 0.035, 0.56, x - side * 0.035, 0.65, X - side * 0.035, X - side * 0.035)
        if (tunnel) {
          tiles.panel(A(x, 0.78), B(X, 0.78), B(X, 4.86), A(x, 4.86), (m - s) / 15, 0, (m + 3 - s) / 15, 1)
          panel(metal, x - side * 0.09, 4.25, x - side * 0.09, 4.35)
          const lightX = x * 0.77
          panel(metal, lightX - 0.25, 6.36, lightX + 0.25, 6.36)
          if (m % 15 === 6) panel(white, lightX - 0.16, 6.32, lightX + 0.16, 6.32)
          panel(cliff, x + side * 1.6, 9.5, x + side * 15, -0.4)
        } else {
          const post = (surf, y, h) =>
            panel(surf, x + side * 0.13, y, x + side * 0.13, y + h, X + side * 0.13, X + side * 0.13)
          post(metal, 1.03, 0.11)
          post(metal, 1.29, 0.11)
          metal.panel(
            A(x + side * 0.13, 0.79),
            local(road.point(m + 0.14), x + side * 0.13, 0.79),
            local(road.point(m + 0.14), x + side * 0.13, 1.39),
            A(x + side * 0.13, 1.39),
            0,
            0,
            1,
            1,
          )
          if ((m % 60 === 0 && length > 255) || (kind === 'viaduct' && (m - lo) % 54 === 12 && m < hi - 6)) {
            beam(metal, A(x + side * 0.29, 0.54), A(x + side * 0.29, 7.84), 0.155)
            beam(metal, A(x + side * 0.29, 7.84), A(x - side * 1.76, 8.24), 0.14)
            beam(white, A(x - side * 1.4, 8.14), A(x - side * 2, 8.14), 0.24, 0.11)
          }
        }
      }
      if (!tunnel && m % 36 === 0) {
        const c = road.point(m + 0.13)
        seam.panel(A(-w, 0.011), A(w, 0.011), local(c, w, 0.011), local(c, -w, 0.011), 0, 0, 1, 1)
      }
    }
  }
  cement.finish(root, concrete, true)
  red.finish(root, oxblood, true)
  steelwork.finish(root, girder, true)
  deck.finish(root, roadbed)
  shadow.finish(root, shade)
  stripe.finish(root, fleck)
  ground.finish(root, grassMap.grass_ground)
  tiles.finish(root, lining)
  vault.finish(root, arch, true)
  white.finish(root, led)
  amber.finish(root, beacon)
  metal.finish(root, galvanized)
  river.finish(root, water)
  cliff.finish(root, grassMap.rock_face)
  seam.finish(root, dark)
}
