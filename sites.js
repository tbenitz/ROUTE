// One closest footprint per side per 50 m, sparse blocks of 150 m.
// Distances below 10 m are excluded to avoid driveway and pavement artifacts.
import profiles from './data/sites/index.js'
const cache = {}
function decode(id) {
  const s = atob(profiles['r' + id])
  const out = new Uint8Array(240000)
  for (let i = 0, p = 0; i < s.length;) {
    const skip = s.charCodeAt(i++)
    p += skip * 6
    if (skip === 255) continue
    for (let k = 0; k < 6; k++) out[p++] = s.charCodeAt(i++)
  }
  return out
}
export function distance(road, m, side) {
  const a = (cache[road.id] ??= decode(road.id))
  const b = a[Math.floor(m / 150) * 6 + (side > 0 ? 3 : 0) + (Math.floor(m / 50) % 3)]
  return b ? 159 - b : Infinity
}
export function housing(road, m, side) {
  let n = 0
  const a = Math.floor(m / 150) * 150
  for (let i = 0; i < 3; i++) if (distance(road, a + 25 + i * 50, side) < 160) n++
  return n
}
