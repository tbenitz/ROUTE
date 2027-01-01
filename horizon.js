// Coarse terrain in the same east/south frame as Road.point. One tile is
// ~120 km wide. Only fetch packs touching the current viewing radius.
import * as T from 'three'
import { windbreaks } from './windbreaks.js'
import tiles from './data/relief/index.js'
const packs = new Map(),
  cache = new Map()
function memo(map, key, max, fn) {
  if (!map.has(key)) {
    if (map.size >= max) map.delete(map.keys().next().value)
    map.set(
      key,
      fn().catch((e) => {
        map.delete(key)
        throw e
      }),
    )
  }
  return map.get(key)
}
async function read(key) {
  if (!tiles[key]) return null
  return memo(cache, key, 12, async () => {
    const [pack, start, len, n] = tiles[key]
    const data = await memo(packs, pack, 6, async () => {
      const res = await fetch('data/relief/' + pack + '.bin')
      if (!res.ok) throw Error('relief ' + pack)
      return res.blob()
    })
    const stream = data
      .slice(start, start + len)
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
    const h = new Int16Array(await new Response(stream).arrayBuffer())
    if (h.length !== n * n) throw Error('Invalid relief data')
    for (let i = 1; i < h.length; i++) h[i] += h[i - 1]
    return { n, h }
  })
}
const dim = 151,
  half = 75
