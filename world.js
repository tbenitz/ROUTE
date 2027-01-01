import { buildingShells } from './buildings.js'
import { plantTrees } from './trees.js'
import { createPasture } from './pontiac-land.js'
import { StreetWorld } from './streetworld.js'
import { meadow, breeze, countryside, planting } from './meadow.js'
import { eventsNear } from './maintenance.js'
import { blocks, fitBay, roomLight } from './blocks.js'
import { Horizon } from './horizon.js'
import { construction } from './structures.js'
import { section } from './districts.js'
import { streetscape, cropTone, districtLight } from './streetscape.js'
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
  drum = new T.CylinderGeometry(0.224, 0.281, 1, 16),
  baseRing = new T.CylinderGeometry(0.348, 0.354, 0.092, 12)
const repaired = new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0x797778 })
const paint = new T.MeshLambertMaterial({ color: 0xf7f5e8, side: T.DoubleSide })
const stripe = new T.MeshLambertMaterial({ color: 0xffbd26, side: T.DoubleSide })
const pale = new T.MeshLambertMaterial({ color: 0xaaa9a1, side: T.DoubleSide })
const steel = new T.MeshStandardMaterial({ color: 0x67737d, metalness: 0.39 })
const water = new T.MeshStandardMaterial({
  color: 0x428497,
  metalness: 0.23,
  roughness: 0.18,
  side: T.DoubleSide,
})
const dark = new T.MeshLambertMaterial({ color: 0x28282a, side: T.DoubleSide })
const orange = new T.MeshLambertMaterial({ color: 0xff591b, emissive: 0x511700 })
const paving = new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0xd4dcdf })
const turf = new T.MeshLambertMaterial({ side: T.DoubleSide })
const grassMap = {}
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
  float oil=1.-smoothstep(.24,.57,length((vMapUv-vec2(1.37,13.8))*vec2(6.,2.6))+patchVar*.85);
  diffuseColor.rgb*=1.-.36*oil;
  diffuseColor.rgb *= (1.-tracks*.105)*(1.-wetPatch*.42);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.735,.79),smoothstep(.03,.96,flake)*min(1.,snowDepth*4.)*(1.-tracks*.59));
  `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
  #include <roughnessmap_fragment>
  roughnessFactor = mix(max(.045,roughnessFactor-wetPatch*.72-.73*oil),.81,snowDepth*.75);
  `,
      )
}
let prepared = false
function init() {
  if (prepared) return
  prepared = true
  asphalt.map = tex('asphalt_02color.webp')
  repaired.map = asphalt.map
  paving.map = tex('pavement.webp')
  turf.map = tex('grass_groundcolor.webp')
  asphalt.normalMap = tex('asphalt_02normal.webp', false)
  asphalt.normalScale.set(0.37, 0.37)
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
  // Use one pavement shader at town, ramp and route junctions. UVs on
  // adjoining tiles must match even when the floating origin moves.
  pave(root, kit, fallback, kind, origin = { x: 0, z: 0 }, station = 0) {
    if (!kit) return this.finish(root, fallback)
    if (!this.i.length) return
    const course = new Float32Array(this.p.length)
    const ox = origin.x % 8192,
      oz = origin.z % 8192
    for (let i = 0, j = 0; i < this.p.length; i += 3, j += 2) {
      course[i] = kind
      course[i + 1] = this.uv[j] * 5
      course[i + 2] = (station % 3150) + this.uv[j + 1] * 5
      this.uv[j] = ox + this.p[i]
      this.uv[j + 1] = oz + this.p[i + 2]
    }
    const mesh = this.finish(root, kind === 4 || kind === 5 || kind === 7 ? kit.overlay : kit.surface)
    mesh.geometry.setAttribute('course', new T.BufferAttribute(course, 3))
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
    this.lanes = []
    this.localCars = []
    this.ranges = []
    this.detail = null
    this.peds = []
    const root = this.root,
      local = (p, l = 0, h = 0) =>
        new V(p.x - origin.x + l * p.ca, p.y - origin.y + h, p.z - origin.z + l * p.sa)
    const rows = []
    const loc = (m, l, h) => local(road.point(m), l, h),
      add = (key, m, l, scale, rotation = 0, mode = 'y', offset = 0, tint = 0xffffff, stretch = 1) => {
        const p = loc(m, l, offset)
        if (key === 'tree_small_02' || key === 'pine_tree_01' || key === 'shrub_02') {
          rows.push({
            x: p.x,
            y: p.y,
            z: p.z,
            h: scale,
            seed: m * 37 + l * 53,
            pine: key === 'pine_tree_01',
            bush: key === 'shrub_02',
          })
          return
        }
        this.specs.push([key, p, scale, -road.point(m).a + rotation, mode, tint, stretch])
      }
    const spans = (road.structures || []).filter(([from, to]) => from < end + 120 && to > s - 120)
    const onSpan = (m, pad = 0) => spans.some(([from, to]) => m >= from - pad && m < to + pad)
    const overhead = road.overpasses.filter((m) => m > s - 115 && m < end + 115)
    const area = road.city(mid)
    const trial = road.pilot?.art.active(s)
    const plan = (this.plan = section(road, index))
    const hub = road.hub(mid, 104)
    if (hub) {
      plan.lots = plan.lots.filter((l) => l.side < 0 || !road.hub(l.m, 34))
      plan.sideStreet = null
    }
    const zone = (side) => plan.sides[side > 0 ? 1 : 0]
    const onStreet = (m, d = 6) => plan.sideStreet !== null && Math.abs(m - plan.sideStreet) < d
    const crossTraffic = (m, reach, point) => {
      const volume = road.near(m).urban
      if (volume < 0.14 && rand(m + 500) > 0.38) return
      for (let dir of [-1, 1]) {
        const k = m * 31 + dir
        const choices = [
          'white-delivery-van',
          'black-suv',
          'silver-sedan-car',
          'compact-pickup-truck',
          'red-sports-car',
        ]
        const id = Math.floor(rand(k) * choices.length)
        this.lanes.push({
          key: choices[id],
          length: [5.52, 4.78, 4.61, 5.2, 4.52][id],
          m,
          dir,
          point,
          reach,
          speed: 9.5 + rand(k + 3) * 6,
          phase: rand(k + 7),
          volume,
        })
      }
    }
    construction(root, road, local, spans, s, end, {
      Surface,
      mesh,
      box,
      steel,
      lamps,
      grassMap,
      water,
      dark,
      signMaterial,
      crossTraffic,
    })
    const stops = road.stops.filter((o) => !onSpan(o.s, 18) && o.s >= s - 65 && o.s < end + 65)
    const apron = (m) => stops.some((t) => t.type === 'service' && Math.abs(t.s - m) < 50)
    plan.lots = plan.lots.filter((l) => l.side < 0 || !apron(l.m))
    const crossings = road.junctions.filter((j) => !onSpan(j[0], 65) && j[0] >= s - 70 && j[0] < end + 100)
    const repairs = new Surface(),
      grass = new Surface(),
      lawns = new Surface(),
      plaza = new Surface(),
      bitumen = new Surface(),
      lines = new Surface(),
      yellow = new Surface(),
      ground = new Surface(),
      center = new Surface(),
      curb = new Surface(),
      verge = new Surface(),
      coast = new Surface(),
      banks = new Surface()
    const { alpine, desert, evergreen, highway } = region
    const relief = (m, side, x) => {
      if (side === 1 && (apron(m) || (hub && road.hub(m, 15)))) return -0.12
      const z = zone(side)
      const amp = z.street ? 0.12 : z.farm ? 0.5 : alpine ? 12 : desert ? 4 : 2.1
      const start = z.street || z.kind === 'edge' ? 72 : z.farm ? 90 : 21
      return (
        Math.max(
          -9,
          ((Math.sin(m * 0.023 + side * 4) + Math.sin(m * 0.013 - side * 2) * 0.65 + 1) * amp * 0.7 +
            (road.terrain(m, side > 0 ? 1 : 2) - road.terrain(m)) *
              (z.street ? 0.04 : alpine ? 0.39 : 0.19) *
              clamp((x - 25) / 135)) *
            clamp((x - start) / 54),
        ) -
        0.12 -
        road.lift(m) * clamp((x - 16) / 24)
      )
    }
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
      strip(
        bitumen,
        -a.edge - 2,
        a.edge + (a.service ? 7 : 2),
        0,
        -b.edge - 2,
        b.edge + (b.service ? 7 : 2),
        0,
        5,
      )
      if (!onSpan(m, 4) && rand(m * 13) < 0.012) {
        const x = a.edge - 1.7 + rand(m + 457) - 0.5
        strip(repairs, x - 0.73, x + 0.59, 0.012, x - 0.63, x + 0.63)
      }
      const span = onSpan(m + 1.5, 1.49)
      const junction =
        (hub && !hub.high && [-80, 0, 80].some((d) => Math.abs(m + 1.5 - hub.m - d) < 5)) ||
        onStreet(m + 1.5, 5) ||
        stops.some((o) => o.type !== 'service' && Math.abs(m + 1 - o.s) < 5)
      const grassy = a.r.highway && !span && a.r.urban < 0.14 && !region.desert && !alpine
      if (grassy) strip(lawns, -1.39, 1.39, 0.045)
      if (a.r.highway && !junction && !grassy) {
        strip(center, -1.57, 1.57, 0.025)
        // Sloped concrete median and reflective road studs.
        const edge = (x, h, X, H, surface = center) =>
          surface.panel(
            local(a.p, x, h),
            local(a.p, X, H),
            local(b.p, X, H),
            local(b.p, x, h),
            x,
            (m - s) / 6,
            X,
            (m - s + 3) / 6,
          )
        for (const side of [-1, 1]) {
          edge(side * 0.49, 0.01, side * 0.28, 0.35)
          edge(side * 0.28, 0.35, side * 0.2, 0.87)
          edge(side * 0.49, 0.03, side * 0.85, 0.032, curb)
          if (m % 12 === 0) edge(side * 0.239, 0.71, side * 0.222, 0.82, yellow)
        }
        strip(center, -0.2, 0.2, 0.87)
      }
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
        if (span || area || trial) continue
        const z = zone(side),
          dip = z.water && !(side === 1 && (hub || apron(m)))
        let prev = side * (A + 1.96),
          next = side * (B + 1.96),
          ph = -0.05,
          nh = -0.05
        if (
          !(side === 1 && hub) &&
          z.street &&
          !a.r.highway &&
          !a.service &&
          !junction &&
          !road.underpassAt(m, 15)
        ) {
          strip(verge, side * (A + 2), side * (A + 5.5), 0.09, side * (B + 2), side * (B + 5.5))
          const Y = (p, x, h) => local(p, side * (x + 1.99), h)
          curb.panel(Y(a.p, A, -0.06), Y(a.p, A, 0.1), Y(b.p, B, 0.1), Y(b.p, B, -0.06), 0, 0, 1, 1)
          strip(center, side * (A + 1.96), side * (A + 2.11), 0.105, side * (B + 1.96), side * (B + 2.11))
        }
        const kh = side === 1 && hub ? 1 : Math.min(1, 1 / (Math.abs(a.r.curve) * 55 + 0.01))
        for (let width of [7, 18, 38, 75, 162]) {
          const xx = (A + 2 + width * kh) * side,
            xx2 = (B + 2 + width * kh) * side
          const h = dip ? -Math.min(10, width * 0.14) : relief(m, side, Math.abs(xx)),
            h2 = dip ? -Math.min(10, width * 0.14) : relief(m + 3, side, Math.abs(xx2))
          const crop = z.farm && width > 7
          const dest = crop
            ? grass
            : z.urban && !(side === 1 && hub) && (!a.r.highway || width > 38)
              ? plaza
              : (z.street || z.kind === 'edge' || (z.farm && width <= 7)) && !desert
                ? lawns
                : alpine && !z.street && width > 38
                  ? banks
                  : ground
          dest.panel(
            local(a.p, prev, ph),
            local(a.p, xx, h),
            local(b.p, xx2, h2),
            local(b.p, next, nh),
            prev / 10,
            ((s % 6000) + m - s) / 10,
            xx / 10,
            ((s % 6000) + m - s + 3) / 10,
            crop ? (world.country ? planting(s, side, region).rgb : cropTone(m, side)) : undefined,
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
    if (trial) road.pilot.art.build(root, s, origin)
    else {
      const frame = area ? { x: origin.x - area.x, z: origin.z - area.z } : origin
      bitumen.pave(root, road.scans, asphalt, region.highway ? 14 : region.lanes === 2 ? 19 : 18, frame, s)
      lines.pave(root, road.scans, paint, 4, frame, s)
      yellow.pave(root, road.scans, stripe, 5, frame, s)
    }
    center.finish(root, pale)
    verge.finish(root, paving)
    if (!trial) repairs.pave(root, road.scans, repaired, 7, origin, s)
    curb.finish(root, dark)
    plaza.finish(root, paving)
    lawns.finish(root, trial ? road.pilot.art.median : (world.country?.grass ?? turf))
    ground.finish(
      root,
      (!desert && world.country?.grass) ||
        grassMap[
          desert ? 'dry_ground_rocks' : plan.sides.every((z) => z.farm) ? 'withered_grass' : 'grass_ground'
        ],
    )
    banks.finish(root, grassMap.rock_face)
    coast.finish(root, water)
    const vegetation = (a, x, h, size, tile) => {
      if (tile === 11) {
        add('rock_face_01', a, x, size, rand(a) * pi, 'foot', h)
        return
      }
      const p = loc(a, x, relief(a, Math.sign(x), Math.abs(x)) - 0.026)
      rows.push({
        x: p.x,
        y: p.y,
        z: p.z,
        h: size,
        seed: a * 73 + x * 11,
        pine: tile < 2,
        bush: tile >= 5 || size < 2.9,
      })
    }
    const sign = (m, x, text, sub = '', color = '#116444', w = 4.7, h = 2.05, y = 3.35) => {
      if (onSpan(m, 4)) return
      let p = road.point(m),
        mat = signMaterial(text, sub, color)
      mat.userData.refs++
      mesh(root, quad, mat, local(p, x, y), w, h, 1, -p.a)
      mesh(root, box, steel, local(p, x, y * 0.47), 0.108, y, 0.108, -p.a)
    }
    if (area || trial) {
      for (const [n, q, num] of area?.off || []) {
        const station = q - (area.high ? 135 : 40)
        if (station >= s && station < end) {
          const x = road.at(q).edge + 6
          const street = area.ways.find((w) => w[3][0] === n)?.[0] || area.name
          sign(
            station,
            x,
            area.high ? 'EXIT ' + num + '  ↗' : area.name,
            (trial
              ? num === '201'
                ? 'Pontiac  •  Streator'
                : 'Pontiac  •  Flanagan'
              : area.high
                ? area.name
                : street
            ).slice(0, 23),
            '#105840',
            5.8,
            2.38,
          )
        }
      }
      this.workSpecs = []
      this.zoneGroup = new T.Group()
      world.scene.add(root)
      return
    }
    const sites = eventsNear(road, mid, 365).filter((e) => e.type === 'work')
    const zoneGroup = (this.zoneGroup = new T.Group())
    root.add(zoneGroup)
    const startAt = this.specs.length
    for (const ev of sites) {
      const submit = (key, d, k, spin = 0, mode = 'foot', dx = 0) => {
        const q = ev.s + d
        if (q >= s && q < end) add(key, q, ev.x + dx, k, spin, mode, 0.035)
      }
      const q = ev.s - 170
      if (q >= s && q < end) {
        const mark = root.children.length
        sign(
          q,
          road.at(q).edge + 5,
          'ROAD WORK',
          ev.closed ? 'RIGHT LANE CLOSED' : 'SHOULDER',
          '#df5a09',
          4.6,
          2.06,
        )
        zoneGroup.add(...root.children.slice(mark))
      }
      if (ev.closed) {
        submit('orange-dump-truck', 48, 8.3, pi)
        submit('asphalt-paver', ev.length * 0.61, 6.6)
        submit('road-roller', ev.length * 0.61 + 18, 5.2)
        if (ev.length > 235) submit('yellow-excavator', ev.length - 46, 7.9, pi)
        if (ev.active)
          for (const d of [31, 37, ev.length * 0.61 - 9, ev.length * 0.61 + 9])
            submit('female-construction-worker', d, 1.73, d, 'y', 0.47)
      }
    }
    this.workSpecs = this.specs.splice(startAt)
    const blocked = (m) =>
      !!road.hub(m, 18) ||
      onSpan(m, 21) ||
      onStreet(m, 12) ||
      road.underpassAt(m, 32) ||
      stops.some((o) => Math.abs(m - o.s) < (o.type === 'service' ? 38 : 13)) ||
      crossings.some(([k, , kind]) => Math.abs(m - k) < 16 && kind !== 'lanes')
    // Don't build detailed individual grass and crop plants for distant tiles.
    this.plantVerge = (eco) => meadow({ root, s, road, plan, loc, relief, region, blocked, eco })
    if (world.country) grass.finish(root, world.country.field)
    streetscape({
      root,
      Surface,
      loc,
      add,
      road,
      s,
      end,
      index,
      plan,
      blocked,
      relief,
      onSpan,
      overhead,
      grass: world.country ? null : grass,
      quality: sim.settings.quality,
    })
    for (let side of [-1, 1]) {
      if (side === 1 && hub) {
        for (let i = 0; i < 35; i++) {
          const q = s + rand(s + i * 11) * 150,
            d = Math.abs(q - hub.m)
          if (d < 108 || onSpan(q, 7) || road.underpassAt(q, 21)) continue
          const x = hub.high ? 66 + rand(q + 17) * 80 : 24 + rand(q + 17) * 110
          if (Math.abs(road.at(q).curve) * x > 0.4) continue
          const size = (!desert ? 4 : 1) + rand(q + 11) ** 1.6 * (desert ? 3 : 15)
          vegetation(q, x, relief(q, 1, x) - 0.6, size, desert ? 7 : evergreen ? 1 : 3)
        }
        continue
      }
      const z = zone(side),
        sea = z.water,
        city = z.street,
        field = z.farm
      const occupied = (m, x, pad) =>
        plan.lots.some(
          (l) => l.side === side && Math.abs(l.x - x) < l.radius + pad && Math.abs(l.m - m) < l.radius + pad,
        )
      for (let j = 0; j < 5; j++) {
        let m = s + 14 + j * 30,
          h = rand(index * 51 + j * 3 + side),
          r = road.at(m)
        if (sea || blocked(m) || occupied(m, r.edge + 8, 5)) continue
        if (city) {
          if (!r.highway && !z.urban && h < 0.42 && !occupied(m, r.edge + 8, 2))
            add('tree_small_02', m, side * (r.edge + 7.9), 5.9 + rand(m * 7) * 3, h * 8, 'y', -0.17)
          if (!z.urban && z.kind !== 'industry' && h < 0.36 && r.highway)
            add('tree_small_02', m, side * (r.edge + 9), 5 + h * 11, h * 7, 'y', -0.22)
          continue
        }
        if ((alpine && (h > 0.33 || region.h > 3450)) || (desert && h > 0.78 && !field))
          add('rock_face_01', m, side * (r.edge + 18 + h * 13), 6 + 11 * rand(m + side), h * 4, 'foot', -1)
        else if (h < 0.1 + z.trees * 0.56 && !field && !desert)
          add(
            evergreen ? 'pine_tree_01' : 'tree_small_02',
            m,
            side * (r.edge + 7),
            3.65 + rand(m + 21) ** 1.25 * (evergreen ? 21 : 14),
            h * 9,
            'y',
            -0.22,
          )
        else if (h > 0.77)
          add(
            desert ? 'rock_09' : 'shrub_02',
            m,
            side * (r.edge + 5.8),
            0.35 + rand(m + 391) * 2.7,
            h * 6,
            'foot',
            -0.22,
          )
      }
      if (city && z.street && !sea) {
        if (highway)
          for (let i = 0; i < 17; i++) {
            const k = index * 4799 + i * 663 + side,
              m = s + 4 + i * 8.65,
              x = road.at(m).edge + 7 + rand(k + 239) * 4
            if (blocked(m) || occupied(m, x, 2) || rand(k + 12) < 0.16) continue
            const h = relief(m, side, x) - 0.13
            const tall = rand(k + 17) > 0.68
            vegetation(
              m,
              side * x,
              h,
              tall ? 6 + rand(k) * 5 : 1.7 + rand(k) * 1.33,
              tall ? (rand(k + 18) > 0.6 ? 3 : 2) : 7,
            )
          }
        for (let j = 0; j < 8; j++) {
          const m = s + 12 + j * 19,
            edge = road.at(m).edge
          if (blocked(m) || occupied(m, edge + 9, 2)) continue
          if (!z.urban && rand(m + side) < 0.38) vegetation(m, side * (edge + 8.6), -0.21, 2.4, 7)
        }
      }
      if (!sea)
        for (
          let j = 0;
          j < (city ? (z.urban ? 9 : 60) : field ? 20 : desert ? 74 : 24 + z.trees * 169);
          j++
        ) {
          const key = index * 8347 + side * 250 + j,
            m = s + rand(key) * 150,
            t = rand(key + 303),
            r = road.at(m),
            x = r.edge + 4 + Math.pow(rand(key + 276), 1.5) * 100
          if (
            onSpan(m, 14) ||
            road.underpassAt(m, 32) ||
            onStreet(m, 11) ||
            (side === 1 && apron(m) && x < 65) ||
            occupied(m, x, 6) ||
            (x < 30 && (city || blocked(m))) ||
            (city && x < (z.urban ? 104 : 50))
          )
            continue
          let size, id
          if (region.h > 3430) {
            id = t > 0.93 ? 11 : 8
            size = t > 0.93 ? 1.8 + rand(key) * 4 : 0.45 + rand(key) * 0.78
          } else if (desert && !city && !field) {
            id = t > 0.966 && x > 35 ? 11 : t > 0.9 ? 5 : t > 0.49 ? 7 : 8
            size = id === 11 ? 12 + rand(key) * 11 : id === 5 ? 5 : 1.5
          } else if (field) {
            if (x > 16 && x < 82) continue
            id = t > 0.9 ? 3 : t > 0.75 ? 6 : 9
            size = id === 3 ? 14 : id === 6 ? 3 : 1.2
          } else if (x < 15) {
            id = t > 0.5 ? 7 : 9
            size = 1.4
          } else {
            id = evergreen ? Math.floor(t * 2) : t < 0.45 ? 3 : t < 0.76 ? 2 : 4
            size = 3.8 + rand(key + 701) ** 1.28 * (evergreen ? 26 : 19)
          }
          const h = relief(m, side, x) - Math.max(0.25, size * 0.068)
          vegetation(m, side * x, h, size, id)
        }
      for (let j = 0; j < 3; j++) {
        let m = s + j * 50 + 24,
          ed = road.at(m).edge
        if (city && !blocked(m) && (!highway || j !== 1) && (z.kind !== 'homes' || (side < 0 && j !== 1))) {
          add('modern-led-street-light', m, side * (ed + 3.65), 7.3, (side * pi) / 2)
          mesh(root, box, lamps, loc(m, side * (ed + 3.3), 7.05), 0.32, 0.18, 0.67)
          if (side === 1 && j === 0 && !highway && z.urban && rand(index + 1703) < 0.28) {
            add('bus-stop-shelter', m + 5, ed + 4.5, 3.9, -pi / 2, 'foot')
            this.peds.push([m, ed + 3.5])
          }
        }
        if (
          city &&
          !highway &&
          z.urban &&
          j === 1 &&
          !blocked(m) &&
          !blocked(m + 9) &&
          rand(m + side * 61) > 0.5
        ) {
          this.peds.push([m, side * (ed + 4.3)])
        }
        if (!city && !blocked(m)) {
          mesh(root, box, pale, loc(m, side * (ed + 2.45), 0.49), 0.12, 1, 0.1, -road.point(m).a)
          mesh(root, box, stripe, loc(m, side * (ed + 2.45), 0.83), 0.14, 0.15, 0.11, -road.point(m).a)
        }
      }
    }
    if (region.h < 3410 && !hub && !onSpan(mid, 65) && Math.abs(region.curve) < 0.0018)
      for (const z of plan.sides) {
        if (z.water || z.urban || region.desert) continue
        const forest = z.trees > 0.23 || evergreen
        // One windbreak leaves the next fields open. A scatter of equally
        // spaced trees across the back of every parcel looks like an orchard.
        const stand = index * 109 + z.side * 773
        if (z.farm && rand(stand) < 0.57) continue
        const n = forest ? 50 : 8 + Math.floor(rand(stand + 1) * 12)
        const axis = 36 + 78 * rand(stand + 17)
        for (let i = 0; i < n; i++) {
          const k = index * 1057 + z.side * 311 + i,
            m = s + (forest ? rand(k) * 150 : axis + 64 * (rand(k) - 0.5)),
            x = 110 + rand(k + 32) * (forest ? 55 : 21)
          if (Math.abs(road.at(m).curve) > 0.0024 || occupiedFar(m, x, z.side)) continue
          const size = 5 + rand(k + 93) ** 1.37 * (forest ? 25 : 13)
          vegetation(m, z.side * x, relief(m, z.side, x) - 1.3, size, evergreen ? i % 2 : 3)
        }
      }
    function occupiedFar(m, x, side) {
      return plan.lots.some((l) => l.side === side && Math.hypot(m - l.m, x - l.x) < l.radius + 5)
    }
    const cross = (m) => {
      const pt = road.point(m),
        ang = -pt.a
      for (let side of [1, -1]) {
        const e = road.at(m).edge
        mesh(root, box, asphalt, loc(m, side * (e + 27), -0.12), 54, 0.23, 9, ang)
        mesh(root, box, stripe, loc(m, side * (e + 27), 0.008), 53, 0.018, 0.12, ang)
      }
    }
    blocks({ road, s, end, root, Surface, loc, add, sign, peds: this.peds })
    for (const h of road.hubs) {
      const q = h.entry - (h.high ? 110 : 32)
      if (q >= s && q < end)
        sign(
          q,
          road.at(q).edge + 5.6,
          (h.high ? 'EXIT ' + (h.exit || '') : 'LOCAL') + '  ↗',
          h.name.slice(0, 21),
          '#106446',
          6,
          2.6,
        )
      const start = h.entry + (h.high ? 44 : 16)
      if (start >= s && start < end)
        sign(
          start,
          h.high ? h.e + 8 : h.e + 6,
          h.name,
          h.services ? 'GAS  •  FOOD  ↗' : 'TOWN  ↗',
          h.services ? '#164b8b' : '#136646',
          4.5,
          1.9,
        )
    }
    if (plan.sideStreet !== null) cross(plan.sideStreet)
    for (let [from, to, kind, name] of spans) {
      if (kind === 'viaduct') continue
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
        const rest = stop.name === 'Highway rest area'
        const scale = rest && r.highway && rand(m + 77) < 0.47
        const off = r.highway ? 31 : 20
        const y = -road.point(m).a
        mesh(root, box, asphalt, loc(m, edge + off * 0.61, -0.09), off + 10, 0.19, 58, y)
        add(
          road.id.startsWith('66') ? 'vintage-gas-station' : 'modern-gas-station',
          m,
          edge + off,
          15,
          -pi / 2,
          'foot',
          0.04,
        )
        sign(m + 17, edge + 8, rest ? 'REST AREA' : 'SERVICES', 'FUEL  •  24H', '#134c91')
        for (const i of [-1, 1]) {
          add('wooden-park-bench', m + 20 * i, edge + off - 2, 1.7, -pi / 2, 'foot')
          add('tree_small_02', m + 26 * i, edge + off, 6 + rand(m + i) * 4, 0, 'y', -0.15)
          add('modern-led-street-light', m + 13 * i, edge + off - 7, 6, pi / 2)
        }
        for (let i = 0; i < 6; i++)
          mesh(root, box, paint, loc(m - 18 + i * 3, edge + 12, 0.025), 5, 0.022, 0.1, y)
        add('black-suv', m - 16.5, edge + 12, 4.65, -pi / 2, 'foot', 0.03)
        if (rest) {
          add('bus-stop-shelter', m + 22, edge + off - 8, 5, -pi / 2, 'foot')
          add('metal-street-trash-can', m + 19, edge + off - 7, 1.13)
          add('white-delivery-van', m + 9, edge + 15, 5.5, pi, 'foot', 0.05)
        }
        if (scale) {
          sign(m - 26, edge + 9, 'WEIGH STATION', 'TRUCKS  ↗', '#126444', 5, 2)
          mesh(root, box, asphalt, loc(m, edge + 44, -0.08), 19, 0.186, 81, y)
          mesh(root, box, pale, loc(m, edge + 42, 0.078), 4.1, 0.135, 17, y)
          mesh(root, box, steel, loc(m, edge + 42, 0.147), 3.8, 0.04, 14, y)
          add('industrial-metal-warehouse', m, edge + 52, 11, -pi / 2, 'foot')
          add('orange-dump-truck', m, edge + 42, 8, pi, 'foot', 0.17)
          sign(m + 13, edge + 45, 'SCALE', 'STOP HERE', '#164e61', 2.6, 1.4, 2.5)
        }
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
      if (
        m < s ||
        m >= end ||
        road.underpassAt(m, 35) ||
        stops.some((o) => Math.abs(m - o.s) < 35) ||
        kind === 'lanes'
      )
        continue
      const e = road.at(m)
      if (['exit', 'merge', 'fork'].includes(kind)) {
        if (!road.hub(m, 60) && kind !== 'merge' && name)
          sign(m - 25, e.edge + 5, 'THROUGH ROUTE', name.slice(0, 22))
      } else if (!highway && !road.hub(m, 20)) cross(m)
    }
    for (const [q, code] of road.states) {
      let pos = q
      if (pos < 60) continue
      const span = road.structureAt(pos, 10)
      if (span) pos = span[1] + 21
      if (pos >= s && pos < end) {
        const states =
          'MA Massachusetts|NY New York|PA Pennsylvania|OH Ohio|IN Indiana|IL Illinois|IA Iowa|NE Nebraska|WY Wyoming|MT Montana|ID Idaho|OR Oregon|RI Rhode Island|CT Connecticut|CO Colorado|UT Utah|NV Nevada|CA California|NJ New Jersey|WV West Virginia|WI Wisconsin|MN Minnesota|SD South Dakota|WA Washington|MD Maryland|DC Washington DC|VA Virginia|MO Missouri|KS Kansas|OK Oklahoma|TX Texas|NM New Mexico|AZ Arizona'
        const label =
          states
            .split('|')
            .find((x) => x.startsWith(code + ' '))
            ?.slice(3) || code
        sign(
          pos,
          road.at(pos).edge + 6,
          code === 'CO' ? 'Welcome to Colorful' : 'Welcome to',
          label.toUpperCase(),
          ['CO', 'WY', 'AZ', 'NM'].includes(code) ? '#754d2e' : '#144d83',
          6.8,
          3,
          3.35,
        )
      }
    }
    for (let t of road.towns)
      if (t[0] - 940 >= s && t[0] - 940 < end)
        sign(t[0] - 940, road.at(t[0] - 940).edge + 5, 'Welcome to', t[1])
    if (rows.length) this.trees = plantTrees(root, rows, Infinity)
    this.shells = buildingShells(root, this.specs)
    world.scene.add(root)
  }
  setDetail(show, density) {
    if (!show && this.detail) {
      this.detail.traverse((o) => {
        if (o.isInstancedMesh) o.dispose()
        if (o.isSkinnedMesh) o.skeleton.dispose()
      })
      this.detail.removeFromParent()
      if (this.shells) this.shells.visible = true
      this.detail = null
      this.walkers = []
      this.localCars = []
      this.ranges = []
    }
    if (!show || this.detail) return
    const group = (this.detail = new T.Group())
    this.root.add(group)
    // Background traffic is constrained to grade-separated roads. Use the
    // deck function for the height, camber and orientation in both directions.
    for (const lane of this.lanes)
      model(lane.key)
        .then(({ parts, size }) => {
          if (!this.active || this.detail !== group) return
          const scale = lane.length / Math.max(size.z, size.x)
          for (const { geo, mat } of parts) {
            const item = new T.InstancedMesh(geo, mat, 4)
            item.frustumCulled = false
            item.count = 0
            group.add(item)
            this.localCars.push({ lane, item, scale })
          }
        })
        .catch(console.warn)
    const items = this.specs.concat(this.workSpecs)
    for (let key of new Set(items.map((p) => p[0]))) {
      const specs = items.filter((a) => a[0] === key)
      model(key)
        .then(({ parts, size }) => {
          if (!this.active || this.detail !== group) return
          fitBay(group, key, specs, size)
          this.shells?.loaded(key)
          for (let { geo, mat } of parts) {
            const batch = new T.InstancedMesh(geo, mat, specs.length)
            specs.forEach(([, p, k, a, mode, tint, stretch], i) => {
              let sc = k / (mode === 'y' ? size.y : Math.max(size.x, size.z))
              if (mode === 'foot' && sc * size.y > 129) sc = 129 / size.y
              const matrix = new T.Matrix4()
                .makeRotationY(a)
                .scale(new V(sc, sc * stretch, sc))
                .setPosition(p)
              batch.setMatrixAt(i, matrix)
              if (tint !== 0xffffff) batch.setColorAt(i, new T.Color(tint))
            })
            if (this.workSpecs.includes(specs[0])) batch.userData.work = true
            batch.castShadow = batch.receiveShadow = true
            const maxSize = Math.max(...specs.map((x) => x[2]))
            if (maxSize < 10 && !this.shells?.has(key))
              this.ranges.push({ batch, limit: maxSize < 2.4 ? 142 : maxSize < 6 ? 217 : 300 })
            group.add(batch)
          }
        })
        .catch(console.warn)
    }
    for (let [s, x, stop] of this.peds) {
      for (let i = 0; i < Math.ceil(density * (stop ? 1 : 3)); i++) {
        model(
          (i + Math.floor(s / 53)) % 2
            ? 'crowd_spectator_woman_pink_tshirt'
            : 'crowd_spectator_man_blue_tshirt',
        ).then((g) => {
          if (!this.active || this.detail !== group) return
          const object = clone(g.scene),
            mixer = new T.AnimationMixer(object),
            clip = g.animations.find((c) => c.name === 'andar')
          if (!clip) return
          const bounds = new T.Box3().setFromObject(object)
          object.scale.multiplyScalar(1.76 / (bounds.max.y - bounds.min.y))
          mixer.clipAction(clip).play()
          group.add(object)
          this.walkers.push({ object, mixer, s, x, stop, phase: i * 5.6 + rand(s) * 9 })
        })
      }
    }
  }
  update(sim, dt, eco) {
    const distance = Math.abs(this.index * 150 + 75 - sim.car.s)
    if (this.plantVerge && distance < (eco ? 258 : 309)) {
      this.plantVerge(eco)
      this.plantVerge = null
    }
    this.trees?.update(Math.max(0, distance - 75), eco, -this.root.position.x, -this.root.position.z)
    for (const { batch, limit } of this.ranges) batch.visible = distance < limit * (eco ? 0.77 : 1) + 65
    for (const b of this.root.children) if (b.userData.range) b.visible = distance < b.userData.range + 65
    this.zoneGroup.visible = !!sim.settings.events
    if (this.workSpecs.length && this.detail)
      for (const b of this.detail.children) if (b.userData.work) b.visible = !!sim.settings.events
    for (const { lane, item, scale } of this.localCars) {
      const { speed, reach, phase, dir, point, m, volume } = lane
      const density = sim.settings.density ?? 0.5,
        dt = (sim.time * speed) / (reach * 2)
      const count = (item.count =
        density > 0 && Math.abs(m - sim.car.s) < (eco ? 215 : 365)
          ? Math.min(eco ? 2 : 4, Math.ceil(density * (1 + volume * 3.4)))
          : 0)
      if (!count) continue
      const matrix = new T.Matrix4(),
        quat = new T.Quaternion(),
        size = new V(scale, scale, scale)
      for (let i = 0; i < count; i++) {
        const x = dir * reach * (2 * ((dt + phase + i / count) % 1) - 1)
        const p = point(x, dir),
          toward = point(x + dir, dir)
            .sub(p)
            .normalize()
        // Keep the vehicle's local up axis vertical while following grades.
        quat.setFromEuler(new T.Euler(-Math.asin(toward.y), Math.atan2(toward.x, toward.z), 0, 'YXZ'))
        item.setMatrixAt(i, matrix.compose(p, quat, size))
      }
      item.instanceMatrix.needsUpdate = true
    }
    for (let { stop, lenses } of this.signals) {
      const state = sim.light(stop)
      lenses.forEach((light, i) =>
        light.material.color.set(
          state === ['red', 'amber', 'green'][i] ? [0xff1208, 0xffb204, 0x09ff78][i] : 0x252222,
        ),
      )
    }
    for (let w of this.walkers) {
      w.object.visible = Math.abs(w.s - sim.car.s) < (eco ? 100 : 162)
      if (!w.object.visible) continue
      let phase = (sim.time * 1.2 + w.phase) % 32,
        k = phase < 16 ? phase : 32 - phase,
        p = sim.road.point(w.s + k - 8, w.x)
      if (w.stop) {
        const red = sim.light(w.stop) === 'red'
        if (red && !w.red && sim.lightPhase(w.stop) < 30) {
          w.started = sim.time
          w.dir = -(w.dir || 1)
        }
        w.red = red
        const t = clamp((sim.time - (w.started ?? -100)) / 13)
        p = sim.road.point(w.s, (w.dir || 1) * (2 * t - 1) * w.x)
        w.mixer.timeScale = t < 1 ? 1 : 0
        phase = w.dir > 0 ? 0 : 17
      }
      w.object.position.set(p.x - this.origin.x, p.y - this.origin.y + 0.11, p.z - this.origin.z)
      w.object.rotation.y = -p.a + (w.stop ? -pi / 2 : 0) + (phase < 16 ? pi : 0)
      w.mixer.update(dt)
    }
  }
  dispose() {
    this.active = false
    this.trees?.dispose()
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
    if (sim.road.scans) this.country = countryside(sim.road.scans)
    this.live = new Map()
    this.far = new Map()
    this.work = new T.Group()
    scene.add(this.work)
    this.basin = mesh(scene, box, grassMap.grass_ground, new V(0, -24, 0), 3900, 4, 3900)
    this.horizon = new Horizon(scene, grassMap.rock_face.map)
  }
  update(dt, weather, renderScale = 1) {
    // Reduce geometric detail as well as resolution on a busy GPU. Keep
    // separate entry and exit points so the vegetation doesn't oscillate.
    const q = this.sim.settings.quality
    const eco = (this.light = q === 'Eco' || (q === 'Balanced' && renderScale < (this.light ? 0.9 : 0.76)))
    const sim = this.sim,
      { road, car, settings } = sim,
      s = car.s,
      current = Math.floor(s / chunkLength)
    // Stream the next mapped town before its first road tile enters view.
    const area = road.city(car.free?.m ?? s, car.free ? 0 : 990)
    const pivot = (this.pivot = car.free ? area.pivot(car.free) : road.point(s, car.x)),
      reg = road.region(s)
    if (road.pilot && !car.free) pivot.y += road.pilot.art.height(s, car.x)
    if (this.network?.city !== area) {
      this.network?.dispose()
      this.pasture?.dispose()
      this.pasture = null
      let groundGroup
      if (area && !area.pilot && road.scans && !reg.desert) {
        area.prepare()
        groundGroup = new T.Group()
        this.pasture = createPasture(area, groundGroup, road.scans)
      }
      this.network = area
        ? new StreetWorld(this.scene, area, {
            Surface,
            model,
            mesh,
            box,
            steel,
            asphalt,
            paving,
            pasture: this.pasture,
            ground: reg.desert ? grassMap.dry_ground_rocks : grassMap.grass_ground,
          })
        : null
      if (groundGroup) this.network.group.add(groundGroup)
    }
    this.pasture?.update(
      pivot.x - area.x,
      pivot.z - area.z,
      eco,
      weather,
      sim.time,
      s < area.lo - 155 || s > area.hi + 155,
    )
    if (!road.pilot?.art.active(s)) road.scans?.update(weather)
    road.pilot?.art.update(this.scene, pivot, eco, weather, null, !!car.free, sim.time, s)
    this.network?.update(pivot, eco)
    if (car.free) {
      reg.grade = area.grade(car.free, car.yaw)
      reg.tunnel = false
      reg.structure = null
    }
    if (this.lastSection !== current) {
      this.lastSection = current
      for (const [i, o] of this.far)
        if (i <= current + 7 || i > current + 26) {
          o.root.removeFromParent()
          for (const child of o.root.children) child.geometry.dispose()
          this.far.delete(i)
        }
      for (let i = current + 8; i <= current + 26; i++) {
        if (this.far.has(i) || i * 150 > road.length) continue
        const s = i * 150,
          origin = road.point(s + 75),
          root = new T.Group()
        this.far.set(i, { origin, root })
        if (road.city(s) || road.pilot?.art.active(s)) continue
        const plan = section(road, i)
        if (!plan.sides.some((z) => z.urban || z.dense > 0.39 || z.kind === 'industry')) continue
        const loc = (m, l, h) => {
          const p = road.point(m, l)
          return new V(p.x - origin.x, p.y - origin.y + h, p.z - origin.z)
        }
        const overhead = road.overpasses.filter((m) => m > s - 115 && m < s + 265)
        streetscape({ root, Surface, loc, road, index: i, s, plan, overhead, skyOnly: true })
        this.scene.add(root)
      }
    }
    for (const { origin: o, root } of this.far.values())
      root.position.set(o.x - pivot.x, o.y - pivot.y, o.z - pivot.z)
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
      c.setDetail(i >= current - (eco ? 1 : 2) && i <= current + (eco ? 2 : 3), settings.peds)
      c.update(sim, dt, eco)
    }
    this.country?.update(weather)
    breeze(sim.time, weather)
    roomLight(weather.night)
    districtLight(weather.night, weather.cover)
    const m = reg.desert
      ? grassMap.dry_ground_rocks
      : reg.field
        ? grassMap.withered_grass
        : grassMap.grass_ground
    water.normalMap.offset.set(sim.time * 0.008, sim.time * 0.016)
    this.basin.material = m
    this.horizon.update(road, s, pivot, reg, weather)
    const white = reg.tunnel ? 0 : weather.cover,
      wet = reg.tunnel ? 0 : weather.wet
    surfaceState.snowDepth.value = white
    surfaceState.waterFilm.value = wet
    surfaceState.roadDivider.value = reg.median
    surfaceState.edgeDistance.value = reg.edge
    asphalt.roughness = 0.92 - 0.49 * wet
    asphalt.metalness = 0.02 + 0.22 * wet
    asphalt.color
      .set(reg.desert ? 0xb0a59c : reg.highway ? 0xb7b5b0 : 0xa19e9d)
      .multiplyScalar(1 - 0.41 * wet)
      .lerp(new T.Color(0xffffff), white)
    paint.color.set(0xfff8e8).multiplyScalar(1 - 0.35 * wet)
    turf.color
      .setRGB(0.65, 1.24, 0.62)
      .lerp(new T.Color(0xffffff), white)
      .multiplyScalar(1 + white * 2.2)
    for (let mat of Object.values(grassMap)) mat.color.setScalar(0.9 + white * 2.1)
    for (let mat of nightGlass) mat.emissiveIntensity = 0.02 + weather.night * 0.16
    lamps.color.set(weather.night > 0.35 ? 0xffedbc : 0xc8c8bc)
    const events = sim.events.filter((e) => e.type === 'work')
    if (events.map((e) => e.s).join() !== this.eventKey) {
      this.eventKey = events.map((e) => e.s).join()
      for (const child of this.work.children) child.dispose()
      this.work.clear()
      const drums = []
      for (const ev of events)
        for (let t = -50; t <= ev.length; t += ev.closed ? 10 : 7) {
          const u = clamp((t + 50) / 94)
          const x = ev.x + (ev.closed ? 3.1 - 4.54 * u : -0.36)
          drums.push(road.point(ev.s + t, x))
        }
      if (drums.length)
        for (const [geo, mat, dy, sz] of [
          [baseRing, dark, 0.055, 1],
          [drum, orange, 0.54, 1],
          [drum, paint, 0.51, 0.147],
          [drum, paint, 0.849, 0.146],
        ]) {
          const batch = new T.InstancedMesh(geo, mat, drums.length)
          const scale = mat === paint ? (dy > 0.6 ? 0.96 : 1.04) : 1
          drums.forEach((p, i) =>
            batch.setMatrixAt(i, new T.Matrix4().makeScale(scale, sz, scale).setPosition(p.x, p.y + dy, p.z)),
          )
          this.work.add(batch)
        }
    }
    this.work.position.set(-pivot.x, -pivot.y, -pivot.z)
    return reg
  }
  dispose() {
    for (let c of this.live.values()) c.dispose()
    this.live.clear()
    for (const { root } of this.far.values()) {
      root.removeFromParent()
      for (const child of root.children) child.geometry.dispose()
    }
    this.far.clear()
    for (const b of this.work.children) b.dispose()
    this.work.removeFromParent()
    this.basin.removeFromParent()
    this.network?.dispose()
    this.pasture?.dispose()
    this.country?.dispose()
    if (this.sim.road.pilot) this.sim.road.pilot.art.dispose()
    else this.sim.road.scans?.dispose()
    this.horizon.dispose()
  }
}
