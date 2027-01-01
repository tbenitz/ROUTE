// One shared set of unit-height meshes for the mapped towns and the road.
// Lobes occupy actual volumes. Only their small-scale leaf gaps use a texture.
import * as T from 'three'
import { rand } from './road.js'

const TAU = 2 * Math.PI
const meshes = new Map()
const material = new T.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.44 })
const shadow = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  color: 0x0e1304,
  opacity: 0.58,
})
const disk = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
shadow.defines = { USE_UV: '' }
shadow.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    `
    float d=2.*distance(vUv,vec2(.5));
    diffuseColor.a *= .67*(1.-smoothstep(0.,1.,d))+.33*(1.-smoothstep(.01,.26,d));
  `,
  )
}

// Tileable leaf detail in linear space. Coherent gaps in the clusters leave
// views through to branches. Mipmaps close tiny gaps before they can sparkle.
function leafTexture() {
  const n = 256,
    pixels = new Uint8Array(n * n * 4)
  let seed = 5337
  function noise(size) {
    const knots = Float32Array.from({ length: size * size }, () => rand(seed++))
    return (x, z) => {
      x *= size / n
      z *= size / n
      const u = x % 1,
        v = z % 1,
        a = Math.floor(x),
        b = Math.floor(z) * size,
        c = (a + 1) % size,
        d = (b + size) % knots.length
      return (
        ((1 - u) * knots[a + b] + u * knots[c + b]) * (1 - v) +
        ((1 - u) * knots[a + d] + u * knots[c + d]) * v
      )
    }
  }
  const large = noise(14),
    mid = noise(28),
    small = noise(65)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (x + y * n) * 4
      const shade = 0.26 * large(x, y) + 0.38 * mid(x, y) + 0.36 * small(x, y)
      const tint = rand(seed++)
      const value = 24 + 121 * shade ** 2 + 52 * tint
      pixels.set([value, value * 0.99, value * 0.93, shade + 0.2 * tint > 0.59 ? 255 : 0], i)
    }
  for (let k = 0; k < 2800; k++) {
    const a = rand(seed++) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      x = Math.floor(n * rand(seed++)),
      y = Math.floor(n * rand(seed++))
    const value = 46 + 207 * rand(seed++) ** 1.5
    if (!pixels[(y * n + x) * 4 + 3] && rand(seed++) < 0.985) continue
    for (let u = -3; u <= 3; u++)
      for (let v = -3; v <= 3; v++) {
        if ((u * c + v * s) ** 2 + 4 * (u * s - v * c) ** 2 > 7) continue
        const i = (((x + u + n) % n) + ((y + v + n) % n) * n) * 4
        pixels.set([value, Math.min(255, value * 1.06), value * 0.82, 255], i)
      }
  }
  const tex = new T.DataTexture(pixels, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
material.onBeforeCompile = (shader) => {
  // Use the dominant plane of each facet. This keeps leaves in model space
  // without stretching at grazing angles, and costs one sample per fragment.
  const varying = 'varying vec3 vTwig;\n'
  shader.vertexShader =
    varying +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vTwig = 2.14*position;
  `,
    )
  shader.fragmentShader =
    varying +
    shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
    vec3 n=abs(cross(dFdx(vTwig),dFdy(vTwig)));
    vec2 face=n.x>n.y && n.x>n.z?vTwig.yz:(n.y>n.z?vTwig.xz:vTwig.xy);
    vec4 leaf=texture2D(map,vMapUv.x<0.?vMapUv:face,-.94);
    if(vMapUv.x<0.) diffuseColor.rgb*=.58+.92*leaf.r;
    else {
      float grazing=abs(dot(normalize(vViewPosition),normalize(vNormal)));
      float close=1.-smoothstep(66.,235.,vViewPosition.z);
      leaf.a+=mix(.066,-.13+.092*grazing,close);
      diffuseColor*=leaf;
    }
  `,
    )
}

