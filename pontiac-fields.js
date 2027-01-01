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
      rim = road - 12.4,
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
    const field = smooth(30, 41, road) * smooth(6, 19, street) * smooth(13, 45, lot) * smooth(10, 21, bank)
    const parcelX = Math.floor((x + 114) / 281),
      parcelZ = Math.floor((z + 87) / 363)
    const variety =
      ((((parcelX * 137 + parcelZ * 277 + parcelX * parcelZ * 71 + 19) % 503) + 503) % 503) / 503
    const crop = variety < 0.47 ? 1 : variety < 0.86 ? 2 : 3
    out.median = median[k]
    out.h = h
    out.field = field
    out.road = road
    out.rim = rim
    out.edge = edge
    out.drive = drive
    out.bank = bank
    out.lot = lot
    out.crop = crop
    out.variety = variety
    out.open = open
    out.mute = 1 - 0.35 * smooth(9, 1, lot)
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
    indices = [],
    s = {}
  function vertex(x, z, h) {
    xyz.push(x, s.h + h, z)
    uv.push(x, z)
    zones.push(s.field, s.open, s.mute)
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
      zones.push(zones[q * 3], zones[q * 3 + 1], zones[q * 3 + 2])
      if (n) indices.push(q, k, k - 1, q, k - 1, side(n - 1))
    }
  }
  return {
    position: new Float32Array(xyz),
    uv: new Float32Array(uv),
    zone: new Float32Array(zones),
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
  function fan(x, z, y, angle, h, tone, seed) {
    for (let i = 0; i < 9; i++) {
      const phi = angle + 2.4 * i
      const c = Math.cos(phi),
        s = Math.sin(phi)
      const base = pos.length / 3,
        k = seed + i * 5
      const width = 0.008 + rand(k + 21) * 0.011
      const reach = 0.079 + 0.19 * rand(k + 12)
      const u = x + c * reach * 0.71,
        v = z + s * reach * 0.71
      const t = h * (0.66 + 0.5 * rand(k + 32))
      const r = 0.73 + 0.64 * rand(k + 64)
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
        col.push(0.158 * light, 0.207 * light, 0.04 * light)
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
    const median = s.road < 1.01 && s.median
    if (!median && (s.edge < 0.58 || s.drive < 0.25 || s.lot < 0.32 || s.field > 0.85 || s.bank < 3.5))
      continue
    const clipped = median || s.edge < 2.8 || s.lot < 15
    const dry = rand(p + 2) < 0.21 + 0.2 * Math.sin(z * 0.18 + x * 0.33)
    const stature =
      (0.67 + 0.62 * rand(p + 4)) *
      (clipped ? 0.196 : (0.405 + 0.105 * Math.cos(z * 0.43 + x * 0.14)) * (dry ? 1.43 : 1))
    const width = clipped ? 0.76 : 1.1
    const angle = rand(p + 6) * Math.PI
    const y = median ? s.h + 0.104 : s.h - 0.036
    const tone = 0.71 + rand(p + 9) * 0.41
    plant(x, z, y, angle, width, stature, tone, +dry)
    if (level === 2 && n < 745) fan(x, z, y, angle, stature, tone, p + 14593)
    if (level === 2 && n < 420) plant(x, z, y, angle + Math.PI / 2, width, stature * 0.97, tone * 1.04, +dry)
  }
  // Furrows have world-fixed orientation and spacing. Mown and harvested plots
  // get their texture from the ground and don't allocate any corn stalks.
  for (let a = 0; a < 30; a++)
    for (let b = 0; b < 10; b++) {
      const p = seed + 1311 + a * 129 + b * 13
      const x = i * size + 0.8 * (a + 0.5),
        z = j * size + 2.4 * (b + 0.5)
      env.sample(x, z, s)
      if (s.field < 0.66 || s.crop === 3) continue
      const height = (s.crop === 1 ? 1.84 : 0.74) * (0.92 + rand(p) * 0.14) * clamp(s.field * 2 - 0.82)
      const tone = 0.79 + rand(p + 2) * 0.37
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
    index: new Uint16Array(tri),
  }
}
export function buffers(env, { i, j, n, plants }) {
  return (plants ? grow : terrain)(i, j, n, env)
}