export class Horizon {
  constructor(scene, texture) {
    const g = new T.PlaneGeometry(1, 1, dim - 1, dim - 1)
    g.rotateX(-Math.PI / 2)
    const colors = new T.BufferAttribute(new Float32Array(dim * dim * 3), 3)
    g.setAttribute('color', colors)
    const weather = (this.visibility = { value: 1 })
    this.stands = windbreaks(scene, weather)
    const m = new T.MeshLambertMaterial({ map: texture, vertexColors: true, side: T.DoubleSide, fog: false })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.airColor = { value: scene.fog.color }
      shader.uniforms.atmosphere = weather
      shader.vertexShader =
        'varying float distanceToEye;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n distanceToEye=length(mvPosition.xyz);',
        )
      shader.fragmentShader =
        'varying float distanceToEye; uniform vec3 airColor; uniform float atmosphere;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
            vec2 p=vMapUv;
            vec3 large=texture2D(map,p*.42).rgb;
            vec3 small=texture2D(map,mat2(.8,-.6,.6,.8)*p*3.7).rgb;
            float relief=clamp((large.g*.66+small.g*.34)*2.85,.34,1.05);
            diffuseColor.rgb*=relief;
          `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
 float haze=1.-.79*exp(-distanceToEye*atmosphere/21600.);
 float foothills=1.-smoothstep(1000.,6700.,distanceToEye);
 haze=max(haze,foothills*min(.93,.54+.1*atmosphere));
 outgoingLight=mix(outgoingLight,airColor,max(haze,smoothstep(30500.,40400.,distanceToEye)));
 #include <opaque_fragment>`,
          )
    }
    this.mesh = new T.Mesh(g, m)
    this.mesh.visible = false
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }
  update(road, s, pivot, reg, w) {
    this.visibility.value = 1 + w.mist * 175 + w.rain * 10 + w.snow * 35 + w.night * 8
    this.pivot = pivot
    this.stands.update(this.anchor, pivot)
    if (this.anchor)
      this.mesh.position.set(this.anchor.x - pivot.x, this.anchor.y - pivot.y, this.anchor.z - pivot.z)
    if (Math.abs(this.last - s) < 245 && Math.hypot(this.startX - pivot.x, this.startZ - pivot.z) < 245)
      return
    this.startX = pivot.x
    this.startZ = pivot.z
    this.last = s
    this.build(road, s, reg).catch((err) => console.warn('Regional relief unavailable', err))
  }
  async build(road, s, reg) {
    const lat = (reg.lat * Math.PI) / 180,
      u = (256 * (reg.lon + 180)) / 360,
      v = 128 * (1 - Math.asinh(Math.tan(lat)) / Math.PI)
    const width = (40030000 * Math.cos(lat)) / 256,
      rad = 41500 / width
    const blocks = {}
    const tasks = []
    for (let i = Math.floor(u - rad); i <= u + rad; i++)
      for (let j = Math.floor(v - rad); j <= v + rad; j++) {
        const key = i + '-' + j
        tasks.push(read(key).then((tile) => (blocks[i * 256 + j] = tile)))
      }
    await Promise.all(tasks)
    if (this.last !== s) return
    const anchor = (this.anchor = road.point(s))
    const { position: p, color, uv } = this.mesh.geometry.attributes
    const area = road.city(s)
    const profile = []
    for (let d = -1650; d <= 2450; d += 75) profile.push(road.point(s + d))
    const axis = (i) => {
      const q = (i - half) / half
      return q * (3500 + 38000 * q * q)
    }
    const green = new T.Color(reg.desert ? 0xd1a678 : reg.prairie ? 0xabab72 : 0x708865)
    const stone = new T.Color(reg.desert ? 0xce906e : 0xb3a9a3),
      snow = new T.Color(0xfffaff),
      c = new T.Color()
    function sample(x, z) {
      const a = u + x / width,
        b = v + z / width
      const tile = blocks[Math.floor(a) * 256 + Math.floor(b)]
      let h = anchor.y - 50
      if (tile) {
        const { n, h: data } = tile
        const tx = Math.min(n - 1.001, Math.max(0, (a % 1) * n - 0.5)),
          ty = Math.min(n - 1.001, Math.max(0, (b % 1) * n - 0.5)),
          k = Math.floor(tx) + n * Math.floor(ty)
        const fx = tx % 1,
          fy = ty % 1
        h =
          2 *
          ((data[k] * (1 - fx) + data[k + 1] * fx) * (1 - fy) +
            (data[k + n] * (1 - fx) + data[k + n + 1] * fx) * fy)
      }
      return h
    }
    this.stands.build(reg, anchor, sample)
    this.stands.update(anchor, this.pivot)
    for (let j = 0; j < dim; j++)
      for (let i = 0; i < dim; i++) {
        const x = axis(i),
          z = axis(j),
          idx = i + j * dim,
          h = sample(x, z)
        let y = h - anchor.y - 8 - (x * x + z * z) / 14700000
        if (x * x + z * z < 7900000)
          for (const r of profile) {
            const d = (r.x - anchor.x - x) ** 2 + (r.z - anchor.z - z) ** 2
            if (d < 410000) y = Math.min(y, r.y - anchor.y - 22 + Math.max(0, Math.sqrt(d) - 166) * 0.58)
          }
        if (area && x * x + z * z < 112000000)
          y = Math.min(y, area.ground(x + anchor.x - area.x, z + anchor.z - area.z) - anchor.y - 6)
        p.setXYZ(idx, x, y, z)
        uv.setXY(idx, (x + anchor.x) / 370, (z + anchor.z) / 370)
        c.copy(green)
          .lerp(stone, T.MathUtils.smoothstep(h, 2450, 3640))
          .lerp(snow, T.MathUtils.smoothstep(h + Math.sin(x * 0.007 + z * 0.005) * 72, 3590, 4210))
        // The neighbouring samples already exist, avoiding two more DEM reads.
        if (i && j) {
          const slope =
            Math.abs((y - p.getY(idx - 1)) / (x - p.getX(idx - 1))) +
            Math.abs((y - p.getY(idx - dim)) / (z - p.getZ(idx - dim)))
          c.lerp(
            stone,
            0.76 * T.MathUtils.smoothstep(slope, 0.31, 1.26) * (1 - T.MathUtils.smoothstep(h, 3470, 4230)),
          )
        }
        color.setXYZ(idx, c.r, c.g, c.b)
      }
    for (const attr of [p, color, uv]) attr.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
    this.mesh.visible = true
    const pivot = this.pivot
    this.mesh.position.set(anchor.x - pivot.x, anchor.y - pivot.y, anchor.z - pivot.z)
  }
  dispose() {
    this.last = null
    this.stands.dispose()
    this.mesh.removeFromParent()
    this.mesh.material.dispose()
    this.mesh.geometry.dispose()
  }
}