// Create one of four crown forms. A given branch has the same seed, direction
// and reach at every resolution, so changing detail preserves the silhouette.
function template(form, lod) {
  const id = form * 4 + lod
  if (meshes.has(id)) return meshes.get(id)
  if (!material.map) material.map = leafTexture()
  const pos = [],
    norm = [],
    uv = [],
    colors = [],
    indices = []
  const pine = form === 2,
    bush = form === 3
  const leaf = new T.Color([0x819450, 0x78904c, 0x567954, 0x809144][form])
  const bark = new T.Color(0x736049)
  const shapeSeed = form * 227 + 32
  function limb(p, q, r, w, sides) {
    const axis = new T.Vector3().subVectors(q, p).normalize()
    const side = new T.Vector3(0, 0, 1).cross(axis).normalize()
    const other = new T.Vector3().crossVectors(side, axis)
    const start = pos.length / 3
    for (let j = 0; j <= sides; j++) {
      const t = (j * TAU) / sides,
        dir = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(other, Math.sin(t))
      for (const end of [0, 1]) {
        const v = end
            ? q.clone().addScaledVector(axis, w * 0.34)
            : p.clone().addScaledVector(axis, -r * 0.31),
          d = end ? w : r
        pos.push(v.x + d * dir.x, v.y + d * dir.y, v.z + d * dir.z)
        norm.push(dir.x, dir.y, dir.z)
        uv.push(-2 + j / sides, end)
        const light = (0.52 + 0.54 * rand((j % sides) + 12)) * (end ? 1 : 0.79)
        colors.push(bark.r * light, bark.g * light, bark.b * light)
      }
      const i = start + j * 2
      if (j < sides) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    }
  }
  function crown(x, y, z, r, h, k, n, bands, brightness, cone = false) {
    const start = pos.length / 3
    const u0 = rand(k + 87),
      v0 = rand(k + 515)
    const skew = (rand(k + 93) - 0.5) * 0.6
    for (let i = 0; i <= bands; i++) {
      const f = i / bands,
        t = (f - 0.5) * Math.PI
      const radius = cone ? (i === 0 || i === bands ? 0 : 1 - (f - 1 / bands) * 1.2) : Math.cos(t)
      const level = cone ? (i === 0 ? -1 : -0.82 + (1.82 * (i - 1)) / (bands - 1)) : Math.sin(t)
      for (let j = 0; j <= n; j++) {
        const a = (j / n + u0) * TAU + 0.25 * Math.sin(i * 2)
        const g = k + i * 57 + (i === 0 || i === bands ? 0 : j % n)
        const irregular = 0.73 + rand(g + 19) * 0.53
        const dx = radius * Math.cos(a),
          dz = radius * Math.sin(a)
        const dy = level + radius * (rand(g + 101) - 0.5) * 0.42
        const py = y + h * dy
        pos.push(x + r * (dx * irregular + skew * level), py, z + r * dz * irregular)
        norm.push(dx + 1.2 * x, (cone ? 0.43 : dy * 0.64) + 0.39, dz + 1.2 * z)
        uv.push(u0 + j / n, v0 + f)
        const light = brightness * (0.68 + 0.56 * rand(g + 31)) * (0.55 + py * 0.74 + 0.22 * dy)
        colors.push(leaf.r * light, leaf.g * light, leaf.b * light)
        const p = start + i * (n + 1) + j
        if (i < bands && j < n) {
          if (i > 0) indices.push(p, p + n + 1, p + 1)
          if (i + 1 < bands) indices.push(p + n + 1, p + n + 2, p + 1)
        }
      }
    }
  }
  const V = T.Vector3
  const base = new V(0, -0.038, 0),
    fork = new V(0.009, 0.226, -0.013),
    top = new V(-0.031, 0.81, 0.04)
  if (!bush) {
    if (lod < 2) {
      const foot = new V(-0.004, 0.068, 0.002)
      limb(base, foot, 0.032, 0.02, lod ? 5 : 8)
      limb(foot, fork, 0.02, 0.016, lod ? 5 : 8)
      limb(fork, top, 0.016, 0.004, lod ? 4 : 6)
    } else limb(base, new V(0.01, 0.55, 0), 0.021, 0.01, 3)
  }
  if (pine) {
    for (let j = 0; j < [8, 6, 4, 2][lod]; j++) {
      const f = j / ([8, 6, 4, 2][lod] - 1)
      const y = 0.15 + 0.59 * f,
        r = 0.245 - 0.15 * f
      const h = (lod === 3 ? 0.26 : 0.18) + 0.02 * f
      crown(0, y + h - 0.04 * f, 0, r, h, 930 + j, [11, 8, 6, 5][lod], [4, 3, 3, 2][lod], 1, true)
      if (lod > 1) continue
      for (let i = 0; i < (lod ? 4 : 7); i++) {
        const a = j * 1.72 + i * 2.4
        const x = r * Math.cos(a),
          z = r * Math.sin(a)
        if (!lod) limb(new V(0, y + 0.096, 0), new V(x, y + 0.044, z), 0.006, 0.002, 3)
        crown(
          x * 0.83,
          y + 0.051,
          z * 0.83,
          0.38 * r,
          0.39 * r,
          47 * j + i * 211,
          lod ? 4 : 6,
          lod ? 2 : 3,
          1.11,
          true,
        )
      }
    }
  } else if (lod === 3) {
    crown(
      0,
      bush ? 0.44 : 0.635,
      0,
      bush ? 0.58 : form ? 0.326 : 0.411,
      bush ? 0.56 : 0.365,
      shapeSeed,
      6,
      3,
      1,
    )
  } else {
    const count = bush ? 9 : 14
    for (let j = 0; j < count; j++) {
      const k = j * 173 + shapeSeed
      const f = j / (count - 1),
        a = j * 2.4 + rand(k) * 0.53
      const y = (bush ? 0.22 : 0.427) + f * (bush ? 0.55 : 0.4) + (rand(k + 1) - 0.5) * 0.083
      const reach = (0.75 + 0.33 * rand(k + 2)) * (bush ? 0.38 : form ? 0.186 : 0.266) * Math.sqrt(1 - f * f)
      const x = Math.cos(a) * reach,
        z = Math.sin(a) * reach
      const r = (bush ? 0.295 : form ? 0.16 : 0.177) * (0.84 + rand(k + 3) * 0.32)
      const h = (bush ? 0.279 : form ? 0.187 : 0.15) * (0.9 + 0.16 * rand(k + 4))
      const end = new V(x, y, z)
      const knee = new V(
        0.54 * x + 0.054 * (rand(k + 16) - 0.5),
        y - 0.102 + 0.126 * (rand(k + 17) - 0.5),
        0.63 * z - 0.033,
      )
      if (!bush && lod < 2) {
        const p = fork.clone().lerp(top, f * 0.67)
        if (!lod) {
          limb(p, knee, 0.011, 0.008, 5)
          limb(knee, end, 0.008, 0.003, 4)
        } else limb(p, end, 0.011, 0.004, 3)
      }
      if (lod === 2 && j % 2 && j < count - 1) continue
      const scale = [0.94, 1.05, 1.32][lod]
      crown(x, y, z, r * scale, h * scale, k, [7, 6, 4][lod], [4, 3, 3][lod], 0.93)
      if (lod === 2) continue
      for (let m = 0; m < (lod ? 1 : 5); m++) {
        const seed = k + 37 * m
        const t = a + m * 2.39
        const tip = new V(
          x + 0.85 * r * Math.cos(t),
          y + h * (rand(seed + 5) - 0.55) * 1.5,
          z + 0.85 * r * Math.sin(t),
        )
        if (!lod) limb(knee, tip, 0.004, 0.001, 3)
        crown(tip.x, tip.y, tip.z, 0.46 * r, 0.49 * h, seed + 74, lod ? 4 : 5, lod ? 2 : 3, 1.08)
      }
    }
  }
  const g = new T.BufferGeometry()
  for (const [name, data] of [
    ['position', pos],
    ['normal', norm],
    ['color', colors],
    ['uv', uv],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, name === 'uv' ? 2 : 3))
  g.setIndex(indices)
  g.computeBoundingBox()
  g.scale(1, 1 / g.boundingBox.max.y, 1)
  meshes.set(id, g)
  return g
}

