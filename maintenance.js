// Work sites are stable during streaming, including a reload inside a closure.
const noise = (i) => {
  let x = Math.sin(i * 113.457 + 9.21) * 45463.672
  return x - Math.floor(x)
}
export function eventsNear(road, s, reach = 980) {
  const events = []
  for (let i = Math.floor((s - reach - 1600) / 6800); i <= Math.floor((s + reach) / 6800); i++) {
    const at = i * 6800 + 1300 + noise(i + 7) * 4100
    if (at < 500 || at > road.length - 500 || at > s + reach) continue
    const r = road.at(at),
      chance = noise(i + 31)
    const work = chance < 0.58
    let length = work
      ? r.highway
        ? 460 + Math.floor(noise(i + 14) * 997)
        : 105 + Math.floor(noise(i + 14) * 171)
      : 6
    for (let d = -60; d < length + 80; d += 25) {
      const p = at + d
      if (
        road.city?.(p, 60) ||
        road.hub?.(p, 45) ||
        road.structureAt?.(p, 30) ||
        road.underpassAt?.(p, 32) ||
        road.at(p).lanes !== r.lanes ||
        road.at(p).highway !== r.highway ||
        road.stops?.some((t) => Math.abs(t.s - p) < 70)
      ) {
        length = d - 100
        break
      }
    }
    if (length < (work ? 95 : 6) || at + length < s - reach || at + length > road.length) continue
    const closed = work && r.lanes > 1
    events.push({
      s: at,
      x: r.median + 3.7 * r.lanes + (closed ? -1.85 : 1.38),
      length,
      closed,
      type: work ? 'work' : chance > 0.82 ? 'radar' : 'breakdown',
      active: noise(i + 97) > 0.39,
    })
  }
  return events
}
