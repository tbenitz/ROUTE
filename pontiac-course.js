import { along } from './network.js'
// Configure the I-55 approach on trips that traverse the corridor. Keep shared atlas arrays immutable for other trips.
export const interstateStart = 148000
export const trialStart = 151010
export const highwayMin = 147900,
  highwayMax = 164100
export function configurePontiac(road) {
  const city = road.city(156360)
  if (road.id !== '66modern' || city?.name !== 'Pontiac' || city.cells)
    throw Error('Pontiac street data unavailable')
  city.pilot = true
  city.points = city.points.map((p) => [...p])
  // The source ramp data starts on separate carriageway centerlines. Re-anchor
  // those first few vertices to the two-lane driving model, easing into lane 2.
  for (const [n, s, l] of [
    [36, 152210, 7.4],
    [37, 152248, 8.46],
    [38, 152362, 14.1],
    [180, 158490, 7.4],
    [181, 158562, 10.05],
    [182, 158653, 13.45],
    [183, 158683, 15.45],
    [2333, 153280, 7.4],
    [2332, 153236, 8.83],
    [2331, 153155, 12.55],
    [2330, 153135, 13.85],
    [2329, 153115, 15.9],
    [2376, 159650, 7.4],
    [2375, 159575, 9.54],
    [2374, 159457, 13.26],
    [2373, 159433, 14.82],
    [2372, 159411, 16.85],
  ])
    city.points[n] = [...city.location(s, l), 0]
  city.prepare()
  // Roadside guidance follows the right half of two-way streets. Ease the
  // offset down at turn-ins and where a street becomes a one-way road.
  const route = city.spline
  const last = route.at(-1).length
  const shifted = []
  // Re-sample by metres before filtering, so short street nodes cannot yank the steering.
  const [mx, mz] = city.points[1255]
  for (let i = 0; i <= Math.ceil(last); i++) {
    const p = along(route, Math.min(i, last))
    const edge = city.nearest(p.x, p.z)?.e
    const dist = Math.hypot(p.x - mx, p.z - mz)
    const pocket = edge?.one && edge.name === 'West Madison Street' && dist < 84
    const shift = pocket
      ? -1.64 * Math.min(1, (84 - dist) / 34)
      : !edge || edge.one
        ? 0
        : edge.kind
          ? 2.08
          : 1.68
    shifted.push({ x: p.x + shift * Math.cos(p.yaw), z: p.z + shift * Math.sin(p.yaw), h: p.h })
  }
  let len = 0
  city.spline = shifted.map((p, i) => {
    const reach = Math.min(5, i, shifted.length - 1 - i)
    let x = 0,
      z = 0,
      total = 0
    for (let j = -reach; j <= reach; j++) {
      const weight = reach + 1 - Math.abs(j)
      x += shifted[i + j].x * weight
      z += shifted[i + j].z * weight
      total += weight
    }
    return { x: x / total, z: z / total, h: p.h }
  })
  city.spline.forEach((p, i) => {
    const a = city.spline[i - 1]
    if (a) len += Math.hypot(p.x - a.x, p.z - a.z)
    p.length = len
  })
  road.pilot = city
  return city
}

export function mapStops(city, controls) {
  city.stopAt = controls
    .map(([x, z]) => {
      let best = Infinity,
        s = 0
      for (const p of city.spline) {
        const q = (x - p.x) ** 2 + (z - p.z) ** 2
        if (q < best) {
          best = q
          s = p.length
        }
      }
      return s
    })
    .sort((a, b) => a - b)
}