// Planting stays fixed in the group's local coordinates. Compute orientation,
// trunk width, tint and crown form only the first time a tree comes into view.
const scale = new T.Vector3()
function instance({ x, y, z, h, seed, pine, bush }) {
  const w = h * (0.79 + 0.43 * rand(seed + 21))
  const light = 0.76 + 0.48 * rand(seed + 24)
  const transform = new T.Matrix4().makeRotationY(TAU * rand(seed + 37))
  transform.scale(scale.set(w, h, w * (0.83 + 0.27 * rand(seed + 12))))
  transform.setPosition(x, y, z)
  return {
    form: bush ? 3 : pine ? 2 : rand(seed + 55) < 0.58 ? 0 : 1,
    transform,
    tint: new T.Color(light * (0.78 + 0.39 * rand(seed + 9)), light, light * (0.8 + 0.4 * rand(seed + 10))),
    size: Math.max(0.8, Math.min(2.2, 12 / h)),
  }
}
function detail(d, eco) {
  if (eco) d *= 1.42
  return d < 57 ? 0 : d < 126 ? 1 : d < 272 ? 2 : 3
}

// Pool instanced meshes per resolution and species, including in dense towns.
// Mesh buffers grow geometrically. Reuse the unit meshes across route changes.
export function plantTrees(parent, rows, distance = 0, eco = false) {
  const buckets = Array.from({ length: 17 }, () => [])
  const batches = [],
    cache = new WeakMap()
  let previous = -1,
    lastX = Infinity,
    lastZ = Infinity,
    lastEco
  function update(d, low = false, eyeX, eyeZ) {
    const local = Number.isFinite(eyeX) && Number.isFinite(eyeZ)

    if (low === lastEco && (local ? (eyeX - lastX) ** 2 + (eyeZ - lastZ) ** 2 < 49 : previous === d)) return
    previous = local ? -1 : d
    lastEco = low
    lastX = eyeX
    lastZ = eyeZ
    for (const bucket of buckets) bucket.length = 0
    for (const row of rows) {
      const { x, z, bush } = row
      const range = local ? Math.sqrt((x - eyeX) ** 2 + (z - eyeZ) ** 2) : d
      if (range > (low ? 930 : 1180) || (bush && range > (low ? 288 : 412))) continue
      let tree = cache.get(row)
      if (!tree) {
        tree = instance(row)
        cache.set(row, tree)
      }
      const lod = detail(range * tree.size, low)
      buckets[tree.form * 4 + lod].push(tree)
      if (range < (low ? 86 : 163)) buckets[16].push(tree)
    }
    for (let id = 0; id < buckets.length; id++) {
      const bucket = buckets[id],
        shade = id === 16
      let mesh = batches[id]
      if (!bucket.length) {
        if (mesh) mesh.visible = false
        continue
      }
      if (!mesh || mesh.instanceMatrix.count < bucket.length) {
        if (mesh) {
          mesh.removeFromParent()
          mesh.dispose()
        }
        const g = shade ? disk : template(id >> 2, id % 4)
        const capacity = T.MathUtils.ceilPowerOfTwo(bucket.length)
        batches[id] = mesh = new T.InstancedMesh(g, shade ? shadow : material, capacity)
        mesh.castShadow = !shade && id % 4 === 0
        mesh.receiveShadow = !shade && id % 4 < 2
        parent.add(mesh)
      }
      mesh.visible = true
      mesh.count = bucket.length
      for (let i = 0; i < bucket.length; i++) {
        const tree = bucket[i]
        mesh.setMatrixAt(i, tree.transform)
        if (shade) mesh.instanceMatrix.array[i * 16 + 13] += 0.057
        else mesh.setColorAt(i, tree.tint)
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  update(distance, eco)
  return {
    update,
    dispose() {
      for (const mesh of batches)
        if (mesh) {
          mesh.removeFromParent()
          mesh.dispose()
        }
    },
  }
}
