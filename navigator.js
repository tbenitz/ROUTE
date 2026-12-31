import { atlas } from './network.js'
import { button } from './ui.js'
import { routes } from './data/index.js'
const order = ['66modern', '66', '66historic', '80', '90', '6', '20', '30', '50']
const labels = {
  '66modern': 'Route 66 · Interstate bypass',
  66: 'Route 66 · Preserved',
  '66historic': 'Route 66 · Historic',
  80: 'I-80',
  90: 'I-90',
}
export const tours = order.flatMap((id) => atlas(id).map((city) => ({ id, city })))
export function selection() {
  return (
    '<p>Take a real junction, explore the connected streets, then rejoin farther west. These trial drives leave your trip checkpoints intact. Pick <b>Drive</b> for manual control or <b>Ride along</b> to follow the highlighted route. Steer or brake to take over.</p><div class="citylist">' +
    order
      .map((id) => {
        const route = routes.find((r) => r.id === id)
        return (
          '<h3>' +
          (labels[id] || route.name) +
          '</h3>' +
          tours
            .map(({ id: k, city: c }, i) => {
              if (k !== id) return ''
              const a = c.off.find((g) => g[0] === c.path[0]),
                b = c.on.find((g) => g[0] === c.path.at(-1))
              const state = route.towns.find((t) => Math.abs(t[0] - c.m) < 20)?.[2] || ''
              const miles =
                c.path
                  .slice(1)
                  .reduce(
                    (d, n, j) =>
                      d +
                      Math.hypot(
                        c.points[n][0] - c.points[c.path[j]][0],
                        c.points[n][1] - c.points[c.path[j]][1],
                      ),
                    0,
                  ) / 1609.344
              return (
                '<div class="row"><span><b>' +
                c.name +
                ', ' +
                state +
                '</b><small>' +
                (c.high ? 'Exit ' + a[2] + ' → ' + b[2] : 'Through town') +
                ' · ' +
                miles.toFixed(1) +
                ' mi</small></span>' +
                button('manualTown-' + i, 'Drive', true) +
                button('guidedTown-' + i, 'Ride along') +
                '</div>'
              )
            })
            .join('')
        )
      })
      .join('') +
    '</div><p>Streets © OpenStreetMap contributors. Estimated building locations from Microsoft. The routes are simulations with simplified elevations, street widths and traffic controls.</p>'
  )
}
export function navigate(canvas, sim, city, big) {
  const c = sim.car,
    f = c.free
  city.prepare()
  const ctx = canvas.getContext('2d'),
    width = canvas.width,
    height = canvas.height
  canvas.hidden = false
  canvas.classList.toggle('largeMap', big)
  const [x, z] = f ? [f.x, f.z] : city.location(c.s, c.x)
  const yaw = f ? c.yaw : sim.road.point(c.s).a + c.yaw
  const route = f ? city.directions(f).line : city.path.map((n) => city.points[n])
  let zoom = f ? 0.49 : 0.32,
    cx = x,
    cz = z
  if (big) {
    let l = x,
      r = x,
      u = z,
      d = z
    for (const [a, b] of city.points) {
      l = Math.min(l, a)
      r = Math.max(r, a)
      u = Math.min(u, b)
      d = Math.max(d, b)
    }
    zoom = Math.min(285 / (r - l), 360 / (d - u))
    cx = (l + r) / 2
    cz = (u + d) / 2
  }
  const X = (v) => 160 + (v - cx) * zoom,
    Y = (v) => 205 + (v - cz) * zoom
  ctx.save()
  ctx.setTransform(width / 320, 0, 0, height / 410, 0, 0)
  ctx.clearRect(0, 0, 320, 410)
  ctx.fillStyle = '#152329'
  ctx.fillRect(0, 0, 320, 410)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const stroke = (col, w) => {
    ctx.strokeStyle = col
    ctx.lineWidth = w
    ctx.stroke()
  }
  ctx.beginPath()
  for (const e of city.edges) {
    const x1 = X(e.x),
      z1 = Y(e.z),
      x2 = X(e.x + e.dx),
      z2 = Y(e.z + e.dz)
    if (Math.max(x1, x2) < 0 || Math.max(z1, z2) < 0 || Math.min(x1, x2) > 320 || Math.min(z1, z2) > 410)
      continue
    ctx.moveTo(x1, z1)
    ctx.lineTo(x2, z2)
  }
  stroke('#64777d', big ? 1.1 : 5)
  ctx.beginPath()
  for (let s = city.lo; s <= city.hi; s += 30) {
    const [a, b] = city.location(s, 0)
    ctx.lineTo(X(a), Y(b))
  }
  stroke('#8ab7c8', big ? 3 : 9)
  ctx.beginPath()
  for (const [a, b] of route) ctx.lineTo(X(a), Y(b))
  stroke('#ffc35c', big ? 3.4 : 7)
  ctx.font = 'bold 20px sans-serif'
  ctx.fillStyle = '#ffe1a6'
  for (const [node, s, id] of city.off) {
    const [a, b] = city.points[node]
    if (id) ctx.fillText(id, X(a) + 8, Y(b) - 6)
  }
  const [a, b] = city.points[city.finish[0]]
  ctx.beginPath()
  ctx.arc(X(a), Y(b), 7, 0, Math.PI * 2)
  ctx.fillStyle = '#6dffa4'
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillText('N ↑', 12, 31)
  ctx.translate(X(x), Y(z))
  ctx.rotate(yaw)
  ctx.beginPath()
  ctx.moveTo(0, -16)
  ctx.lineTo(-11, 12)
  ctx.lineTo(0, 8)
  ctx.lineTo(11, 12)
  ctx.closePath()
  stroke('#0c151b', 6)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.restore()
  if (!f) {
    const next = city.off.filter((g) => g[1] > c.s - 40).sort((a, b) => a[1] - b[1])[0]
    const dir = next ? city.neighbors[next[0]].find((e) => e.a === next[0]) : null
    let turn = '↗'
    if (dir) {
      const p = sim.road.point(next[1])
      if (dir.dx * p.ca + dir.dz * p.sa < 0 && !city.high) turn = '↖'
    }
    return [
      city.name + ' · mapped',
      next
        ? turn +
          ' ' +
          (next[2] ? 'Exit ' + next[2] : 'Town street') +
          ' · ' +
          Math.max(0, Math.round((next[1] - c.s) * 3.28)) +
          ' ft'
        : 'Westbound',
    ]
  }
  const e = city.edges[f.edge]
  const wrong = e.one && Math.sin(yaw) * e.dx - Math.cos(yaw) * e.dz < 0
  let distance = 0,
    turn = ''
  for (let i = 1; i < route.length; i++) {
    const [a, b] = route[i - 1],
      [x, z] = route[i]
    distance += Math.hypot(x - a, z - b)
    if (i === route.length - 1 || distance > 450) break
    const [u, v] = route[i + 1],
      angle = Math.atan2((x - a) * (v - z) - (z - b) * (u - x), (x - a) * (u - x) + (z - b) * (v - z))
    if (Math.abs(angle) > 0.63 && distance > 5) {
      turn = (angle > 0 ? 'Right' : 'Left') + ' in ' + Math.round(distance * 3.28) + ' ft'
      break
    }
  }
  return [
    e.name.replaceAll(';', ' · '),
    wrong
      ? 'Wrong way · turn around'
      : turn ||
        (!f.visited
          ? 'Toward town center'
          : 'Rejoin ' + (city.finish[2] ? 'at ' + city.finish[2] : 'highway')),
  ]
}
