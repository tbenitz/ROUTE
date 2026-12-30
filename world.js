import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { clamp, mix, rand, MILE } from './road.js'
const V = T.Vector3,
  pi = Math.PI,
  loader = new GLTFLoader(),
  textures = new T.TextureLoader()
const asphalt = new T.MeshStandardMaterial({ color: 0xb9b5b1, roughness: 0.93, side: T.DoubleSide })
const box = new T.BoxGeometry(),
  quad = new T.PlaneGeometry(),
  cone = new T.CylinderGeometry(0.05, 0.27, 1, 9)
const paint = new T.MeshLambertMaterial({ color: 0xf7f5e8, side: T.DoubleSide })
const stripe = new T.MeshLambertMaterial({ color: 0xffbd26, side: T.DoubleSide })
const pale = new T.MeshLambertMaterial({ color: 0xaaa9a1, side: T.DoubleSide })
const steel = new T.MeshStandardMaterial({ color: 0x67737d, metalness: 0.39 })
const water = new T.MeshStandardMaterial({ color: 0x428497, metalness: 0.23, roughness: 0.18, side: T.DoubleSide })
const dark = new T.MeshLambertMaterial({ color: 0x28282a, side: T.DoubleSide })
const orange = new T.MeshLambertMaterial({ color: 0xff591b, emissive: 0x511700 })
const grassMap = {},
  plants = new T.MeshLambertMaterial({
    alphaTest: 0.36,
    side: T.DoubleSide,
    vertexColors: true,
    emissive: 0x3c4236,
  })
const props = {},
  nightGlass = [],
  templates = new Map()
