import { distance, housing } from './sites.js'
// Plan parcels in road coordinates. A section always gets the same neighbors,
// including when the player backs up or a saved trip starts midway through it.
import { clamp, rand } from './road.js'
import { landUse } from './landuse.js'
const palettes = {
  downtown:
    'art-deco-skyscraper glass-office-building new-york-city-building victorian-commercial-building modern-office-skyscraper art-deco-apartment-building mid-rise-office-building glass-skyscraper-tower modern-commercial-building brick-apartment-building downtown-storefront-row neoclassical-bank-building',
  midtown:
    'brick-apartment-building modern-apartment-building corner-cafe-building concrete-parking-garage brownstone-townhouse mid-rise-office-building art-deco-apartment-building victorian-commercial-building townhouse-row glass-office-building modern-commercial-building downtown-storefront-row',
  main: 'downtown-storefront-row corner-cafe-building victorian-commercial-building country-general-store brick-apartment-building neoclassical-bank-building modern-commercial-building',
  retail:
    'strip-mall fast-food-restaurant auto-repair-garage supermarket-building roadside-motel modern-commercial-building',
  industry: 'industrial-metal-warehouse industrial-factory-building brick-textile-mill auto-repair-garage',
  homes:
    'suburban-family-house split-level-house gray-suburban-house craftsman-bungalow-house blue-suburban-house house-with-garage brick-bungalow-house ranch-style-house cape-cod-house',
  dry: 'ranch-style-house gray-suburban-house desert-adobe-house split-level-house house-with-garage craftsman-bungalow-house',
  historic:
    'townhouse-row brownstone-townhouse brick-bungalow-house cape-cod-house craftsman-bungalow-house brick-apartment-building',
  homestead: 'wooden-farmhouse house-with-garage ranch-style-house cape-cod-house',
}
for (const k in palettes) palettes[k] = palettes[k].split(' ')
const cache = new WeakMap()
const mod = (n, d) => ((n % d) + d) % d
const coprime = [0, 1, 1, 2, 3, 3, 5, 3, 5, 5, 7, 7, 5]
function choose(group, slot, salt) {
  const list = palettes[group]
  const step = coprime[list.length] || 1
  return list[mod(slot * step + salt, list.length)]
}
const centerNames = [
  'Downtown',
  'City blocks',
  'Main Street',
  'Shopping district',
  'Industrial district',
  'Suburbs',
  'Outskirts',
  'Farmland',
]
export function district(road, m, side = 0) {
  const r = road.region(m),
    t = r.town,
    a = landUse(road, m, side)
  const pop = t[3],
    d = Math.abs(t[0] - m),
    size = Math.sqrt(pop)
  const seed = Math.round(t[0] * 0.061 + r.lat * 200 + 3 * r.lon) + road.id.charCodeAt(0) * 7127
  const block = Math.floor(m / 450),
    patch = rand(block * 507 + Math.floor(t[0] / 11) + side * 553 + road.id.charCodeAt(0) * 791)
  const evidence = side ? housing(road, m, side) : Math.max(housing(road, m, 1), housing(road, m, -1))
  const intensity = a.built,
    near =
      evidence >= 2 &&
      a.built > 0.27 &&
      (!r.highway || a.built > 0.55) &&
      d < Math.min(1200, 160 + size * 2.3)
  const low = 0
  const built = clamp(Math.max(intensity, r.highway ? low * 0.12 : low, near ? 0.46 : 0))
  const dense = evidence > 1 ? a.dense : 0
  const water = a.water > 0.51 && built < 0.38
  const farm =
    !water &&
    !r.alpine &&
    (a.crops > 0.31 || (r.field && a.crops > 0.09 && a.trees < 0.2)) &&
    built < 0.25 &&
    !near
  // Only major downtown cores have towers. A bypass of a large city need
  // not run through its central business district.
  const core =
    evidence >= 2 &&
    pop > 110000 &&
    d < Math.min(2300, 380 + 1.34 * size) &&
    (dense > 0.33 || (!r.highway && d < 350)) &&
    !water
  const inner =
    !core && pop >= 32000 && d < Math.min(6500, 740 + size * 4.5) && (dense > 0.14 || built > 0.47)
  let kind
  if (water) kind = 'water'
  else if (!evidence) kind = farm ? 'farm' : 'open'
  else if (evidence === 1 && built < 0.55) kind = farm ? 'farm' : 'edge'
  else if (core) kind = 'downtown'
  else if (inner && patch > 0.24) kind = 'midtown'
  else if (near && !r.highway && pop >= 900 && d < Math.min(730, 120 + size * 1.25)) kind = 'main'
  else if (built > 0.29 || near || dense > 0.19) {
    if ((dense > 0.19 || built > 0.45) && (patch < 0.14 || (r.highway && patch < 0.27))) kind = 'industry'
    else if (patch > 0.85 || (dense > 0.56 && patch > 0.58)) kind = 'retail'
    else kind = 'homes'
  } else if (farm) kind = 'farm'
  else if (built > 0.117 || (intensity > 0.06 && patch < 0.25)) kind = 'edge'
  else kind = 'open'
  const label =
    centerNames[
      ['downtown', 'midtown', 'main', 'retail', 'industry', 'homes', 'edge', 'farm'].indexOf(kind)
    ] || (water ? 'Waterfront' : r.region)
  const urban = ['downtown', 'midtown', 'main'].includes(kind)
  const street = urban || ['homes', 'retail', 'industry'].includes(kind)
  return {
    kind,
    seed,
    side,
    built,
    dense,
    water,
    farm,
    core,
    urban,
    street,
    label,
    r,
    trees: a.trees,
    crops: a.crops,
    patch,
  }
}
function plan(road, index) {
  const start = index * 150,
    end = start + 150,
    mid = start + 75
  const sides = [district(road, mid, -1), district(road, mid, 1)]
  const spans = road.structures.filter(([a, b]) => a < end + 125 && b > start - 125)
  const stops = road.stops.filter((o) => o.s >= start - 125 && o.s < end + 125)
  const junctions = road.junctions.filter(([m, , k]) => m >= start - 135 && m < end + 135 && k !== 'lanes')
  const over = (road.overpasses || []).filter((m) => m > start - 150 && m < end + 150)
  const block = (m, pad) =>
    spans.some(([a, b]) => m >= a - pad && m < b + pad) ||
    over.some((k) => Math.abs(k - m) < pad + 14) ||
    stops.some((o) => Math.abs(o.s - m) < pad + (o.type === 'service' ? 26 : 6)) ||
    junctions.some(
      ([v, , kind]) => Math.abs(v - m) < pad + (['exit', 'merge', 'fork'].includes(kind) ? 66 : 6),
    )
  const street = sides.some((d) => d.street),
    freeway = road.highway(mid)
  // Side streets fill the large gaps in the thinned junction samples.
  const crossAt = start + 75
  const sideStreet =
    street &&
    !freeway &&
    !block(crossAt, 55) &&
    !road.highway(crossAt + 30) &&
    !road.highway(crossAt - 30) &&
    Math.abs(road.at(crossAt).curve) < 0.006 &&
    (sides.some((d) => d.urban) || rand(index * 39) > 0.29)
      ? crossAt
      : null
  const lots = []
  function lot(zone, m, offset, w, key, seed, type, back = false) {
    const observed = distance(road, m, zone.side)
    if (!Number.isFinite(observed) || road.city?.(m, 65)) return
    if (back && housing(road, m, zone.side) < 3) return
    offset = Math.max(offset, observed - (zone.r.highway ? 0 : 3))
    if (offset > 151) return
    const radius = w * 0.706 + 0.62
    if (block(m, Math.max(radius, 11)) || (sideStreet !== null && Math.abs(m - sideStreet) < radius + 5))
      return
    const { side } = zone
    const r = road.at(m),
      p = road.point(m, side * offset)
    if (Math.abs(r.curve) * (offset + radius) > 0.91) return
    // Reject sites facing another part of the road on hairpins and tight turns.
    const check = radius + r.edge + 3
    for (let k = -420; k <= 420; k += 12) {
      if (Math.abs(k) < 19) continue
      const i = Math.max(0, Math.min(road.x.length - 1, Math.round((m + k) / road.stride)))
      if ((p.x - road.x[i]) ** 2 + (p.z - road.z[i]) ** 2 < check ** 2) return
    }
    const order = (back ? 0 : 1) + rand(seed + 302)
    lots.push({ zone, m, side, x: offset, w, key, seed, type, back, p, radius, order })
  }
  for (const z of sides) {
    const { kind, side, r } = z
    if (kind === 'water') continue
    const salt = Math.floor(r.town[0] * 0.17) + road.id.charCodeAt(0) * 137 + (side === 1 ? 4 : 0)
    const set = r.highway ? 44 + rand(index * 48 + side) * 29 : 0
    if (kind === 'farm') {
      // One possible farmstead per 2.4 km cell, across BOTH sides of the
      // highway. The central half of the cell guarantees 1.2 km separation.
      const cell = Math.floor(mid / 2400),
        seed = cell * 7423 + road.id.charCodeAt(0) * 637
      const target = cell * 16 + 4 + Math.floor(rand(seed + 1) * 8)
      if (side !== (rand(seed + 2) < 0.5 ? -1 : 1) || target !== index || rand(seed + 3) > 0.76) continue
      const m = start + 72,
        x = 54 + rand(seed + 4) * 36
      lot(
        z,
        m,
        x,
        21 + rand(seed + 8) * 6,
        rand(seed + 5) < 0.5 ? 'white-barn' : 'red-wooden-barn',
        seed,
        'barn',
      )
      lot(z, m - 46, x - 24, 15, choose('homestead', cell, salt), seed + 67, 'farmhouse')
      if (rand(seed + 43) > 0.36) lot(z, m + 35, x + 7, 9, 'grain-silo', seed + 93, 'silo')
      continue
    }
    if (kind === 'open') continue
    const broad = kind === 'retail' || kind === 'industry'
    const slots = kind === 'edge' ? 1 : r.highway || broad ? 2 : kind === 'homes' ? 3 : 5
    const size = 150 / slots
    for (let j = 0; j < slots; j++) {
      const n = index * slots + j,
        seed = n * 1031 + side * 1423 + road.id.charCodeAt(0) * 12373
      const h = rand(seed + 2),
        u = rand(seed + 1)
      const m = start + (j + 0.5) * size + (u - 0.5) * (broad ? 8 : 4.5)
      const r = road.at(m)
      let odds =
        kind === 'edge'
          ? 0.31
          : kind === 'homes'
            ? 0.55 + 0.43 * z.built
            : broad
              ? 0.83
              : kind === 'midtown'
                ? 0.92
                : 0.99
      if (h > odds) continue
      const house = kind === 'homes' || kind === 'edge'
      let group = kind === 'edge' ? 'homestead' : kind
      if (kind === 'homes') {
        if (z.r.desert || z.r.state === 'AZ') group = 'dry'
        else if ((z.r.lon > -82 || z.r.town[3] > 50000) && z.patch < 0.28) group = 'historic'
      }
      let key = choose(
        group,
        n,
        salt +
          Math.floor(index / 7) * 3 +
          (side === 1
            ? group === 'retail'
              ? -1
              : group === 'industry'
                ? -2
                : group === 'downtown'
                  ? 2
                  : 0
            : 0),
      )
      if (kind === 'main' && rand(seed + 333) < 0.041) key = 'brick-church'
      const w = (broad ? 25 : house ? 11.5 : 17.5) + rand(seed + 3) * (broad ? 6 : house ? 4.7 : 3.5)
      let setback = broad
        ? 19 + rand(seed + 7) * 8
        : house
          ? 10 + rand(seed + 17) * 6
          : 5.5 + rand(seed + 77) * 2
      if (kind === 'edge') setback += 13 + u * 16
      const offset = r.edge + w * 0.5 + setback + set
      lot(z, m, offset, w, key, seed, kind)
      if (kind === 'homes' && j % 2 === 0 && rand(seed + 12) < 0.69)
        lot(
          z,
          m + 5,
          offset + 39 + rand(seed + 9) * 5,
          14.5,
          choose(group, n + 3, salt + 1),
          seed + 58,
          'homes',
          true,
        )
    }
  }
  return { sides, sideStreet, lots }
}
export function section(road, index) {
  let c = cache.get(road)
  if (!c) {
    c = new Map()
    cache.set(road, c)
  }
  const all = []
  for (let i = index - 3; i <= index + 3; i++) {
    if (!c.has(i)) c.set(i, plan(road, i))
    all.push(...c.get(i).lots)
  }
  if (c.size > 38) for (const i of c.keys()) if (Math.abs(i - index) > 16) c.delete(i)
  const base = c.get(index)
  const lots = base.lots.filter(
    (a) =>
      !all.some(
        (b) =>
          b !== a &&
          (b.order > a.order || (b.order === a.order && (b.m > a.m || (b.m === a.m && b.side > a.side)))) &&
          ((b.p.x - a.p.x) ** 2 + (b.p.z - a.p.z) ** 2 < (a.radius + b.radius) ** 2 ||
            (a.key === b.key && Math.abs(b.m - a.m) < (a.side === b.side ? 70 : 40))),
      ),
  )
  return { ...base, lots }
}
