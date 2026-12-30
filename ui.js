const marks = {
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  radio:
    'M4 8h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2v-9q0-2 2-2ZM3 8l15-6M6 12h6m-6 4h4M19 15a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0',
  save: 'M5 4a2 2 0 0 1 2-2h10q2 0 2 2v18l-7-5-7 5z',
  keys: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
  gear: 'M10 2h4l.7 2.4 2 .9L19 4l2.2 3-1.5 2.1.5 2.1L22 12v3l-2.5.6-1.1 1.9.6 2.2-3 1.7-1.9-1.6H10l-2 1.6-3-1.7.7-2.2-1.1-1.9L2 15v-3l1.8-.8.5-2.1L2.8 7 5 4l2.3 1.3 2-.9zM15.6 12a3.6 3.6 0 1 0-7.2 0 3.6 3.6 0 0 0 7.2 0',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  x: 'M5 5l14 14M5 19 19 5',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  route:
    'M7 4h11a4 4 0 1 1 0 8H6a4 4 0 1 0 0 8h11m5 0a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0M7 4a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0',
  clock: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M12 6v6l4 2',
  wheel: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M2.4 10q9.6-3 19.2 0M2 12q8-.5 8 9.5m12-9.5q-8-.5-8 9.5M11 12h2',
  arrow: 'M2 12h20m-6-6 6 6-6 6',
  fuel: 'M4 21V5q0-2 2-2h7v18m-11 0h13M4 11h9m0 3h2q2 0 2 2v1a2 2 0 0 0 4 0V8l-4-4m4 7h-2q-1 0-1-1V6',
  pause: 'M8 5v14m8-14v14',
  car: 'M3 14l2-6q.6-2 3-2h8q2.4 0 3 2l2 6v5h-3v-2H6v2H3zM5 11h14M7 14h.1m10 0h.1',
}
export const icon = (name) =>
  '<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="' + marks[name] + '"/></svg>'
document.querySelectorAll('[data-i]').forEach((el) => (el.innerHTML = icon(el.dataset.i)))
export function shield(id) {
  const i = ['90', '80'].includes(id),
    num = id.slice(0, 2),
    path = i
      ? 'M4 8Q16 9 29 3Q42 9 54 8Q61 46 29 57Q-3 46 4 8Z'
      : 'M3 9L11 2Q20 7 29 2Q39 7 47 2L55 9Q49 17 53 28Q59 46 39 50L29 56L19 50Q-1 46 5 28Q9 17 3 9Z'
  return (
    '<svg class="shield" viewBox="0 0 58 59" aria-hidden="true"><path d="' +
    path +
    '" stroke="white" stroke-width="2.8" fill="' +
    (i ? '#23539d' : '#15191c') +
    '"/>' +
    (i
      ? '<path d="M5 9Q16 10 29 4Q42 10 53 9L53 20H5Z" fill="#c73230" stroke="white" stroke-width="1"/>'
      : '<path d="' +
        path +
        '" transform="translate(2.9 2.9) scale(.9)" fill="#fbfbf6"/><path d="M9 20H49" stroke="#15191c" stroke-width="1.7"/>') +
    '<g text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" fill="' +
    (i ? 'white' : '#171a1b') +
    '"><text x="29" y="16.6" font-size="' +
    (i ? 6.4 : 10) +
    '">' +
    (i ? 'INTERSTATE' : num === '66' ? 'ROUTE' : 'U S') +
    '</text><text x="29" y="43" style="font-family:Tall,Arial" font-size="30">' +
    num +
    '</text></g></svg>'
  )
}
export const $ = (id) => document.getElementById(id)
export const button = (act, text, primary = false) =>
  '<button class="' + (primary ? 'primary' : 'button') + '" data-do="' + act + '">' + text + '</button>'
export const miles = (n) =>
  (n / 1609.344).toLocaleString('en-US', { maximumFractionDigits: n < 160934 ? 1 : 0 }) + ' mi'
export const place = (t) => t[1] + ', ' + t[2]
export function chart(r, point, start = 0, end = Infinity) {
  const pos = ([lat, lon]) => [(310 + (lon + 96) * 10).toFixed(1), (140 + (37.5 - lat) * 10.5).toFixed(1)]
  const pts = r.overview.map(pos),
    dot = ([x, y], fill) =>
      '<circle cx="' + x + '" cy="' + y + '" r="4.3" fill="' + fill + '" stroke="#141619" stroke-width="1.5"/>'
  const lengths = [0]
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = r.overview[i - 1],
      [c, d] = r.overview[i]
    lengths.push(lengths[i - 1] + Math.hypot(a - c, (b - d) * Math.cos(((a + c) * Math.PI) / 360)))
  }
  const sample = (m) => {
    let d = lengths.at(-1) * Math.max(0, Math.min(1, m / (r.miles * 1609.344)))
    const i = Math.max(
        1,
        lengths.findIndex((x) => x >= d),
      ),
      f = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)
    return pts[i].map((x, j) => Math.min(1, f) * x + (1 - Math.min(1, f)) * pts[i - 1][j])
  }
  const first = sample(start),
    last = sample(end)
  let mid = pts.filter((p, i) => {
    const m = (lengths[i] / lengths.at(-1)) * r.miles * 1609.344
    return start < m && m < end
  })
  const line = (points, color) =>
    '<polyline points="' +
    points.map((a) => a.join(',')).join(' ') +
    '" fill="none" stroke-width="3.3" stroke="' +
    color +
    '" stroke-linejoin="round"/>'
  return (
    '<div class="map"><svg viewBox="0 0 620 280">' +
    line(pts, '#79838c') +
    line([first, ...mid, last], '#ffbe47') +
    dot(first, '#ffbe47') +
    dot(last, '#fff') +
    (point ? dot(pos(point), '#5bffe9') : '') +
    '</svg></div>'
  )
}