const lamps = new T.MeshBasicMaterial({ color: 0xffeed2 })
function tex(file, color = true) {
  let t = textures.load('assets/' + file)
  if (color) t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
// Longitudinal surface noise varies reflectivity. Two packed wheel paths
// leave wet slush between the brighter snow banks and the center of a lane.
const surfaceState = {
  snowDepth: { value: 0 },
  waterFilm: { value: 0 },
  roadDivider: { value: 0 },
  edgeDistance: { value: 0 },
}
asphalt.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, surfaceState)
  shader.fragmentShader =
    'uniform float snowDepth,waterFilm,roadDivider,edgeDistance;\n' +
    shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
  #include <map_fragment>
  vec2 roadUV = vMapUv*5.;
  float lane = abs(roadUV.x)-roadDivider;
  float patchVar=texture2D(map,vMapUv*vec2(.74,.24)+vec2(.119,.646)).g;
  float wear=abs(abs(mod(lane+.01*sin(roadUV.y*1.3),3.7)-1.85)-.81);
  float tracks=1.-smoothstep(.085,.245,wear+.025*sin(roadUV.y*7.));
  float bank=smoothstep(-.36,.9,abs(roadUV.x)-edgeDistance);
  float wetPatch=smoothstep(.06,.27,patchVar)*waterFilm;
  float flake=clamp((snowDepth*(1.02+.55*bank)-.23*tracks+.05*sin(roadUV.x*11.)+.42*(patchVar-.18))*1.15,0.,1.);
  diffuseColor.rgb *= (1.-tracks*.105)*(1.-wetPatch*.42);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.735,.79),smoothstep(.03,.96,flake)*min(1.,snowDepth*4.)*(1.-tracks*.59));
  `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
  #include <roughnessmap_fragment>
  roughnessFactor = mix(max(.045,roughnessFactor-wetPatch*.72),.81,snowDepth*.75);
  `,
      )
}
let prepared = false
function init() {
  if (prepared) return
  prepared = true
  asphalt.map = tex('asphalt_02color.webp')
  asphalt.normalMap = tex('asphalt_02normal.webp', false)
  asphalt.normalScale.set(0.37, 0.37)
  plants.map = tex('grove.webp')
  plants.map.anisotropy = 1
  plants.emissiveMap = plants.map
  // Small periodic normals for wind ripples, animated without vertex uploads.
  const pixels = new Uint8Array(128 * 128 * 4)
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const u = (x * pi) / 64,
        v = (y * pi) / 64,
        i = (y * 128 + x) * 4
      const swell = Math.sin(4 * u + 5 * v) + 0.6 * Math.sin(9 * u - 11 * v + Math.cos(6 * v))
      const chop = Math.cos(4 * u + 11 * v + 2 * swell) + 0.6 * Math.sin(7 * u + 29 * v)
      pixels.set([128 + 13 * swell, 128 + 18 * chop, 250, 255], i)
    }
  const wave = (water.normalMap = new T.DataTexture(pixels, 128, 128))
  wave.wrapS = wave.wrapT = T.RepeatWrapping
  wave.minFilter = T.LinearMipMapLinearFilter
  wave.magFilter = T.LinearFilter
  wave.generateMipmaps = true
  wave.needsUpdate = true
  water.normalScale.set(0.7, 0.72)
  water.roughness = 0.25
  water.color.set(0x386573)

  for (let m of ['grass_ground', 'withered_grass', 'rock_face', 'dry_ground_rocks'])
    grassMap[m] = new T.MeshLambertMaterial({ map: tex(m + 'color.webp'), side: T.DoubleSide })
}
function model(key) {
  if (!props[key])
    props[key] = loader.loadAsync('props/' + key + '.glb').then((g) => {
      const o = g.scene
      if (key.startsWith('crowd')) return g
      const plant = /tree_|shrub/.test(key)
      let tree = plant ? o.children[0] : o
      if (plant) {
        tree.removeFromParent()
        tree.position.set(0, 0, 0)
      }
      const b = new T.Box3().setFromObject(tree),
        mid = b.getCenter(new V()),
        size = b.getSize(new V())
      let parts = []
      tree.updateMatrixWorld(true)
      tree.traverse((ch) => {
        if (!ch.isMesh) return
        // Quantized glTF positions are unsigned integers. Bake transforms into
        // floats before centering, otherwise negative offsets wrap to 65535.
        const geo = ch.geometry.clone()
        for (const attr of ['position', 'normal']) {
          const src = geo.getAttribute(attr)
          if (!src || src.array instanceof Float32Array) continue
          const out = new T.BufferAttribute(new Float32Array(src.count * 3), 3)
          for (let i = 0; i < src.count; i++) out.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i))
          geo.setAttribute(attr, out)
        }
        geo.applyMatrix4(ch.matrixWorld).translate(-mid.x, -b.min.y, -mid.z)
        geo.computeBoundingBox()
        geo.computeBoundingSphere()
        const mat = ch.material
        mat.envMapIntensity = 0.32
        if (plant) {
          mat.side = T.DoubleSide
          mat.alphaTest = 0.42
          mat.transparent = false
        }
        if (/office|apartment|skyscraper|storefront|gas-station/.test(key)) {
          mat.emissiveMap = mat.map
          mat.emissive.set(0xffca7a)
          mat.emissiveIntensity = 0.01
          nightGlass.push(mat)
        }
        parts.push({ geo, mat })
      })
      return { size, parts }
    })
  return props[key]
}
class Surface {
  constructor() {
    this.p = []
    this.uv = []
    this.i = []
    this.colors = []
  }
  panel(a, b, c, d, u, v, U, V, tint) {
    const i = this.p.length / 3
    for (let p of [a, b, c, d]) {
      this.p.push(p.x, p.y, p.z)
      if (tint) this.colors.push(...tint)
    }
    this.uv.push(u, v, U, v, U, V, u, V)
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  finish(parent, material, shadow = false) {
    if (!this.i.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    if (this.colors.length) g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.i)
    g.computeVertexNormals()
    const m = new T.Mesh(g, material)
    m.userData.single = true
    m.receiveShadow = true
    m.castShadow = shadow
    parent.add(m)
    return m
  }
}
function signMaterial(title, sub, color) {
  const id = title + '|' + sub + color
  if (templates.has(id)) return templates.get(id)
  let c = document.createElement('canvas')
  c.width = 512
  c.height = 220
  let x = c.getContext('2d')
  x.fillStyle = color
  x.fillRect(0, 0, 512, 220)
  x.strokeStyle = '#fff'
  x.lineWidth = 7
  x.strokeRect(9, 9, 494, 202)
  x.fillStyle = color === '#fafafa' ? '#16191b' : 'white'
  x.textAlign = 'center'
  x.font = 'bold ' + (sub ? 64 : 84) + 'px Arial'
  x.fillText(title, 256, sub ? 92 : 139, 459)
  if (sub) {
    x.font = 'bold 53px Arial'
    x.fillText(sub, 256, 172, 460)
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const m = new T.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x404040 })
  m.userData.refs = 0
  templates.set(id, m)
  m.userData.id = id
  return m
}
function mesh(group, geo, mat, pos, w, h, d, rot = 0) {
  const m = new T.Mesh(geo, mat)
  m.position.copy(pos)
  m.scale.set(w, h, d)
  m.rotation.y = rot
  m.receiveShadow = true
  group.add(m)
  return m
}
// Sweep the lining, barriers and deck along the same cross sections as the
// pavement. Each material is submitted once per chunk, including the lights.
const lining = new T.MeshBasicMaterial({ color: 0xa3a19b, side: T.DoubleSide })
const arch = new T.MeshLambertMaterial({ color: 0x50555c, emissive: 0x1c1813, side: T.DoubleSide })
const concrete = new T.MeshLambertMaterial({ color: 0x8e8f8d, side: T.DoubleSide })
const beacon = new T.MeshBasicMaterial({ color: 0xffc469, side: T.DoubleSide, toneMapped: false })
const led = new T.MeshBasicMaterial({ color: 0xfff6df, side: T.DoubleSide, toneMapped: false })
function buildLining() {
  if (lining.map) return
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const x = canvas.getContext('2d')
  for (let y = 0; y < 256; y += 12)
    for (let u = 0; u < 512; u += 32) {
      let k = 141 + Math.floor(rand(u + y * 8) * 19)
      x.fillStyle = 'rgb(' + k + ',' + k + ',' + (k - 7) + ')'
      x.fillRect(u, y, 31.4, 11.4)
    }
  x.fillStyle = '#445b5f'
  x.fillRect(0, 152, 512, 26)
  x.fillStyle = '#cf7a2c'
  x.fillRect(0, 152, 512, 5)
  let g = x.createRadialGradient(256, 12, 0, 256, 18, 255)
  g.addColorStop(0, 'rgba(255,240,197,.9)')
  g.addColorStop(0.54, 'rgba(48,42,35,.18)')
  g.addColorStop(1, 'rgba(15,17,19,.66)')
  x.fillStyle = g
  x.fillRect(0, 0, 512, 256)
  const tex = (lining.map = new T.CanvasTexture(canvas))
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
}
function construction(root, road, local, spans, s, end) {
  if (!spans.length) return
  buildLining()
  const cement = new Surface(),
    tiles = new Surface(),
    vault = new Surface(),
    white = new Surface(),
    amber = new Surface(),
    metal = new Surface(),
    river = new Surface(),
    cliff = new Surface(),
    seam = new Surface()
  const endcap = (p, w, h) => {
    const P = (x, y) => local(p, x, y)
    for (let k of [-1, 1]) {
      cement.panel(P(k * w, -0.2), P(k * (w + 2), -0.2), P(k * (w + 2), h + 1.7), P(k * w, h + 1.7), 0, 0, 1, 1)
      for (let j = 0; j < 9; j++) {
        let a = (j * pi) / 18,
          b = ((j + 1) * pi) / 18,
          l = k * w * Math.cos(a),
          r = k * w * Math.cos(b)
        cement.panel(
          P(l, 4.85 + 2.95 * Math.sin(a)),
          P(l, h + 1.7),
          P(r, h + 1.7),
          P(r, 4.85 + 2.95 * Math.sin(b)),
          0,
          0,
          1,
          1,
        )
      }
      cliff.panel(
        P(k * (w + 2), -0.2),
        P(k * (w + 18), -0.2),
        P(k * (w + 7), h + 1.4),
        P(k * (w + 2), h + 1.7),
        0,
        0,
        2,
        1,
      )
    }
  }
  for (const [from, to, kind] of spans) {
    const tunnel = kind === 'tunnel',
      lo = 3 * Math.floor(from / 3),
      hi = 3 * Math.ceil(to / 3)
    let width = 0
    if (tunnel) for (let m = lo; m <= hi + 24; m += 24) width = Math.max(width, road.at(m).edge + 3.45)
    for (let m = Math.max(lo, s); m < Math.min(hi, end); m += 3) {
      const a = road.point(m),
        b = road.point(m + 3)
      const A = (x, h) => local(a, x, h),
        B = (x, h) => local(b, x, h)
      const wall = (surf, x, y, X, h) => {
        surf.panel(A(x, y), B(X, y), B(X, h), A(x, h), 0, 0, 1, 1)
      }
      const panel = (surf, x, h, y, H, X = x, Y = y, scale = 4) =>
        surf.panel(A(x, h), A(y, H), B(Y, H), B(X, h), x / scale, (m - s) / scale, y / scale, (m + 3 - s) / scale)
      const w = tunnel ? width : road.at(m).edge + 2.93,
        W = tunnel ? width : road.at(m + 3).edge + 2.93
      const r = road.at(m),
        R = road.at(m + 3)
      if (tunnel) {
        if (m === lo) endcap(a, w, 7.8)
        if (m + 3 === hi) endcap(b, w, 7.8)
        for (let k = 0; k < 18; k++) {
          const u = (k * pi) / 18,
            v = ((k + 1) * pi) / 18
          panel(vault, w * Math.cos(u), 4.85 + 2.95 * Math.sin(u), w * Math.cos(v), 4.85 + 2.95 * Math.sin(v))
        }
        panel(cement, -w - 2, 9.5, w + 2, 9.5)
      } else {
        const riverWidth = Math.min(540, Math.max(110, (to - from) * 0.9))
        river.panel(
          A(-riverWidth, -8.25),
          A(riverWidth, -8.25),
          B(riverWidth, -8.25),
          B(-riverWidth, -8.25),
          0,
          (m - lo) / 18,
          riverWidth / 13,
          (m - lo + 3) / 18,
        )
        if (m === lo || m + 3 === hi) {
          const P = m === lo ? A : B
          cliff.panel(P(-172, -0.15), P(172, -0.15), P(172, -10), P(-172, -10), 0, 0, 40, 1)
        }
        panel(vault, -w, -0.93, w, -0.93, -W, W)
        if (m % 42 === 0) {
          const p = local(a, 0, -5)
          mesh(root, box, concrete, p, w * 1.44, 9, 1.8, -a.a)
        }
      }
      for (let side of [-1, 1]) {
        const x = side * w,
          X = side * W
        panel(cement, side * (r.edge + 1), -0.06, x + side * 0.55, -0.06, side * (R.edge + 1), X + side * 0.55)
        wall(cement, x, -0.09, X, 0.79)
        panel(cement, x, 0.79, x + side * 0.45, 0.79, X, X + side * 0.45)
        wall(cement, x + side * 0.45, -0.93, X + side * 0.45, 0.79)
        if (m % 15 === 0)
          panel(amber, x - side * 0.035, 0.56, x - side * 0.035, 0.65, X - side * 0.035, X - side * 0.035)
        if (tunnel) {
          tiles.panel(A(x, 0.78), B(X, 0.78), B(X, 4.86), A(x, 4.86), (m - s) / 15, 0, (m + 3 - s) / 15, 1)
          panel(metal, x - side * 0.09, 4.25, x - side * 0.09, 4.35)
          const lightX = x * 0.77
          panel(metal, lightX - 0.25, 6.36, lightX + 0.25, 6.36)
          if (m % 15 === 6) panel(white, lightX - 0.16, 6.32, lightX + 0.16, 6.32)
          panel(cliff, x + side * 1.6, 9.5, x + side * 15, -0.4)
        } else {
          const post = (surf, y, h) =>
            panel(surf, x + side * 0.13, y, x + side * 0.13, y + h, X + side * 0.13, X + side * 0.13)
          post(metal, 1.03, 0.11)
          post(metal, 1.29, 0.11)
          metal.panel(
            A(x + side * 0.13, 0.79),
            local(road.point(m + 0.14), x + side * 0.13, 0.79),
            local(road.point(m + 0.14), x + side * 0.13, 1.39),
            A(x + side * 0.13, 1.39),
            0,
            0,
            1,
            1,
          )
          if (m % 60 === 0 && to - from > 255) {
            mesh(root, box, steel, A(x + side * 0.3, 4.2), 0.14, 8, 0.14, -a.a)
            mesh(root, box, steel, A(x - side * 0.62, 8.15), 2, 0.12, 0.16, -a.a)
            mesh(root, box, lamps, A(x - side * 1.42, 8.06), 0.65, 0.1, 0.26, -a.a)
          }
        }
      }
      if (!tunnel && m % 36 === 0) {
        const c = road.point(m + 0.13)
        seam.panel(A(-w, 0.011), A(w, 0.011), local(c, w, 0.011), local(c, -w, 0.011), 0, 0, 1, 1)
      }
    }
  }
  cement.finish(root, concrete)
  tiles.finish(root, lining)
  vault.finish(root, arch, true)
  white.finish(root, led)
  amber.finish(root, beacon)
  metal.finish(root, dark)
  river.finish(root, water)
  cliff.finish(root, grassMap.rock_face)
  seam.finish(root, dark)
}

