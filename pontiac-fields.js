// Deterministic terrain queries and mesh generation. This module is also used
// by the scenery worker, without loading the renderer or the route atlas.
function rand(seed) {
  const a = Math.sin(seed * 11.753 + 7.731) * 43657.77
  return a - Math.floor(a)
}
const clamp = (v) => Math.min(1, Math.max(0, v))
const smooth = (a, b, u) => {
  const k = clamp((u - a) / (b - a))
  return k * k * (3 - 2 * k)
}
const key = (x, z) => Math.floor(x / 56) * 1000 + Math.floor(z / 56)
const none = []
export function sampler(data) {
  const { main, others, path, start, heights, median, slopeX, slopeZ } = data
  // Coarse index used to carry the surveyed highway elevations far into the fields.
  const far = new Map()
  function nearest(i, j) {
    const k = i * 1000 + j
    if (far.has(k)) return far.get(k)
    let d = Infinity,
      best
    for (let a = 0; a < path.length; a += 6) {
      const e = path[a],
        r = ((i + 0.5) * 200 - e.x) ** 2 + ((j + 0.5) * 200 - e.z) ** 2
      if (r < d) {
        d = r
        best = a
      }
    }
    far.set(k, best)
    return best
  }
  function sample(x, z, out) {
    const id = key(x, z)
    let md = Infinity,
      width = 12.4,
      station = 0
    const lines = main.get(id)
    let first = 0,
      last = lines?.length
    if (!lines) {
      const n = nearest(Math.floor(x / 200), Math.floor(z / 200))
      first = Math.max(0, n - 8)
      last = Math.min(path.length, n + 9)
    }
    const rows = lines || path
    for (let k = first; k < last; k++) {
      const e = rows[k],
        a = x - e.x,
        b = z - e.z
      const t = clamp((a * e.dx + b * e.dz) * e.len),
        d = (a - e.dx * t) ** 2 + (b - e.dz * t) ** 2
      if (d < md) {
        md = d
        width = e.width
        station = e.s + 40 * t
      }
    }
    let street = 60,
      lot = 65,
      drive = 60,
      bank = 60
    for (const e of others.get(id) || none) {
      const a = x - e.x,
        b = z - e.z,
        t = clamp((a * e.dx + b * e.dz) * e.len)
      const d = Math.sqrt((a - e.dx * t) ** 2 + (b - e.dz * t) ** 2) - e.r
      if (e.lot) lot = Math.min(lot, d)
      else if (e.drive) drive = Math.min(drive, d)
      else {
        street = Math.min(street, d)
        if (e.bank) bank = Math.min(bank, d)
      }
    }
    const road = Math.sqrt(md),
      rim = road - width,
      edge = Math.min(street, rim)
    const slope = slopeX * x + slopeZ * z
    const q = (station - start) * 0.2,
      k = Math.min(heights.length - 2, Math.floor(q))
    const base = heights[k] + (heights[k + 1] - heights[k]) * (q - k)
    const open = smooth(1, 22, street) * smooth(0, 31, lot)
    const rise =
      Math.sin(x * 0.013 + z * 0.008) * 0.86 +
      Math.sin(z * 0.026 - x * 0.007) * 0.46 +
      Math.cos(x * 0.033 + z * 0.015) * 0.21 +
      Math.sin(z * 0.005 - x * 0.002) * 1.35
    const drain = smooth(1, 9, rim) * (1 - smooth(10, 25, rim))
    const high = smooth(22, 83, rim)
    let h = slope + (base - slope) * (1 - smooth(35, 460, road)) * smooth(-2, 15, Math.min(street, lot))
    h += open * (rise * high - 0.45 * smooth(5, 35, rim) - drain * (1.04 + 0.31 * Math.sin(station * 0.019)))
    h -=
      0.085 +
      0.15 * smooth(1, 6, street) * (1 - smooth(6, 14, street)) * smooth(0, 16, lot) * smooth(2, 12, rim)
    // The median and carriageways are separate meshes. The road edge always
    // wins the depth test, including through the bends at the edge of town.
    const field = data.agriculture
      ? smooth(30, 41, road) *
        smooth(6, 19, street) *
        smooth(13, 45, lot) *
        smooth(10, 21, bank) *
        smooth(1, 8, drive)
      : 0
    const parcelX = Math.floor((x + 114) / 281),
      parcelZ = Math.floor((z + 87) / 363)
    const variety =
      ((((parcelX * 137 + parcelZ * 277 + parcelX * parcelZ * 71 + 19) % 503) + 503) % 503) / 503
    const crop = variety < 0.47 ? 1 : variety < 0.86 ? 2 : 3
    out.median = median[k]
    // Tuck the shoulder under the neighbouring ordinary terrain rather
    // than drawing the two at equal depth outside the mapped road.
    const outside = Math.max(start + 1600 - station, station - (data.end - 1600))
    h -= smooth(-1, 30, outside) * 2.3 * (1 - smooth(120, 250, road))
    out.h = h
    out.field = field * (1 - smooth(-4, 1, outside))
    out.road = road
    out.rim = rim
    out.edge = edge
    out.drive = drive
    out.bank = bank
    out.lot = lot
    const a = x + 114 - parcelX * 281,
      b = z + 87 - parcelZ * 363
    out.margin = Math.min(a, 281 - a, b, 363 - b)
    out.crop = data.arid && crop === 1 ? 3 : crop
    out.variety = variety
    out.open = open
    out.mute = 1 - 0.37 * smooth(9, 1, lot) - 0.26 * drain - 0.17 * smooth(6, 0, drive)
    return h
  }
  const temp = {}
  return { sample, ground: (x, z) => sample(x, z, temp) }
}
export function terrain(i, j, N, env) {
  const size = 192
  const xyz = [],
    uv = [],
    zones = [],
    canopy = [],
    indices = [],
    s = {}
  function vertex(x, z, h) {
    xyz.push(x, s.h + h, z)
    uv.push(x, z)
    zones.push(s.field, s.open, s.mute)
    // A low, continuous canopy carries the crop past the last stalks.
    canopy.push(
      smooth(0.68, 1, s.field) *
        smooth(2, 7, s.margin) *
        (s.crop === 3 ? 0.08 : s.crop === 1 ? 1.62 : 0.61) *
        (0.95 + 0.13 * rand(x * 39 + z)),
    )
  }
  const index = (a, b) => a + b * (N + 1)
  for (let b = 0; b <= N; b++)
    for (let a = 0; a <= N; a++) {
      const x = (i + a / N) * size,
        z = (j + b / N) * size
      env.sample(x, z, s)
      vertex(x, z, 0)
      if (a * b > 0) {
        const p = index(a, b)
        indices.push(p, p - N - 1, p - 1, p - 1, p - N - 1, p - N - 2)
      }
    }
  for (const side of [(n) => index(n, 0), (n) => index(n, N), (n) => index(0, n), (n) => index(N, n)]) {
    for (let n = 0; n <= N; n++) {
      const q = side(n),
        k = xyz.length / 3
      xyz.push(xyz[q * 3], xyz[q * 3 + 1] - 3, xyz[q * 3 + 2])
      uv.push(uv[q * 2], uv[q * 2 + 1])
      canopy.push(canopy[q])
      zones.push(zones[q * 3], zones[q * 3 + 1], zones[q * 3 + 2])
      if (n) indices.push(q, k, k - 1, q, k - 1, side(n - 1))
    }
  }
  return {
    position: new Float32Array(xyz),
    uv: new Float32Array(uv),
    zone: new Float32Array(zones),
    canopy: new Float32Array(canopy),
    index: new Uint16Array(indices),
  }
}
export function grow(i, j, level, env) {
  const size = 24
  const pos = [],
    col = [],
    uv = [],
    tri = [],
    normal = [],
    height = [],
    s = {}
  let seed = i * 712019 + j * 12973 + 391
  function plant(x, z, y, angle, w, h, tone, k) {
    const u = Math.cos(angle) * w * 0.5,
      v = Math.sin(angle) * w * 0.5
    const a = pos.length / 3
    pos.push(x - u, y, z - v, x + u, y, z + v, x + u, y + h, z + v, x - u, y + h, z - v)
    const X = 0.5 * (k % 2),
      Y = k < 2 ? 0.5 : 0
    uv.push(X + 0.005, Y + 0.005, X + 0.495, Y + 0.005, X + 0.495, Y + 0.495, X + 0.005, Y + 0.495)
    for (let b = 0; b < 4; b++) {
      const f = tone * (b < 2 ? 0.29 : 1.27)
      col.push(f, f * 0.99, f * 0.91)
      normal.push(0, 1, 0)
      height.push(b < 2 ? 0 : h)
    }
    tri.push(a, a + 1, a + 2, a, a + 2, a + 3)
  }
  // Thin, individually tilted blades break the silhouettes of the larger
  // bunches beside the wheel-height camera. Negative U selects their solid tint.
  function fan(x, z, y, angle, h, tone, seed, count = 9) {
    for (let i = 0; i < count; i++) {
      const phi = angle + 2.4 * i
      const c = Math.cos(phi),
        s = Math.sin(phi)
      const base = pos.length / 3,
        k = seed + i * 5
      const width = 0.005 + rand(k + 21) * 0.009
      const reach = 0.064 + 0.335 * rand(k + 12)
      const u = x + c * reach * 0.71,
        v = z + s * reach * 0.71
      const t = h * (0.66 + 0.5 * rand(k + 32))
      const r = 0.58 + 0.74 * rand(k + 64)
      pos.push(
        u - s * width,
        y,
        v + c * width,
        u + s * width,
        y,
        v - c * width,
        u + c * 0.31 * t,
        y + t,
        v + s * 0.31 * t,
      )
      for (let n = 0; n < 3; n++) {
        const light = tone * r * (n === 2 ? 1.07 : 0.28)
        uv.push(-0.01, 0.514)
        col.push(0.131 * light, 0.195 * light, 0.033 * light)
        normal.push(0.29 * c, 1, 0.29 * s)
        height.push(n === 2 ? t : 0)
      }
      tri.push(base, base + 1, base + 2)
    }
  }
  // A fixed prefix of each patch survives at the next level of detail.
  for (let n = 0; n < (level === 2 ? 1280 : level === 1 ? 387 : 0); n++) {
    const p = seed + 23 * n
    const x = (i + rand(p)) * size,
      z = (j + rand(p + 1)) * size
    env.sample(x, z, s)
    const median = s.road < 1.134 && s.median
    if (!median && (s.edge < 0.58 || s.drive < 0.25 || s.lot < 0.32 || s.field > 0.85 || s.bank < 3.5))
      continue
    const clipped = median || s.edge < 2.8 || s.lot < 15
    const dry = rand(p + 2) < 0.21 + 0.2 * Math.sin(z * 0.18 + x * 0.33)
    const stature =
      (0.67 + 0.62 * rand(p + 4)) *
      (clipped ? 0.193 : (0.405 + 0.105 * Math.cos(z * 0.43 + x * 0.14)) * (dry ? 1.43 : 1))
    const width = 0.59 + rand(p + 11) * 0.38
    const angle = rand(p + 6) * Math.PI
    const y = median ? s.h + 0.104 : s.h - 0.036
    const tone = 0.62 + rand(p + 9) * 0.35 + 0.125 * Math.sin(x * 0.17 + z * 0.26)
    if (clipped) {
      fan(x, z, y, angle, stature, tone * 1.19, p + 14593, level === 2 ? 17 : 7)
      continue
    }
    plant(x, z, y, angle, width, stature, tone, +dry)
    if (level === 2 && n < 676) fan(x, z, y, angle, stature, tone, p + 14593)
    if (n < (level === 2 ? 680 : 110))
      plant(x, z, y, angle + Math.PI / 2, width, stature * 0.97, tone * 1.04, +dry)
  }
  // Alternating, folded leaves break up the silhouette of the first rows.
  // Two segments per leaf and a fine central tassel share the grass batch.
  function stalk(x, y, z, h, p, tone) {
    const base = pos.length / 3
    const vertex = (dx, dz, t, light, nx, nz, straw = false) => {
      pos.push(x + dx, y + h * t, z + dz)
      uv.push(-0.01, 0.22)
      normal.push(nx, 1, nz)
      const f = tone * light
      if (straw) col.push(0.48 * f, 0.36 * f, 0.085 * f)
      else col.push(0.091 * f, 0.162 * f, 0.021 * f)
      height.push(t * h)
    }
    vertex(-0.024, 0, 0, 0.34, -0.3, 0)
    vertex(0.024, 0, 0, 0.34, 0.3, 0)
    vertex(0.02, 0, 1.06, 1.14, 0, 0, true)
    tri.push(base, base + 1, base + 2)
    const angle = rand(p + 15) * 6.28
    for (let j = 0; j < 6; j++) {
      const t = 0.135 + j * 0.119,
        a = angle + j * 2.91,
        u = Math.cos(a),
        v = Math.sin(a),
        l = 0.65 - 0.047 * j,
        w = 0.049 + 0.015 * rand(p + 171 * j),
        b = pos.length / 3,
        light = 0.62 + 0.12 * j + 0.23 * rand(p + j + 32)
      vertex(0, 0, t, light * 0.51, u * 0.4, v * 0.4)
      vertex(l * 0.53 * u + w * v, l * 0.53 * v - w * u, t + 0.164, light, u * 0.44, v * 0.44)
      vertex(l * 0.53 * u - w * v, l * 0.53 * v + w * u, t + 0.167, light, u * 0.24, v * 0.24)
      vertex(l * u, l * v, t + 0.078 + rand(p + j) * 0.075, light * 1.19, u * 0.21, v * 0.21)
      tri.push(b, b + 1, b + 2, b + 2, b + 1, b + 3)
    }
  }
  // Furrows have world-fixed orientation and spacing. Mown and harvested plots
  // get their texture from the ground and don't allocate any corn stalks.
  for (let a = 0; a < 30; a++)
    for (let b = 0; b < 10; b++) {
      const p = seed + 1311 + a * 129 + b * 13
      const x = i * size + 0.8 * (a + 0.5),
        z = j * size + 2.4 * (b + 0.5)
      env.sample(x, z, s)
      if (s.field < 0.66 || s.crop === 3 || s.margin < 2.8) continue
      // Paired tractor wheelings reappear in the shader beyond the geometry.
      if ((((i * 30 + a) % 36) + 36) % 36 === 7 || (((i * 30 + a) % 36) + 36) % 36 === 9) continue
      const height = (s.crop === 1 ? 1.84 : 0.74) * (0.92 + rand(p) * 0.14) * clamp(s.field * 2 - 0.82)
      const tone = 0.53 + rand(p + 2) * 0.32 + 0.075 * Math.sin(x * 0.21 + z * 0.07)
      if (level === 2 && s.crop === 1 && (s.field < 0.99 || s.margin < 11 || s.road < 54)) {
        for (let n = 0; n < 2; n++)
          stalk(
            x + 0.09 * rand(p + n) - 0.04,
            s.h - 0.045,
            z - 0.63 + n * 1.17 + 0.22 * rand(p + 8 * n),
            height,
            p + 103 * n,
            tone,
          )
      }
      plant(x, z, s.h - 0.05, Math.PI * 0.5 + 0.12 * (rand(p + 4) - 0.5), 2.65, height, tone, s.crop + 1)
      if (a % 3 === 0) plant(x, z, s.h - 0.065, 0, 2.66, height * 0.96, tone, s.crop + 1)
    }
  if (!pos.length) return null
  return {
    position: new Float32Array(pos),
    uv: new Float32Array(uv),
    color: new Float32Array(col),
    normal: new Float32Array(normal),
    height: new Float32Array(height),
    index: pos.length > 65535 * 3 ? new Uint32Array(tri) : new Uint16Array(tri),
  }
}
export function buffers(env, { i, j, n, plants }) {
  return (plants ? grow : terrain)(i, j, n, env)
}
