// Integrate local tangents instead of projecting an entire continent into one plane.
import { decode } from './data/index.js'
self.onmessage = async ({ data: id }) => {
  try {
    const [json, elevation] = await Promise.all([
      fetch('./data/' + id + '.json').then((r) => r.json()),
      fetch('./data/' + id + '.dem').then((r) => (r.ok ? r.arrayBuffer() : null)),
    ])
    const pts = decode(json.line),
      rad = Math.PI / 180,
      stride = 5
    const d = new Float64Array(pts.length),
      angles = new Float64Array(pts.length)
    let length = 0,
      raw = 0
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        [c, e] = pts[i],
        dy = (c - a) * rad,
        dx = (e - b) * rad
      length +=
        12742000 *
        Math.asin(Math.sqrt(Math.sin(dy / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dx / 2) ** 2))
      d[i] = length
      let h = Math.atan2(dx * Math.cos(((a + c) * rad) / 2), dy)
      raw += Math.atan2(Math.sin(h - raw), Math.cos(h - raw))
      angles[i] = raw
    }
    const count = Math.ceil(length / stride) + 1
    const x = new Float64Array(count),
      z = new Float64Array(count),
      heading = new Float32Array(count)
    const prefix = new Float64Array(count + 1)
    let j = 1
    for (let i = 0; i < count; i++) {
      while (j < d.length - 1 && d[j] < i * stride) j++
      prefix[i + 1] = prefix[i] + angles[j]
    }
    // Round corners over a short wheel-friendly approach without altering chainage.
    for (let i = 0; i < count; i++) {
      let lo = Math.max(0, i - 5),
        hi = Math.min(count, i + 6)
      let a = (prefix[hi] - prefix[lo]) / (hi - lo)
      heading[i] = a
      if (i) {
        const mid = (a + heading[i - 1]) * 0.5
        x[i] = x[i - 1] + Math.sin(mid) * stride
        z[i] = z[i - 1] - Math.cos(mid) * stride
      }
    }
    const xy = new Float64Array(pts.flat())
    self.postMessage(
      {
        length,
        stride,
        x,
        z,
        d,
        xy,
        heading,
        elevation,
        structures: json.structures || [],
        parkRoad: json.parkRoad,
        junctions: json.junctions || [],
        freeway: json.freeway || [],
      },
      [x, z, d, xy, heading].map((a) => a.buffer),
    )
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
