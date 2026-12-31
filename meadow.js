import * as T from 'three'
import { rand } from './road.js'
const wind = { value: 0 },
  snow = { value: 0 }
const blades = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
blades.onBeforeCompile = (shader) => {
  shader.uniforms.breeze = wind
  shader.uniforms.frost = snow
  shader.vertexShader =
    'uniform float breeze,frost;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
 #include <begin_vertex>
 float topWeight=min(1.,position.y*position.y);
 transformed.x+=topWeight*(.034*sin(breeze*1.65+position.z*.31)+.028*sin(position.x*.7+breeze));
 transformed.y-=frost*topWeight*.36;`,
    )
}
export function breeze(t, w) {
  wind.value = t
  snow.value = w.cover
}
const shapes = {}
function tuft(crop) {
  if (shapes[crop]) return shapes[crop]
  const pos = [],
    colors = []
  function triangle(a, b, c, light) {
    pos.push(...a, ...b, ...c)
    for (const v of [0.32, 0.68, light]) colors.push(v, v, v * 0.86)
  }
  if (crop === 2) {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1,
        r = 0.24,
        x = Math.sin(a) * r,
        z = Math.cos(a) * r
      triangle([x - 0.035, 0, z], [x + 0.035, 0, z], [x, 1.14, z], 1.4)
      for (let j = 0; j < 6; j++) {
        const t = a + j * 2.45,
          h = 0.19 + j * 0.13,
          u = Math.sin(t),
          v = Math.cos(t),
          l = 0.39 - j * 0.027
        const A = [x - v * 0.07, h, z + u * 0.07],
          B = [x + v * 0.07, h, z - u * 0.07],
          C = [x + u * l, h + 0.22, z + v * l]
        triangle(A, B, C, 1.35)
        triangle(B, C, [x + u * l * 1.55, h + 0.088, z + v * l * 1.55], 1.15)
      }
    }
  } else
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4,
        x = Math.cos(a) * rand(i + 3) * 0.46,
        z = Math.sin(a) * rand(i + 8) * 0.46
      triangle(
        [x - 0.043, 0, z - 0.01],
        [x + 0.045, 0, z + 0.025],
        [x + Math.sin(a) * 0.2, 0.58 + rand(i) * 0.49, z + Math.cos(a) * 0.18],
        1.38,
      )
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return (shapes[crop] = g)
}
export function meadow({ root, s, road, plan, loc, relief, region, blocked, eco }) {
  const matrix = new T.Matrix4(),
    color = new T.Color()
  for (const z of plan.sides) {
    const side = z.side
    if (z.water || z.urban || (side === 1 && road.hub(s + 75, 95))) continue
    const dry = region.desert || region.prairie,
      forest = region.evergreen
    const corn =
      z.farm &&
      ['IL', 'IN', 'OH', 'IA', 'WI', 'MN', 'NE', 'MO', 'PA', 'NY'].includes(region.state) &&
      rand(Math.floor(s / 900) * 7 + side * 11) > 0.25
    for (const crop of z.farm ? [0, corn ? 2 : 1] : [0]) {
      const rows = eco ? 10 : 17,
        count = crop ? rows * 99 : eco ? 445 : 1070
      const batch = new T.InstancedMesh(tuft(crop), blades, count)
      let n = 0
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
        const width = crop ? 1.65 : 0.83 * scale
        matrix
          .makeRotationY(rand(k + 6) * 6.28)
          .scale(new T.Vector3(width, ht * (crop ? 0.98 : scale), width))
          .setPosition(loc(m, x * side, relief(m, side, x) - 0.025))
        batch.setMatrixAt(n, matrix)
        const seed = crop === 2 ? 0x789443 : crop ? 0xcbad56 : dry ? 0xbda567 : forest ? 0x888843 : 0x80964a
        batch.setColorAt(n++, color.set(seed).multiplyScalar(0.59 + rand(k + 13) * 0.96))
      }
      batch.count = n
      if (n) {
        root.add(batch)
        batch.userData.range = crop ? 255 : 128
      } else batch.dispose()
    }
  }
}
