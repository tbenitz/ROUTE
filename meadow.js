import * as T from 'three'
import { seedAtlas } from './pontiac-grass.js'
import { rand } from './road.js'
const wind = { value: 0 },
  snow = { value: 0 }
const blades = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
blades.onBeforeCompile = (shader) => {
  shader.uniforms.breeze = wind
  shader.uniforms.frost = snow
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_begin>',
    T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
  )
  shader.vertexShader =
    'uniform float breeze,frost;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
 #include <begin_vertex>
 float topWeight=min(1.,position.y*position.y);
 transformed.x+=topWeight*(.034*sin(breeze*1.65+position.z*.31)+.028*sin(position.x*.7+breeze));
 vec3 dist=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
 float edge=1.-smoothstep(62.,124.,length(dist.xz));
 transformed.y*=edge*(1.-frost*.64);`,
    )
}
export function breeze(t, w) {
  wind.value = t
  snow.value = w.cover
}
let tuftGeometry
function tuft() {
  if (tuftGeometry) return tuftGeometry
  const pos = [],
    colors = []
  function triangle(a, b, c, light) {
    pos.push(...a, ...b, ...c)
    for (const v of [0.32, 0.68, light]) colors.push(v, v, v * 0.86)
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      x = Math.cos(a) * rand(i + 3) * 0.46,
      z = Math.sin(a) * rand(i + 8) * 0.46
    triangle(
      [x - 0.014, 0, z - 0.01],
      [x + 0.014, 0, z + 0.025],
      [x + Math.sin(a) * 0.2, 0.58 + rand(i) * 0.49, z + Math.cos(a) * 0.18],
      1.38,
    )
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  // Diffuse light transmitted through thin leaves. Keep the tips bright
  // from both sides, even when looking across the sun.
  const normals = Float32Array.from(pos, (_, i) => (i % 3 === 1 ? 1 : 0))
  g.setAttribute('normal', new T.BufferAttribute(normals, 3))
  return (tuftGeometry = g)
}
export function meadow({ root, s, road, plan, loc, relief, region, blocked, eco }) {
  const matrix = new T.Matrix4(),
    color = new T.Color()
  for (const z of plan.sides) {
    const side = z.side
    if (z.water || z.urban || (side === 1 && road.hub(s + 75, 95))) continue
    const dry = region.desert || region.prairie,
      forest = region.evergreen
    const farm = planting(s, side, region)
    for (const crop of z.farm ? [0, farm.kind] : [0]) {
      const rows = eco ? 8 : 12,
        count = crop ? rows * 99 : eco ? 454 : 895
      const batch = crop ? null : new T.InstancedMesh(tuft(), blades, count)
      const cover = new T.InstancedMesh(clump(crop), leaf, count)
      let n = 0,
        clumps = 0
      for (let i = 0; i < count; i++) {
        const k = s * 43 + i * 7 + side * 9876
        const m = s + (crop ? Math.floor(i / rows) * 1.51 + 0.21 * rand(k) : rand(k) * 150)
        const r = road.at(m),
          x = r.edge + (crop ? 10 + (i % rows) * 1.65 : 2.3 + rand(k + 4) ** 1.7 * (region.desert ? 11 : 6.5))
        if (
          blocked(m) ||
          Math.abs(r.curve) * x > 0.52 ||
          (!crop && region.desert && rand(k + 32) < 0.77) ||
          plan.lots.some((l) => l.side === side && Math.hypot(m - l.m, x - l.x) < l.radius + 3)
        )
          continue
        const scale = 0.55 + rand(k + 5) * 0.84,
          ht =
            crop === 2
              ? 1.8 + 0.47 * rand(k + 3)
              : crop
                ? 0.62
                : region.desert
                  ? 0.32
                  : z.street
                    ? 0.19
                    : forest
                      ? 0.5
                      : 0.37
        const width = crop ? 1.65 : 0.74 * scale
        matrix
          .makeRotationY(rand(k + 6) * 6.28)
          .scale(new T.Vector3(width, ht * (crop ? 0.98 : scale), width))
          .setPosition(loc(m, x * side, relief(m, side, x) - 0.025))
        batch?.setMatrixAt(n, matrix)
        const seed = crop === 2 ? 0x708537 : crop ? 0xb59d4e : dry ? 0xbda567 : forest ? 0x778040 : 0x829448
        batch?.setColorAt(n, color.set(seed).multiplyScalar(0.62 + rand(k + 13) * 0.65))
        n++
        if (crop || x > r.edge + 3.8) {
          cover.setMatrixAt(clumps, matrix)
          cover.setColorAt(
            clumps++,
            color
              .setRGB(0.97, dry || crop === 1 ? 0.79 : 1, dry ? 0.63 : 0.91)
              .multiplyScalar(0.57 + rand(k + 19) * 0.36),
          )
        }
      }
      cover.count = clumps
      if (batch) batch.count = n
      if (n) {
        root.add(cover)
        cover.userData.range = crop ? 226 : 132
        if (crop === 0) {
          root.add(batch)
          batch.userData.range = 115
        }
      } else {
        batch?.dispose()
        cover.dispose()
      }
    }
  }
}

const cornStates = new Set(['IL', 'IN', 'OH', 'IA', 'WI', 'MN', 'NE', 'MO', 'PA', 'NY'])
const foliage = new Map()
const leaf = new T.MeshLambertMaterial({ alphaTest: 0.42, side: T.DoubleSide, vertexColors: true })
leaf.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, { breeze: wind, frost: snow })
  shader.vertexShader =
    'uniform float breeze,frost;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
   #include <begin_vertex>
   vec3 center=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
   float crop=1.-step(.5,uv.y);
   float d=length(center.xz);
   transformed.x+=position.y*.046*sin(breeze*1.62+instanceMatrix[3].x*.51+instanceMatrix[3].z*.25);
   transformed.y*=(1.-.62*frost)*(1.-smoothstep(53.+crop*63.,118.+crop*90.,d));
  `,
    )
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_begin>',
    T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
  )
}
function clump(kind) {
  if (foliage.has(kind)) return foliage.get(kind)
  if (!leaf.map) leaf.map = seedAtlas()
  const p = [],
    col = [],
    uv = [],
    indices = []
  const left = kind === 1 ? 0.5 : 0,
    bottom = kind === 2 ? 0 : 0.5
  for (let j = 0; j < 2; j++) {
    const x = j ? 0 : 0.74,
      z = j ? 0.74 : 0
    p.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z)
    uv.push(
      left + 0.005,
      bottom + 0.005,
      left + 0.495,
      bottom + 0.005,
      left + 0.495,
      bottom + 0.495,
      left + 0.005,
      bottom + 0.495,
    )
    for (let i = 0; i < 4; i++) {
      const c = i < 2 ? 0.32 : 1.23
      col.push(c, c, c)
    }
    const a = j * 4
    indices.push(a, a + 1, a + 2, a, a + 2, a + 3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      p.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  )
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  foliage.set(kind, g)
  return g
}
const tones = [0xb39852, 0x887434, 0xa49c52, 0x637c33, 0x526e28].map((c) => new T.Color(c).toArray())
export function planting(s, side, region) {
  const k = rand(Math.floor(s / 750) * 7 + side * 11)
  const corn = cornStates.has(region.state) && k > 0.32
  return { kind: corn ? 2 : 1, rgb: tones[(corn ? 3 : 0) + Math.floor(((k * 13) % 1) * (corn ? 2 : 3))] }
}
// The same scans used in the pilot, blended at two scales. Large patches
// follow field strips while mipmapped furrows disappear below a pixel.
export function countryside(kit) {
  const cover = { value: 0 },
    wet = { value: 0 }
  function surface(crop) {
    const m = new T.MeshLambertMaterial({ map: kit.grass, vertexColors: crop, side: T.DoubleSide })
    m.customProgramCacheKey = () => (crop ? 'field' : 'verge')
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { frost: cover, wetGround: wet })
      sh.fragmentShader =
        'uniform float frost,wetGround;\n' +
        sh.fragmentShader.replace(
          '#include <map_fragment>',
          `
    vec2 p=vMapUv*10.;
    vec3 base=texture2D(map,p*.39).rgb;
    vec3 broad=texture2D(map,mat2(.8,.6,-.6,.8)*p*.076).rgb;
    float brightness=clamp(base.g*2.71+broad.g*1.67,.23,1.43);
    float patches=.5+.3*sin(p.y*.053+p.x*.26)+.2*sin(p.y*.46-p.x*.19);
    ${
      crop
        ? `
    float track=abs(mod(abs(p.x),28.8)-5.65);
    float fade=1.-smoothstep(.19,.57,fwidth(p.x));
    float row=.77+.17*cos(p.x*7.62)*fade+.18*patches;
    row*=1.-fade*.38*(1.-smoothstep(.08,.34,abs(track-.81)));
    diffuseColor.rgb*=row*(.66+.38*brightness);
    `
        : `
    diffuseColor.rgb=mix(vec3(.059,.109,.019),vec3(.182,.175,.05),patches*.75)*(.35+.74*brightness)+base*.112;
    `
    }
    diffuseColor.rgb=mix(diffuseColor.rgb*(1.-wetGround*.27),vec3(.72,.76,.77),frost);
    `,
        )
    }
    return m
  }
  const grass = surface(false),
    field = surface(true)
  return {
    grass,
    field,
    update(w) {
      cover.value = w.cover
      wet.value = w.wet
    },
    dispose() {
      grass.dispose()
      field.dispose()
    },
  }
}