const chunkLength = 150
class Chunk {
  constructor(world, index) {
    const sim = world.sim,
      road = sim.road,
      s = index * chunkLength,
      end = s + chunkLength,
      mid = s + 75,
      region = road.region(mid),
      origin = road.point(mid)
    this.origin = origin
    this.index = index
    this.root = new T.Group()
    this.active = true
    this.signals = []
    this.walkers = []
    this.specs = []
    this.detail = null
    this.peds = []
    const root = this.root,
      local = (p, l = 0, h = 0) => new V(p.x - origin.x + l * p.ca, p.y - origin.y + h, p.z - origin.z + l * p.sa)
    const loc = (m, l, h) => local(road.point(m), l, h),
      add = (key, m, l, scale, rotation = 0, mode = 'y', offset = 0) =>
        this.specs.push([key, loc(m, l, offset), scale, -road.point(m).a + rotation, mode])
    const spans = (road.structures || []).filter(([from, to]) => from < end + 120 && to > s - 120)
    const onSpan = (m, pad = 0) => spans.some(([from, to]) => m >= from - pad && m < to + pad)
    construction(root, road, local, spans, s, end)
    const stops = road.stops.filter((o) => !onSpan(o.s, 18) && o.s >= s - 65 && o.s < end + 65)
    const crossings = road.junctions.filter((j) => !onSpan(j[0], 65) && j[0] >= s - 70 && j[0] < end + 100)
    const bitumen = new Surface(),
      lines = new Surface(),
      yellow = new Surface(),
      ground = new Surface(),
      center = new Surface(),
      verge = new Surface(),
      coast = new Surface(),
      leaf = new Surface(),
      banks = new Surface()
    const { urban, alpine, field, desert, evergreen, coast: shore, highway } = region
    const city = urban > 0.35,
      coastSide = region.lon < -117 ? 1 : -1
    const amp = city ? 0.25 : alpine ? 12 : field ? 0.55 : desert ? 4 : 3
    const relief = (m, side, x) =>
      Math.max(
        -9,
        (Math.sin(m * 0.023 + side * 4) + Math.sin(m * 0.013 - side * 2) * 0.65 + 1) *
          amp *
          0.7 *
          clamp((x - 21) / 54) +
          (x > 50 ? (road.terrain(m, side > 0 ? 1 : 2) - road.terrain(m)) * 0.05 * clamp((x - 50) / 95) : 0),
      ) - 0.16
    const info = (m) => {
      const p = road.point(m),
        r = road.at(m),
        edge = (road.at(m - 25).edge + r.edge * 2 + road.at(m + 25).edge) * 0.25
      const service = stops.some((o) => o.type === 'service' && Math.abs(m - o.s) < 32)
      return { p, r, edge, service }
    }
    for (let m = s; m < end; m += 3) {
      let a = info(m),
        b = info(m + 3)
      const strip = (dst, l, r, y = 0.014, L = l, R = r, Y = y, uv = 6) => {
        dst.panel(
          local(a.p, l, y),
          local(a.p, r, y),
          local(b.p, R, Y),
          local(b.p, L, Y),
          l / uv,
          (m - s) / uv,
          r / uv,
          (m + 3 - s) / uv,
        )
      }
      strip(bitumen, -a.edge - 2, a.edge + (a.service ? 7 : 2), 0, -b.edge - 2, b.edge + (b.service ? 7 : 2), 0, 5)
      const span = onSpan(m + 1.5, 1.49)
      const junction = stops.some((o) => o.type !== 'service' && Math.abs(m + 1 - o.s) < 5)
      if (a.r.highway && !junction) strip(center, -1.57, 1.57, 0.025)
      for (let side of [-1, 1]) {
        const A = a.edge,
          B = b.edge
        if (!junction) {
          let l = side * A,
            L = side * B
          strip(lines, l - 0.08, l + 0.08, 0.019, L - 0.08, L + 0.08)
          if (a.r.lanes === 2 && m % 12 === 0)
            strip(
              lines,
              l - side * 3.7 - 0.09,
              l - side * 3.7 + 0.09,
              0.025,
              L - side * 3.7 - 0.09,
              L - side * 3.7 + 0.09,
            )
          const y = side * a.r.median
          strip(yellow, y - 0.063, y + 0.063, 0.032)
        }
        if (span) continue
        const dip = side === coastSide && shore && !city
        let prev = side * (A + 1.96),
          next = side * (B + 1.96),
          ph = -0.05,
          nh = -0.05
        if (city && !a.service && !junction)
          strip(verge, side * (A + 2), side * (A + 5.5), 0.09, side * (B + 2), side * (B + 5.5))
        const kh = Math.min(1, 1 / (Math.abs(a.r.curve) * 55 + 0.01))
        for (let width of [7, 18, 38, 75, 162]) {
          const xx = (A + 2 + width * kh) * side,
            xx2 = (B + 2 + width * kh) * side
          const h = dip ? -Math.min(10, width * 0.14) : relief(m, side, Math.abs(xx)),
            h2 = dip ? -Math.min(10, width * 0.14) : relief(m + 3, side, Math.abs(xx2))
          const dest = alpine && width > 38 ? banks : ground
          dest.panel(
            local(a.p, prev, ph),
            local(a.p, xx, h),
            local(b.p, xx2, h2),
            local(b.p, next, nh),
            prev / 10,
            (m - s) / 10,
            xx / 10,
            (m + 3 - s) / 10,
          )
          prev = xx
          next = xx2
          ph = h
          nh = h2
        }
        if (dip) strip(coast, side * 19, side * 900, -2)
      }
      if (stops.some((o) => o.type !== 'service' && Math.abs(m - o.s + 6) <= 1.5)) {
        strip(lines, 0, a.edge, 0.035)
        for (let k = -a.edge; k < a.edge; k += 1) strip(lines, k, k + 0.46, 0.048)
      }
    }
    bitumen.finish(root, asphalt)
    lines.finish(root, paint)
    yellow.finish(root, stripe)
    center.finish(root, pale)
    verge.finish(root, pale)
    ground.finish(root, grassMap[desert ? 'dry_ground_rocks' : field && !city ? 'withered_grass' : 'grass_ground'])
    banks.finish(root, grassMap.rock_face)
    coast.finish(root, water)
    const billboard = (a, x, h, size, tile, w = size, tint = [1, 1, 1]) => {
      let p = road.point(a),
        u = (tile % 4) * 0.25 + 0.001,
        v = 0.75 - Math.floor(tile / 4) * 0.25 + 0.001
      let l = local(p, x - w * 0.5, h),
        r = local(p, x + w * 0.5, h)
      leaf.panel(
        l,
        r,
        r.clone().add(new V(0, size, 0)),
        l.clone().add(new V(0, size, 0)),
        u,
        v,
        u + 0.248,
        v + 0.248,
        tint,
      )
    }
    const sign = (m, x, text, sub = '', color = '#116444', w = 4.7, h = 2.05, y = 3.35) => {
      if (onSpan(m, 4)) return
      let p = road.point(m),
        mat = signMaterial(text, sub, color)
      mat.userData.refs++
      mesh(root, quad, mat, local(p, x, y), w, h, 1, -p.a)
      mesh(root, box, steel, local(p, x, y * 0.47), 0.108, y, 0.108, -p.a)
    }
    const blocked = (m) =>
      onSpan(m, 21) ||
      stops.some((o) => Math.abs(m - o.s) < (o.type === 'service' ? 38 : 13)) ||
      crossings.some(([k, , kind]) => Math.abs(m - k) < 16 && kind !== 'lanes')
    for (let side of [-1, 1]) {
      const sea = side === coastSide && shore && !city
      for (let j = 0; j < 5; j++) {
        let m = s + 14 + j * 30,
          h = rand(index * 51 + j * 3 + side),
          r = road.at(m)
        if (sea || blocked(m)) continue
        if (city || h < urban + 0.04) {
          let tall = urban > 0.7 && r.town[3] > 75000
          const names = tall
            ? [
                'glass-office-building',
                'modern-apartment-building',
                'glass-skyscraper-tower',
                'downtown-storefront-row',
                'corner-cafe-building',
              ]
            : field
              ? ['red-wooden-barn', 'house-with-garage', 'suburban-family-house', 'wooden-water-tower']
              : [
                  'house-with-garage',
                  'suburban-family-house',
                  'corner-cafe-building',
                  'roadside-motel',
                  'modern-apartment-building',
                ]
          let key = names[Math.floor(rand(j + index * 31 + side * 5) * names.length)]
          add(key, m, side * (r.edge + 18 + h * 4), tall ? 19 : 15, (-side * pi) / 2, 'foot', -0.35)
          if (city && h > 0.42 && j !== 0)
            add('tree_small_02', m - 9, side * (r.edge + 6.8), 5.9 + h * 2, h * 5, 'y', -0.2)
          if (tall)
            for (let k = 0; k < 3; k++)
              billboard(
                m + 9 * k,
                side * (55 + k * 20),
                -2,
                30 + rand(m + k * 2) * 83,
                rand(m + k) > 0.5 ? 12 : 13,
              )
        } else if ((alpine && h > 0.33) || (desert && h > 0.78))
          add('rock_face_01', m, side * (r.edge + 18 + h * 13), 6 + 11 * rand(m + side), h * 4, 'foot', -1)
        else if (h < 0.51 && !field && !desert)
          add(evergreen ? 'pine_tree_01' : 'tree_small_02', m, side * (r.edge + 7), 7 + h * 12, h * 9, 'y', -0.22)
        else if (h > 0.68)
          add(desert ? 'rock_09' : 'shrub_02', m, side * (r.edge + 5.8), 0.7 + h * 1.5, h * 6, 'foot', -0.22)
      }
      if (!sea && !city)
        for (let j = 0; j < 112; j++) {
          const k = side * 213 + j + index * 13,
            a = s + rand(k) * 150,
            x = road.at(a).edge + 2.5 + rand(k + 293) * 5
          if (!blocked(a))
            billboard(
              a,
              x * side,
              -0.23,
              0.59 + rand(k + 33) * 0.48,
              desert ? 8 : 9,
              1.1 + rand(k + 67) * 0.77,
              desert || field ? [1.6, 1.38, 0.72] : [1.22, 1.39, 0.87],
            )
        }
      if (!sea)
        for (let j = 0; j < (city ? 22 : field ? 39 : desert ? 85 : 178); j++) {
          const key = index * 8347 + side * 250 + j,
            m = s + rand(key) * 150,
            t = rand(key + 303),
            r = road.at(m),
            x = r.edge + 4 + Math.pow(rand(key + 276), 1.5) * 100
          if (onSpan(m, 14) || (x < 27 && (city || blocked(m)))) continue
          let size, id
          if (desert) {
            id = t > 0.966 && x > 35 ? 11 : t > 0.9 ? 5 : t > 0.49 ? 7 : 8
            size = id === 11 ? 12 + rand(key) * 11 : id === 5 ? 5 : 1.5
          } else if (field) {
            id = t > 0.9 ? 3 : t > 0.75 ? 6 : 9
            size = id === 3 ? 14 : id === 6 ? 3 : 1.2
          } else if (x < 15) {
            id = t > 0.5 ? 7 : 9
            size = 1.4
          } else {
            id = evergreen ? Math.floor(t * 2) : t < 0.45 ? 3 : t < 0.76 ? 2 : 4
            size = 9 + rand(key + 701) * 15
          }
          const h = relief(m, side, x) - 0.3
          const tint = rand(key + 331) * 0.49 + 0.64
          billboard(m, side * x, h, size, id, size * (0.87 + t * 0.32), [
            tint * (t > 0.85 ? 1.28 : 1),
            tint,
            tint * 0.88,
          ])
        }
      for (let j = 0; j < 3; j++) {
        let m = s + j * 50 + 24,
          ed = road.at(m).edge
        if (city && !blocked(m)) {
          add('modern-led-street-light', m, side * (ed + 2.7), 7.3, (side * pi) / 2)
          mesh(root, box, lamps, loc(m, side * (ed + 2.35), 7.05), 0.32, 0.18, 0.67)
          if (side === 1 && j === 0) {
            add('bus-stop-shelter', m + 5, ed + 4.5, 3.9, -pi / 2, 'foot')
            this.peds.push([m, ed + 3.5])
          }
        }
        if (!city && !blocked(m)) {
          mesh(root, box, pale, loc(m, side * (ed + 2.45), 0.49), 0.12, 1, 0.1, -road.point(m).a)
          mesh(root, box, stripe, loc(m, side * (ed + 2.45), 0.83), 0.14, 0.15, 0.11, -road.point(m).a)
        }
      }
    }
    leaf.finish(root, plants, true)
    const cross = (m) => {
      const pt = road.point(m),
        ang = -pt.a
      for (let side of [1, -1]) {
        const e = road.at(m).edge
        mesh(root, box, asphalt, loc(m, side * (e + 27), -0.12), 54, 0.23, 9, ang)
        mesh(root, box, stripe, loc(m, side * (e + 27), 0.008), 53, 0.018, 0.12, ang)
      }
    }
    for (let [from, to, kind, name] of spans) {
      const m = from - 58
      if (m >= s && m < end && !blocked(m))
        sign(
          m,
          road.at(m).edge + 5.3,
          name,
          kind === 'tunnel' ? 'TUNNEL  •  LIGHTS ON' : 'BRIDGE',
          kind === 'tunnel' ? '#264254' : '#166150',
          5.3,
          1.9,
        )
    }
    for (let stop of stops) {
      const m = stop.s,
        r = road.at(m),
        edge = r.edge
      if (m - 50 >= s && m - 50 < end && stop.type === 'service')
        sign(m - 50, edge + 5, 'GAS  •  REST', 'NEXT RIGHT', '#174b8b')
      if (m < s || m >= end) continue
      if (stop.type === 'service') {
        add(
          road.id.startsWith('66') ? 'vintage-gas-station' : 'modern-gas-station',
          m,
          edge + 16,
          15,
          -pi / 2,
          'foot',
        )
        mesh(root, box, asphalt, loc(m, edge + 12, -0.105), 17, 0.21, 45, -road.point(m).a)
        sign(m + 12, edge + 8, 'REST AREA', 'FUEL  •  24H', '#134c91')
        add('wooden-park-bench', m + 18, edge + 8, 1.7, -pi / 2, 'foot')
        this.peds.push([m - 9, edge + 8])
      } else {
        cross(m)
        if (stop.type === 'stop') sign(m, edge + 1.7, 'STOP', '', '#aa1d15', 1.2, 1, 1.9)
        else {
          add('three-lamp-traffic-light', m + 4, edge + 1.5, 4.8, 0)
          const y = -road.point(m).a
          mesh(root, box, steel, loc(m + 3, edge + 1.4, 2.91), 0.16, 5.9, 0.16, y)
          mesh(root, box, steel, loc(m + 3, edge * 0.5 + 1, 5.74), edge + 1, 0.15, 0.15, y)
          const x = edge - 1.85
          mesh(root, box, dark, loc(m + 3, x, 5.39), 0.68, 1.75, 0.32, y)
          const lenses = ['red', 'amber', 'green'].map((name, j) =>
            mesh(root, box, new T.MeshBasicMaterial(), loc(m + 2.81, x, 5.94 - j * 0.55), 0.4, 0.4, 0.12, y),
          )
          this.signals.push({ stop, lenses })
        }
      }
    }
    if (index % 4 === 0 && !blocked(s + 40)) {
      const e = road.at(s + 40)
      if (index % 8 === 0) {
        let next = road.towns.find((t) => t[0] > s + 1700) || road.towns.at(-1)
        sign(
          s + 40,
          e.edge + 5.35,
          road.name.split(' ·')[0] + '   WEST',
          next[1] + '  ' + Math.max(0, Math.round((next[0] - s) / MILE)) + ' mi',
        )
      } else sign(s + 40, e.edge + 3.4, 'SPEED LIMIT', String(e.limit), '#fafafa', 1.3, 1.42, 2.3)
    }
    for (let [m, exit, kind, , name] of crossings) {
      if (m < s || m >= end || stops.some((o) => Math.abs(m - o.s) < 35) || kind === 'lanes') continue
      const e = road.at(m)
      if (['exit', 'merge', 'fork'].includes(kind)) {
        const side = kind === 'merge' ? -1 : 1
        const a = -road.point(m).a
        mesh(root, box, asphalt, loc(m + side * 24, e.edge + 7, -0.16), 5, 0.32, 70, a - side * 0.26)
        if (kind !== 'merge')
          sign(
            m - 25,
            e.edge + 5,
            exit ? 'EXIT ' + exit : 'JUNCTION',
            (name || 'Keep on route').slice(0, 22) + '  ↗',
          )
      } else if (!highway) cross(m)
    }
    for (let t of road.towns)
      if (t[0] - 940 >= s && t[0] - 940 < end) sign(t[0] - 940, road.at(t[0] - 940).edge + 5, 'Welcome to', t[1])
    world.scene.add(root)
  }
  setDetail(show, density) {
    if (!show && this.detail) {
      this.detail.traverse((o) => {
        if (o.isInstancedMesh) o.dispose()
        if (o.isSkinnedMesh) o.skeleton.dispose()
      })
      this.detail.removeFromParent()
      this.detail = null
      this.walkers = []
    }
    if (!show || this.detail) return
    const group = (this.detail = new T.Group())
    this.root.add(group)
    for (let key of new Set(this.specs.map((p) => p[0]))) {
      const specs = this.specs.filter((a) => a[0] === key)
      model(key)
        .then(({ parts, size }) => {
          if (!this.active || this.detail !== group) return
          for (let { geo, mat } of parts) {
            const batch = new T.InstancedMesh(geo, mat, specs.length)
            specs.forEach(([, p, k, a, mode], i) => {
              let sc = k / (mode === 'y' ? size.y : Math.max(size.x, size.z))
              if (mode === 'foot' && sc * size.y > 68) sc = 68 / size.y
              const matrix = new T.Matrix4()
                .makeRotationY(a)
                .scale(new V(sc, sc, sc))
                .setPosition(p)
              batch.setMatrixAt(i, matrix)
            })
            batch.castShadow = batch.receiveShadow = true
            group.add(batch)
          }
        })
        .catch(console.warn)
    }
    for (let [s, x] of this.peds) {
      for (let i = 0; i < Math.ceil(density * 3); i++) {
        model(i % 2 ? 'crowd_spectator_woman_pink_tshirt' : 'crowd_spectator_man_blue_tshirt').then((g) => {
          if (!this.active || this.detail !== group) return
          const object = clone(g.scene),
            mixer = new T.AnimationMixer(object),
            clip = g.animations.find((c) => c.name === 'andar')
          if (!clip) return
          const bounds = new T.Box3().setFromObject(object)
          object.scale.multiplyScalar(1.76 / (bounds.max.y - bounds.min.y))
          mixer.clipAction(clip).play()
          group.add(object)
          this.walkers.push({ object, mixer, s, x, phase: i * 5.6 + rand(s) * 9 })
        })
      }
    }
  }
  update(sim, dt) {
    for (let { stop, lenses } of this.signals) {
      const state = sim.light(stop)
      lenses.forEach((light, i) =>
        light.material.color.set(
          state === ['red', 'amber', 'green'][i] ? [0xff1208, 0xffb204, 0x09ff78][i] : 0x252222,
        ),
      )
    }
    for (let w of this.walkers) {
      let phase = (sim.time * 1.2 + w.phase) % 32,
        k = phase < 16 ? phase : 32 - phase,
        p = sim.road.point(w.s + k - 8, w.x)
      w.object.position.set(p.x - this.origin.x, p.y - this.origin.y + 0.11, p.z - this.origin.z)
      w.object.rotation.y = -p.a + (phase < 16 ? pi : 0)
      w.mixer.update(dt)
    }
  }
  dispose() {
    this.active = false
    this.root.removeFromParent()
    this.root.traverse((o) => {
      if (o.userData.single) o.geometry.dispose()
      if (o.isInstancedMesh) o.dispose()
      if (o.isSkinnedMesh) o.skeleton.dispose()
      if (o.material?.userData.id && --o.material.userData.refs === 0) {
        templates.delete(o.material.userData.id)
        o.material.map.dispose()
        o.material.dispose()
      }
    })
    for (let s of this.signals) s.lenses.forEach((l) => l.material.dispose())
  }
}
// A moving local frame keeps the GPU close to the origin. Keep road segments
// fixed relative to each other and only translate their parent groups.
export class World {
  constructor(scene, sim) {
    init()
    this.scene = scene
    this.sim = sim
    this.live = new Map()
    this.work = new T.Group()
    scene.add(this.work)
    this.basin = mesh(scene, box, grassMap.grass_ground, new V(0, -24, 0), 3900, 4, 3900)
    const land = new T.PlaneGeometry(4600, 4600, 100, 100)
    land.rotateX(-pi / 2)
    const attr = land.attributes.position
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i),
        z = attr.getZ(i),
        r = Math.hypot(x, z),
        h = clamp((r - 220) / 1080)
      attr.setY(
        i,
        -23 +
          h *
            (225 +
              Math.sin(0.011 * x + 0.002 * z) * 101 +
              Math.sin(z * 0.017 + x * 0.006) * 53 +
              Math.sin(x * 0.037 - z * 0.03) * 17 +
              rand(i) * 25),
      )
      land.attributes.uv.setXY(i, x / 150, z / 150)
    }
    land.computeVertexNormals()
    this.hillMat = grassMap.rock_face.clone()
    this.hillMat.fog = false
    this.hillMat.onBeforeCompile = (shader) => {
      shader.uniforms.hazeTone = { value: scene.fog?.color ?? new T.Color(0xc1d5e4) }
      shader.fragmentShader =
        'uniform vec3 hazeTone;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
     float haze=smoothstep(115.,2400.,length(vViewPosition));
     outgoingLight=mix(outgoingLight,hazeTone,.29+.6*haze);
     #include <opaque_fragment>
   `,
        )
    }
    this.hills = new T.Mesh(land, this.hillMat)
    scene.add(this.hills)
  }
  update(dt, weather) {
    const sim = this.sim,
      { road, car, settings } = sim,
      s = car.s,
      current = Math.floor(s / chunkLength)
    const pivot = (this.pivot = road.point(s, car.x)),
      reg = road.region(s)
    for (let [i, c] of this.live)
      if (i < current - 3 || i > current + 7) {
        c.dispose()
        this.live.delete(i)
      }
    for (let i = current - 3; i <= current + 7; i++) {
      if (!this.live.has(i)) this.live.set(i, new Chunk(this, i))
      const c = this.live.get(i),
        o = c.origin
      c.root.position.set(o.x - pivot.x, o.y - pivot.y, o.z - pivot.z)
      c.setDetail(
        i >= current - (settings.quality === 'Eco' ? 1 : 2) && i <= current + (settings.quality === 'Eco' ? 2 : 3),
        settings.peds,
      )
      c.update(sim, dt)
    }
    const m = reg.desert ? grassMap.dry_ground_rocks : reg.field ? grassMap.withered_grass : grassMap.grass_ground
    water.normalMap.offset.set(sim.time * 0.008, sim.time * 0.016)
    this.basin.material = m
    this.hillMat.map = (reg.alpine || reg.desert ? grassMap.rock_face : m).map
    this.hillMat.fog = weather.mist > 0.2 || weather.dust > 0.2
    this.hills.scale.y = mix(
      this.hills.scale.y,
      reg.alpine
        ? 1.1 + clamp(reg.relief / 390)
        : reg.desert
          ? 0.81
          : reg.field
            ? 0.14
            : 0.3 + clamp(reg.relief / 390),
      dt === 0 ? 1 : Math.min(1, 0.015 + dt * 0.73),
    )
    this.hills.position.y = -22 + 21 * this.hills.scale.y
    const white = reg.tunnel ? 0 : weather.cover,
      wet = reg.tunnel ? 0 : weather.wet
    surfaceState.snowDepth.value = white
    surfaceState.waterFilm.value = wet
    surfaceState.roadDivider.value = reg.median
    surfaceState.edgeDistance.value = reg.edge
    asphalt.roughness = 0.92 - 0.49 * wet
    asphalt.metalness = 0.02 + 0.22 * wet
    asphalt.color
      .set(0xa19e9d)
      .multiplyScalar(1 - 0.41 * wet)
      .lerp(new T.Color(0xffffff), white)
    paint.color.set(0xfff8e8).multiplyScalar(1 - 0.35 * wet)
    for (let mat of Object.values(grassMap)) mat.color.setScalar(0.9 + white * 2.1)
    plants.emissiveIntensity = 1 - weather.night * 0.97
    for (let mat of nightGlass) mat.emissiveIntensity = 0.02 + weather.night * 0.53
    lamps.color.set(weather.night > 0.35 ? 0xffedbc : 0xc8c8bc)
    const events = sim.events.filter((e) => e.type === 'work')
    if (events.map((e) => e.s).join() !== this.eventKey) {
      this.eventKey = events.map((e) => e.s).join()
      this.work.clear()
      for (let ev of events)
        for (let t = 0; t <= ev.length; t += 5) {
          let p = road.point(ev.s + t, ev.x - 1.42 * clamp(t / 20))
          mesh(this.work, cone, orange, new V(p.x, p.y + 0.5, p.z), 1, 1, 1)
          mesh(this.work, cone, paint, new V(p.x, p.y + 0.61, p.z), 0.75, 0.2, 0.75)
        }
    }
    this.work.position.set(-pivot.x, -pivot.y, -pivot.z)
    return reg
  }
  dispose() {
    for (let c of this.live.values()) c.dispose()
    this.live.clear()
    this.work.removeFromParent()
    this.basin.removeFromParent()
    this.hills.removeFromParent()
    this.hills.geometry.dispose()
    this.hillMat.dispose()
  }
}
