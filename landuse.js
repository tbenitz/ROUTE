// Profiles are indexed by the distance along each westbound road. See data/LANDUSE.md.
import { palette, profiles } from './data/land.js'

const colors = atob(palette)
const classes = new Uint32Array(colors.length / 3)
for (let i = 0; i < classes.length; i++) {
  const p = i * 3
  classes[i] = colors.charCodeAt(p) | (colors.charCodeAt(p + 1) << 8) | (colors.charCodeAt(p + 2) << 16)
}

let activeId, cover
function unpack(id) {
  const [length, encoded] = profiles[id]
  const bytes = atob(encoded)
  const map = new Uint32Array(length * 2)
  let out = 0
  for (let p = 0; p < bytes.length; p++) {
    const b = bytes.charCodeAt(p)
    if (b >= 240) {
      const end = out + b - 239
      map.fill(map[out - 1], out, end)
      out = end
    } else {
      const index = b < 128 ? b : 128 + (b - 128) * 256 + bytes.charCodeAt(++p)
      map[out++] = classes[index]
    }
  }
  if (out !== map.length) throw Error('Land cover profile size mismatch for ' + id)
  activeId = id
  cover = map
}

// side < 0 denotes the left roadside. Omit side for the mean on both sides.
// Each palette entry contains five four-bit indices, smoothed along the road.
export function landUse(road, s, side = 0) {
  if (road.id !== activeId) unpack(road.id)
  const n = cover.length / 2
  const t = Math.min(n - 1, Math.max(0, s / 200))
  const i = Math.floor(t), j = Math.min(i + 1, n - 1)
  const a = cover[i], b = cover[j], c = cover[i + n], d = cover[j + n]
  const delta = t - i
  function channel(shift) {
    const left = ((a >> shift) & 15) * (1 - delta) + ((b >> shift) & 15) * delta
    if (side < 0) return left / 15
    const right = ((c >> shift) & 15) * (1 - delta) + ((d >> shift) & 15) * delta
    return side > 0 ? right / 15 : (left + right) / 30
  }
  return { built: channel(0), crops: channel(4), trees: channel(8), water: channel(12), dense: channel(16) }
}
