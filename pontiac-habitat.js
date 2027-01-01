import { highwayMin, highwayMax } from './pontiac-course.js'
import { sampler } from './pontiac-fields.js'

// Fast local queries for the verge, the ditch and the cultivated edge. Use the
// same height field for planting and terrain, even at the end of the city plane.
export function habitat(city) {
  const main = new Map(),
    others = new Map()
  function reserve(grid, x, z, dx, dz, r, e) {
    for (
      let i = Math.floor((Math.min(x, x + dx) - r) / 56);
      i <= Math.floor((Math.max(x, x + dx) + r) / 56);
      i++
    )
      for (
        let j = Math.floor((Math.min(z, z + dz) - r) / 56);
        j <= Math.floor((Math.max(z, z + dz) + r) / 56);
        j++
      ) {
        const id = i * 1000 + j
        if (!grid.has(id)) grid.set(id, [])
        grid.get(id).push(e)
      }
  }
  const path = []
  const region = city.road.region(city.m)
  const start = (city.pilot ? highwayMin : city.lo) - 1600
  const end = (city.pilot ? highwayMax : city.hi) + 1600
  for (let s = start; s < end; s += 40) {
    const [x, z] = city.location(s, 0),
      [a, b] = city.location(s + 40, 0)
    const dx = a - x,
      dz = b - z
    const e = {
      x,
      z,
      dx,
      dz,
      width: city.pilot ? 12.4 : city.road.at(s).edge + 2,
      len: 1 / (dx * dx + dz * dz),
      s,
    }
    path.push(e)
    reserve(main, x, z, dx, dz, 118, e)
  }
  // Reserve the road and clipped driveway mouths so turf cannot sprout through concrete.
  for (const e of city.edges) {
    const r = e.width + (e.kind === 2 ? 1.6 : 2.15)
    reserve(others, e.x, e.z, e.dx, e.dz, r + 29, {
      x: e.x,
      z: e.z,
      dx: e.dx,
      dz: e.dz,
      len: 1 / (e.len * e.len),
      r,
      bank: Math.max(e.h, e.h + e.dh) > 0.15,
    })
  }
  for (const [x, z, w, d] of city.buildings) {
    const r = Math.min(34, Math.hypot(w, d) * 0.51)
    reserve(others, x, z, 0, 0, r + 48, { x, z, dx: 0, dz: 0, len: 0, r, lot: true })
    if (w < 9) continue
    const p = city.nearest(x, z)
    if (!p || p.d > 47 || p.d < 5) continue
    const dx = p.X - x,
      dz = p.Z - z
    reserve(others, x, z, dx, dz, 5, {
      x,
      z,
      dx,
      dz,
      len: 1 / (p.d * p.d),
      r: w > 22 ? 4.6 : 3.1,
      drive: true,
    })
  }
  const heights = new Float32Array(1 + (end - start) / 5)
  const median = new Uint8Array(heights.length)
  for (let i = 0; i < heights.length; i++) {
    const m = start + i * 5
    heights[i] = city.road.terrain(m) - city.level
    median[i] = city.road.highway(m) && city.road.near(m).urban < 0.14 && !region.alpine
  }
  const data = {
    end,
    agriculture: city.pilot || region.field,
    arid: region.prairie,
    main,
    others,
    path,
    start,
    heights,
    median,
    slopeX: city.slopeX,
    slopeZ: city.slopeZ,
  }
  return { ...sampler(data), data }
}
