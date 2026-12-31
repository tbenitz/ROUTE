// ROUTE • vehicle presentation, local forward = -Z, distances in metres.
// The original Game-Assets GLBs each contain a single closed exterior mesh.
// Isolate the tyre faces and keep their baked materials, then rig each axle.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { VEHICLES } from './sim.js'

const sources = new Map()
const urls = [
  './vehicles/',
  'https://raw.githubusercontent.com/tbenitz/Game-Assets/main/vehicles/',
  'https://tbenitz.github.io/Game-Assets/vehicles/',
]
const loader = new GLTFLoader()
const { PI } = Math
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const mesh = (p, g, m, x = 0, y = 0, z = 0) => {
  const o = new T.Mesh(g, m)
  o.position.set(x, y, z)
  p.add(o)
  return o
}
const group = (p, x = 0, y = 0, z = 0) => {
  const o = new T.Group()
  o.position.set(x, y, z)
  p.add(o)
  return o
}
function painted(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  if (draw) draw(c.getContext('2d'))
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
// Calibration samples in the original orthographic views, 245 px/GLB unit.
// Axles [front z, rear z, axle height y, radius, track half-width].
// Head & tail clusters [x, y, width, height]. Plate y, trim, eye y & z.
const rig = [
  [[118, 391, 157, 38, 84], [73, 127, 27, 7], [65, 109, 43, 6], 143, 0xd42531, 1.08, 0.04],
  [[96, 377, 170, 36, 77], [64, 134, 29, 7], [66, 115, 23, 10], 125, 0xabbac4, 1.24, -0.15],
  [[101, 376, 187, 44, 84], [68, 115, 32, 8], [77, 102, 12, 23], 136, 0x587f9e, 1.55, -0.1],
  [[111, 377, 209, 41, 87], [73, 133, 17, 16], [78, 154, 24, 9], 158, 0x43b7d8, 1.67, -1.15],
  [[87, 389, 210, 31, 70], [64, 159, 20, 12], [74, 146, 9, 29], 156, 0x6895af, 1.73, -1.48],
  [[123, 351, 188, 29, 65], [56, 183, 17, 5], [62, 160, 10, 23], 177, 0x229dcf, 2.02, -4.16],
  [[90, 372, 195, 38, 82], [69, 136, 17, 17], [82, 154, 10, 16], 148, 0xad8454, 1.45, -0.23],
  [[77, 362, 203, 35, 66], [57, 164, 24, 9], [77, 154, 13, 18], 183, 0xca3d3e, 1.86, -1.43],
  [[111, 367, 173, 32, 73], [58, 139, 32, 8], [72, 128, 14, 14], 133, 0x547ecd, 1.26, -0.16],
]

const shadowMap = painted(128, 128, (c) => {
  for (let i = 0; i < 26; i++) {
    c.fillStyle = 'rgba(0,0,0,.056)'
    c.beginPath()
    c.roundRect(i, i, 128 - i * 2, 128 - i * 2, 29 - i * 0.7)
    c.fill()
  }
})
const shadowMat = new T.MeshBasicMaterial({
  map: shadowMap,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
})
const backingMat = new T.MeshStandardMaterial({ color: 0x121419, roughness: 0.98 })
const shadowGeo = new T.PlaneGeometry(1, 1).rotateX(-PI / 2)
const glowMap = painted(64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.22, 'rgba(255,255,255,.43)')
  g.addColorStop(0.53, 'rgba(255,255,255,.09)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = g
  c.fillRect(0, 0, 64, 64)
})
const glowMat = new T.PointsMaterial({
  map: glowMap,
  transparent: true,
  blending: T.AdditiveBlending,
  vertexColors: true,
  size: 2.3,
  depthWrite: false,
  toneMapped: false,
})
glowMat.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <logdepthbuf_vertex>',
    'gl_PointSize=max(gl_PointSize,4.);\n#include <logdepthbuf_vertex>',
  )
}
const beamMat = new T.MeshBasicMaterial({
  map: painted(128, 256, (c) => {
    for (let j = 0; j < 256; j++) {
      const t = j / 256,
        w = 63 - 41 * t
      const g = c.createLinearGradient(64 - w, 0, 64 + w, 0)
      for (const x of [0, 0.25, 0.42, 0.5, 0.58, 0.75, 1])
        g.addColorStop(
          x,
          'rgba(255,239,201,' +
            Math.sin(Math.PI * x) ** 1.5 * (0.018 + 0.46 * t * t) * Math.min(1, 8 * t, 14 * (1 - t)) +
            ')',
        )
      c.fillStyle = g
      c.fillRect(0, j, 128, 1)
    }
  }),
  transparent: true,
  blending: T.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
})
const lampMat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false })
const sharedPlateGeo = new T.PlaneGeometry(0.32, 0.16)
const pavementWeather = { value: new T.Vector2() }
function winterPaint(geo, mat, height) {
  const pos = geo.attributes.position,
    normals = geo.attributes.normal
  const mask = new Float32Array(pos.count)
  for (let n = 0; n < pos.count; n++) {
    const exposure = T.MathUtils.smoothstep(pos.getY(n) / height, 0.35, 0.55)
    const mottling = Math.sin(47 * pos.getX(n) + 21 * pos.getZ(n)) * Math.cos(64 * pos.getZ(n))
    mask[n] = exposure * T.MathUtils.smoothstep(normals.getY(n) + 0.14 * mottling, 0.37, 0.95)
  }
  geo.setAttribute('frost', new T.BufferAttribute(mask, 1))
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceWeather = pavementWeather
    shader.vertexShader =
      'attribute float frost; varying float exposed;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nexposed=frost;')
    shader.fragmentShader =
      'varying float exposed; uniform vec2 surfaceWeather;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\nfloat patchSnow=exposed*surfaceWeather.x; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.82,.88),patchSnow);',
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor*(1.-.4*surfaceWeather.y),.92,patchSnow);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-patchSnow;',
        )
  }
}
// For cars beyond 52 m, weld positions into a coarse spatial grid and drop
// collapsed faces. Separate UV coordinates along atlas seams stay intact.
function distanceMesh(geo, spec) {
  const pos = geo.attributes.position,
    indices = geo.index.array
  const bins = new Map(),
    cells = [],
    buffer = pos.clone(),
    kept = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const code =
      Math.round((x * 16) / spec.width) +
      64 * Math.round((y * 13) / spec.height) +
      2048 * Math.round((z * 34) / spec.length)
    let entry = bins.get(code)
    if (!entry) {
      entry = { x: 0, y: 0, z: 0, n: 0 }
      bins.set(code, entry)
    }
    entry.x += x
    entry.y += y
    entry.z += z
    entry.n++
    cells.push(entry)
  }
  cells.forEach(({ x, y, z, n }, i) => buffer.setXYZ(i, x / n, y / n, z / n))
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2]
    if (cells[a] !== cells[b] && cells[b] !== cells[c] && cells[a] !== cells[c]) kept.push(a, b, c)
  }
  const g = new T.BufferGeometry()
  for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name])
  g.setAttribute('position', buffer)
  g.setIndex(kept)
  return g
}

export function loadCar(index) {
  if (!sources.has(index)) {
    const task = (async () => {
      let gltf, error
      for (const base of urls) {
        try {
          gltf = await loader.loadAsync(base + VEHICLES[index].model + '.glb')
          break
        } catch (e) {
          error = e
        }
      }
      if (!gltf) throw error
      return prepare(index, gltf.scene.children[0])
    })()
    sources.set(index, task)
    task.then(
      (result) => {
        task.value = result
      },
      () => sources.delete(index),
    )
  }
  return sources.get(index)
}

function prepare(i, source) {
  const spec = VEHICLES[i],
    [axle, head, tail, plateY] = rig[i]
  const geo = source.geometry,
    mat = source.material
  geo.computeBoundingBox()
  const size = geo.boundingBox.getSize(vec()),
    center = geo.boundingBox.getCenter(vec())
  const sx = spec.width / size.x,
    sy = spec.height / size.y,
    sz = spec.length / size.z
  const minY = geo.boundingBox.min.y
  const px = (x) => (x / 245) * sx,
    py = (y) => ((130 - y) / 245 - minY) * sy
  const pz = (z) => ((z - 245) / 245 + center.z) * sz
  const wheels = []
  for (let k = 0; k < 4; k++) wheels.push(vec((k % 2 ? 1 : -1) * px(axle[4]), py(axle[2]), pz(axle[k >> 1])))
  const ry = py(axle[2] - axle[3]) - py(axle[2]),
    rz = (sz * axle[3]) / 245
  geo.translate(-center.x, -geo.boundingBox.min.y, -center.z)
  geo.rotateY(PI)
  geo.scale(sx, sy, sz)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  mat.metalness = 0.5
  mat.roughness = 0.95
  mat.envMapIntensity = 0.86
  mat.map.anisotropy = 4
  winterPaint(geo, mat, spec.height)
  // Preserve shared UV and normal buffers. Only triangle index lists change.
  const pos = geo.attributes.position,
    idx = geo.index.array
  const cuts = [[], [], [], [], []]
  for (let n = 0; n < idx.length; n += 3) {
    const a = idx[n],
      b = idx[n + 1],
      c = idx[n + 2]
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3
    const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3
    const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
    const k = (x > 0 ? 1 : 0) + (z > 0 ? 2 : 0),
      d = wheels[k]
    const radial = ((y - d.y) / ry) ** 2 + ((z - d.z) / rz) ** 2
    const wheel = Math.abs(x) > Math.abs(d.x) * 0.82 && radial < (y < d.y ? 0.99 : 0.905)
    cuts[wheel ? k : 4].push(a, b, c)
  }
  const parts = cuts.map((indices) => {
    const g = new T.BufferGeometry()
    for (const name in geo.attributes) g.setAttribute(name, geo.attributes[name])
    g.setIndex(indices)
    return g
  })
  const rubber = new T.CylinderGeometry(1, 1, 1, 30)
    .rotateZ(PI / 2)
    .scale(Math.min(0.19, spec.width * 0.09), ry * 0.98, rz * 0.98)
  // Place emitter strips directly on the original curved bodywork.
  const ray = new T.Raycaster()
  function sample(x, y, side) {
    ray.set(vec(x, y, side * spec.length), vec(0, 0, -side))
    const hit = ray.intersectObject(source, false)[0]
    return hit ? hit.point.z + side * 0.012 : side * (spec.length * 0.5 + 0.002)
  }
  const lenses = [],
    points = []
  function lamp(sign, x, y, width, height, side, key) {
    const faces = []
    const centerX = sign * px(x),
      centerY = py(y)
    const w = px(width),
      h = Math.min((height / 245) * sy, 0.245)
    const steps = 5
    for (let k = 0; k <= steps; k++) {
      const lx = centerX + (k / steps - 0.5) * w
      const hh = h * (k === 0 || k === steps ? 0.35 : 0.5)
      for (const o of [-hh, hh]) faces.push([lx, centerY + o, sample(lx, centerY + o, side)])
    }
    for (let j = 0; j < steps * 2; j += 2) {
      for (const v of [0, 1, 2, 2, 1, 3]) lenses.push({ xyz: faces[j + v], key })
    }
    points.push({ xyz: [centerX, centerY, sample(centerX, centerY, side) + side * 0.135], key })
  }
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? 'r' : 'l'
    for (const [dir, [x, y, w, h]] of [
      [-1, head],
      [1, tail],
    ]) {
      lamp(sign, x - w * 0.09, y, w * 0.8, h, dir, dir > 0 ? 'tail' : 'head')
      lamp(sign, x + w * 0.42, y, w * 0.19, h, dir, side)
      if (dir > 0) lamp(sign, x - w * 0.22, y + h * 0.66, w * 0.48, Math.max(2, h * 0.21), dir, 'back')
    }
    if (i === 7 || i === 8) {
      for (const dir of [-1, 1])
        lamp(sign, i === 7 ? 65 : 24, i === 7 ? 51 : 59, i === 7 ? 15 : 32, 8, dir, sign > 0 ? 'blue' : 'red')
    }
  }
  const registration = painted(256, 128, (c) => {
    c.fillStyle = '#c8d8df'
    c.fillRect(0, 0, 256, 128)
    c.strokeStyle = '#425462'
    c.lineWidth = 5
    c.strokeRect(4, 4, 248, 120)
    c.fillStyle = '#183754'
    c.fillRect(6, 6, 244, 29)
    c.fillStyle = '#fff'
    c.textAlign = 'center'
    c.font = 'bold 21px sans-serif'
    c.fillText('R O U T E', 128, 29)
    c.fillStyle = '#183754'
    c.font = 'bold 59px monospace'
    c.fillText('USA ' + (120 + i * 16), 128, 101, 224)
    for (const x of [26, 230]) {
      c.fillStyle = '#758491'
      c.beginPath()
      c.arc(x, 16, 4, 0, PI * 2)
      c.fill()
    }
  })
  const plateMat = new T.MeshStandardMaterial({
    map: registration,
    roughness: 0.42,
    emissiveMap: registration,
    emissive: 0x242424,
  })
  const plate = vec(0, py(plateY), sample(0, py(plateY), 1) + 0.008)
  return { geo: distanceMesh(geo, spec), mat, parts, wheels, rubber, plate, plateMat, lenses, points, ry, rz }
}

function lamps(parent, data) {
  const geometry = (slots) => {
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        slots.flatMap((s) => s.xyz),
        3,
      ),
    )
    g.setAttribute(
      'color',
      new T.Float32BufferAttribute(new Float32Array(slots.length * 3), 3).setUsage(T.DynamicDrawUsage),
    )
    return g
  }
  const surface = geometry(data.lenses),
    halos = geometry(data.points)
  mesh(parent, surface, lampMat)
  const glow = new T.Points(halos, glowMat)
  glow.frustumCulled = false
  parent.add(glow)
  const colors = { head: 0, tail: 0, l: 0, r: 0, back: 0, red: 0, blue: 0 }
  const color = new T.Color()
  let prev = -1
  return {
    update(s, t, far) {
      const signal = s.signal || 0
      const blink = signal !== 0 && t % 0.84 < 0.43
      const lights = s.lights || 0
      const brakes = !!s.brake,
        reverse = s.gear < 0
      const flashing = s.emergency ? (t % 0.55 < 0.275 ? 1 : 2) : 0
      const night = Math.round((s.night || 0) * 8)
      const key =
        lights + 4 * brakes + 8 * reverse + 16 * (blink ? signal + 2 : 0) + 128 * flashing + 512 * night
      glow.visible = !!(brakes || lights || blink || reverse || flashing)
      if (prev === key) return
      prev = key
      colors.head = lights === 2 ? 0xffffff : lights ? 0xfff5da : 0x83898e
      colors.tail = brakes ? 0xff3923 : lights ? 0xf1150d : 0x960a0a
      colors.l = blink && signal !== 1 ? 0xffac1e : 0x88380a
      colors.r = blink && signal !== -1 ? 0xffac1e : 0x88380a
      colors.back = reverse ? 0xfff8dc : 0x8c9295
      colors.red = flashing === 1 ? 0xff1620 : 0x91121b
      colors.blue = flashing === 2 ? 0x179aff : 0x104b91
      for (const [slots, g] of [
        [data.lenses, surface],
        [data.points, halos],
      ]) {
        const attr = g.getAttribute('color')
        slots.forEach(({ key }, i) => {
          color.set(colors[key])
          if (g === halos)
            color.multiplyScalar(
              color.r < 0.8 && color.b < 0.8
                ? 0
                : (0.19 + night * (key === 'head' ? 0.58 : 0.18)) * (key === 'tail' && brakes ? 1.4 : 1),
            )
          else if (color.r < 0.8 && color.b < 0.8) color.multiplyScalar(1 - night * 0.085)
          attr.setXYZ(i, color.r, color.g, color.b)
        })
        attr.needsUpdate = true
      }
    },
    dispose() {
      surface.dispose()
      halos.dispose()
    },
  }
}

/** Build after await loadCar(index). Root transform follows the road surface.
 * update(state, seconds, inCabin, distanceInMetres) never sets the root pose.
 * setMirror(texture) takes a normal (unmirrored) rear-camera render target. */
export function makeCar(index, player = false) {
  const data = sources.get(index)?.value
  if (!data) throw new Error('Wait for loadCar(' + index + ') before makeCar')
  const spec = VEHICLES[index],
    root = new T.Group(),
    shell = group(root),
    detail = group(shell)
  const body = group(detail)
  const hull = mesh(body, data.parts[4], data.mat)
  hull.castShadow = player
  hull.receiveShadow = true
  mesh(body, sharedPlateGeo, data.plateMat, ...data.plate.toArray())
  const distant = mesh(shell, data.geo, data.mat)
  distant.visible = false
  const tires = data.wheels.map((position, k) => {
    const pivot = group(detail, ...position.toArray())
    // Account for minor vertical stretch in models resized to game dimensions.
    const squash = group(pivot)
    squash.scale.y = data.ry / data.rz
    const spin = group(squash)
    const unscale = group(spin)
    unscale.scale.y = data.rz / data.ry
    mesh(unscale, data.parts[k], data.mat, -position.x, -position.y, -position.z)
    mesh(pivot, data.rubber, backingMat, -Math.sign(position.x) * 0.075)
    return { pivot, spin }
  })
  const fixtures = group(shell),
    lamp = lamps(fixtures, data)
  const shadow = mesh(root, shadowGeo, shadowMat, 0, 0.036, 0)
  shadow.scale.set(spec.width * 1.57, 1, spec.length * 1.39)
  const beam = player ? null : mesh(root, shadowGeo, beamMat, 0, 0.048, -10.6)
  if (beam) beam.scale.set(9, 1, 18)
  let cabin,
    mirror,
    spot,
    clock = 0,
    angle = 0
  if (player) {
    // Always keep the light allocated. Toggle intensity, avoiding a shader
    // recompile of every object when the driver toggles the headlamps.
    spot = new T.SpotLight(0xfff4df, 0, 85, 0.51, 0.5, 1.38)
    spot.position.set(0, spec.height * 0.48 + 0.47, -spec.length / 2 - 0.08)
    spot.target.position.set(0, 0.03, -spec.length / 2 - 29)
    root.add(spot, spot.target)
  }
  const eyeX = spec.width * 0.218,
    eyeY = rig[index][5],
    eyeZ = rig[index][6]
  const eyes = [vec(-eyeX, eyeY, eyeZ), vec(eyeX, eyeY, eyeZ), vec(0, eyeY + 0.045, eyeZ + 1.04)]
  root.userData.eyes = eyes
  root.userData.setMirror = (texture) => {
    mirror = texture
    cabin?.setMirror(texture)
  }
  root.userData.update = (s, dt = 0, interior = false, distance = 0) => {
    const far = !player && distance > 52
    if (beam) beam.visible = distance < 176 && s.night > 0.22 && !!s.lights && !s.radar
    const inside = player && !!interior
    shell.visible = !inside
    detail.visible = !far
    distant.visible = far
    clock += dt
    if (spot) {
      pavementWeather.value.set(s.cover || 0, s.wet || 0)
      spot.intensity = (s.lights === 2 ? 4750 : s.lights ? 1680 : 0) * (0.035 + 0.965 * (s.night ?? 1))
      spot.distance = s.lights === 2 ? 137 : 70
      spot.angle = s.lights === 2 ? 0.37 : 0.52
    }
    if (inside && !cabin) {
      cabin = interiorKit(root, index, eyes[0])
      root.userData.cabinFrame = cabin.frame
      if (mirror) cabin.setMirror(mirror)
    }
    if (cabin) {
      cabin.frame.visible = inside
      if (inside) cabin.update(s, clock)
    }
    if (inside) return
    fixtures.rotation.set(far ? 0 : s.pitch || 0, 0, far ? 0 : s.roll || 0)
    fixtures.scale.z = far ? 1.01 : 1
    if (!far) {
      const steer = T.MathUtils.clamp(s.steer || 0, -0.34, 0.34)
      body.rotation.x = s.pitch || 0
      body.rotation.z = s.roll || 0
      angle = (angle + ((s.v || 0) * dt) / spec.radius) % (PI * 2)
      for (let k = 0; k < 4; k++) {
        const wheel = s.wheels?.[k]
        tires[k].pivot.rotation.y = k < 2 ? -steer : 0
        tires[k].pivot.position.y =
          data.wheels[k].y + T.MathUtils.clamp((wheel?.compression || 0) * 0.23, -0.021, 0.028)
        tires[k].spin.rotation.x = -(wheel?.spin ?? s.spin ?? angle)
      }
    }
    lamp.update(s, clock, far)
  }
  root.userData.dispose = () => {
    lamp.dispose()
    cabin?.dispose()
    spot?.dispose()
    root.removeFromParent()
  }
  return root
}

// Original cabins approximating the layout and sightline of each vehicle
// class. These aren't replicas of production dashboards or scanned interiors.
function gauges(spec, accent) {
  const tex = painted(896, 316),
    c = tex.image.getContext('2d')
  tex.generateMipmaps = false
  tex.minFilter = T.LinearFilter
  const tint = '#' + accent.toString(16).padStart(6, '0')
  let next = -1
  const label = (text, x, y, size, col = '#eff9ff', font = 'Arial') => {
    c.font = 'bold ' + size + 'px ' + font
    c.fillStyle = col
    c.textAlign = 'center'
    c.fillText(text, x, y)
  }
  const dial = (x, fraction, upper, increment, units, value) => {
    const y = 154,
      lo = 0.79 * PI,
      sweep = 1.42 * PI
    const arc = (r, start, end, width, color) => {
      c.strokeStyle = color
      c.lineWidth = width
      c.beginPath()
      c.arc(x, y, r, lo + sweep * start, lo + sweep * end)
      c.stroke()
    }
    arc(127, 0, 1, 11, '#29313b')
    arc(127, 0.86, 1, 11, '#c63322')
    if (fraction > 0) arc(127, 0, Math.min(1, fraction), 9, '#65cbec')
    const steps = upper / increment
    for (let k = 0; k <= steps * 4; k++) {
      const angle = lo + (sweep * k) / (steps * 4),
        dx = Math.cos(angle),
        dy = Math.sin(angle),
        r = k % 4 ? 112 : 106
      c.beginPath()
      c.moveTo(x + dx * r, y + dy * r)
      c.lineTo(x + dx * 119, y + dy * 119)
      c.strokeStyle = k % 4 ? '#5c737c' : '#fff'
      c.lineWidth = 3
      c.stroke()
      if (k % 4 === 0) label((k * increment) / 4, x + dx * 87, y + dy * 87 + 7, 18)
    }
    label(value, x, y + 17, 52)
    label(units, x, y + 50, 18, '#9eb6c3')
    const a = lo + sweep * Math.min(1, fraction)
    c.beginPath()
    c.moveTo(x + Math.cos(a) * 70, y + Math.sin(a) * 70)
    c.lineTo(x + Math.cos(a) * 130, y + Math.sin(a) * 130)
    c.lineWidth = 6
    c.strokeStyle = '#ff694b'
    c.stroke()
  }
  function update(s, t) {
    if (t < next) return
    next = t + 0.067
    const mph = Math.abs(s.v || 0) / 0.44704
    const mphMax = Math.ceil(spec.top / 20) * 20,
      revMax = Math.ceil(spec.redline / 1000)
    c.fillStyle = '#070e16'
    c.fillRect(0, 0, 896, 316)
    c.fillStyle = tint
    c.fillRect(335, 33, 226, 5)
    dial(163, mph / mphMax, mphMax, 20, 'MPH', Math.round(mph))
    dial(733, (s.rpm || 0) / (revMax * 1000), revMax, 1, '×1000 RPM', ((s.rpm || 0) / 1000).toFixed(1))
    label('R  O  U  T  E', 448, 75, 22, '#bed6e2')
    label(s.park ? 'P' : s.gear < 0 ? 'R' : s.gear || 'D', 448, 156, 79, s.park ? '#ffb456' : '#f3fbff')
    label(s.auto ? 'AUTO DRIVE' : s.cruise ? 'CRUISE' : '', 448, 191, 23, '#77efba')
    label(
      Math.floor((s.odo || 0) / 1609.344)
        .toString()
        .padStart(6, '0') + ' MI',
      448,
      228,
      22,
      '#bed6e2',
      'monospace',
    )
    c.fillStyle = '#24343f'
    c.fillRect(344, 257, 208, 11)
    c.fillStyle = (s.fuel ?? 1) < 0.14 ? '#ff6237' : '#72daba'
    c.fillRect(344, 257, 208 * (s.fuel ?? 1), 11)
    label('E', 323, 269, 20)
    label('F', 573, 269, 20)
    if (s.signal && t % 0.84 < 0.43) {
      if (s.signal !== 1) label('◀', 309, 101, 39, '#80ff9b')
      if (s.signal !== -1) label('▶', 587, 101, 39, '#80ff9b')
    }
    if (s.lights)
      label(s.lights === 2 ? 'HIGH' : 'LIGHTS', 681, 287, 19, s.lights === 2 ? '#84baff' : '#67eea6')
    if (s.brake) label('BRAKE', 178, 287, 19, '#ff6847')
    tex.needsUpdate = true
  }
  return { tex, update }
}

// Batch the many small parts on the wheel and dash into two draw calls.
function trimBatch(parent) {
  const parts = []
  function add(g, col, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed()
    g.rotateX(rx)
    g.rotateY(ry)
    g.rotateZ(rz)
    g.translate(x, y, z)
    const color = new T.Color(col),
      values = new Float32Array(g.attributes.position.count * 3)
    for (let k = 0; k < values.length; k += 3) color.toArray(values, k)
    g.setAttribute('color', new T.BufferAttribute(values, 3))
    parts.push(g)
  }
  return {
    add,
    pad(x, y, z, w, h, d, r, col, rx, ry, rz) {
      const g = r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d)
      add(g, col, x, y, z, rx, ry, rz)
    },
    finish() {
      const combined = mergeGeometries(parts)
      parts.forEach((g) => g.dispose())
      return mesh(
        parent,
        combined,
        new T.MeshStandardMaterial({
          roughness: 0.7,
          metalness: 0.16,
          vertexColors: true,
          emissive: 0x050607,
        }),
      )
    },
  }
}

function interiorKit(root, index, eye) {
  const spec = VEHICLES[index],
    frame = group(root, 0, eye.y, eye.z)
  const x = eye.x,
    w = spec.width * 0.46,
    bus = index === 5,
    work = [3, 4, 5, 7].includes(index)
  const accent = rig[index][4],
    ink = 0x101317,
    charcoal = 0x262a30,
    satin = 0x6a747d,
    soft = 0x373e44
  const cabin = trimBatch(frame),
    bar = cabin.pad
  const roof = bus ? 0.72 : work ? 0.44 : 0.327,
    rake = bus ? 0.14 : work ? 0.34 : 0.54
  // Roof, floor, pillars and door trim.
  bar(0, roof + 0.034, 0.64, w * 2 + 0.02, 0.085, 3.12, 0.04, ink)
  bar(0, -0.94, 0.64, w * 2 + 0.03, 0.12, 3.4, 0, ink)
  bar(0, roof - 0.03, -0.945 + rake, w * 2, 0.105, 0.135, 0.04, charcoal)
  for (const side of [-1, 1]) {
    const ax = w * side
    bar(ax, -0.536, 0.59, 0.125, 0.65, 3.07, 0.038, charcoal)
    bar(ax, -0.19, 0.585, 0.113, 0.065, 3.04, 0.018, ink)
    bar(ax, -0.246, 0.625, 0.142, 0.012, 2.9, 0.004, satin)
    bar(ax, -0.27, 0.625, 0.135, 0.008, 2.9, 0, accent)
    bar(ax, -0.42, 0.18, 0.218, 0.085, 0.62, 0.039, soft)
    bar(ax * 0.943, -0.305, -0.19, 0.075, 0.035, 0.15, 0.012, satin)
    bar(ax, 0.01, 0.45, 0.136, 1.5, 0.105, 0.028, ink)
    bar(ax, 0.01, 1.63, 0.147, 1.5, 0.17, 0.032, ink)
    const a = vec(ax * 0.995, -0.226, -0.986),
      b = vec(ax * 0.903, roof, -0.986 + rake)
    const q = new T.Quaternion().setFromUnitVectors(vec(0, 1, 0), b.clone().sub(a).normalize())
    const g = new RoundedBoxGeometry(0.082, a.distanceTo(b) + 0.09, 0.102, 2, 0.036)
    g.applyQuaternion(q)
    cabin.add(g, charcoal, ...a.clone().lerp(b, 0.5).toArray())
    // Visor and roof grab handle.
    bar(ax * 0.5, roof - 0.041, -0.925 + rake, 0.4, 0.061, 0.191, 0.018, soft, 0.18)
    bar(ax * 0.895, roof - 0.044, 0, 0.028, 0.024, 0.19, 0.01, satin)
    // Seat shell with sculpted bolsters, head restraint and piping.
    const sx = Math.abs(x) * side
    for (const z of [0.31, 1.53]) {
      bar(sx, -0.361, z, 0.506, 0.705, 0.168, 0.068, ink, -0.125)
      bar(sx, -0.38, z - 0.072, 0.346, 0.62, 0.08, 0.035, charcoal, -0.125)
      bar(sx, -0.685, z - 0.233, 0.489, 0.142, 0.581, 0.06, charcoal)
      bar(sx, 0.042, z + 0.03, 0.283, 0.22, 0.149, 0.064, charcoal, -0.13)
      for (const edge of [-1, 1]) {
        bar(sx + edge * 0.19, -0.37, z - 0.077, 0.107, 0.621, 0.169, 0.048, charcoal, -0.125)
        bar(sx + edge * 0.14, -0.354, z - 0.14, 0.006, 0.52, 0.008, 0.003, accent, -0.125)
      }
    }
  }
  bar(0, -0.609, 1.88, w * 2, 0.892, 0.105, 0.016, ink)
  bar(0, 0.071, 1.874, w * 1.9, 0.427, 0.01, 0, 0x303944)
  const hoodColor = [
    0xb41928, 0x9fa6a9, 0x17232d, 0x619bb0, 0xdcdde0, 0x4c8fa8, 0x191c22, 0xebebeb, 0x26292b,
  ][index]
  const overhang = spec.length * 0.5 + eye.z - 0.91
  if (overhang > 0.35) {
    bar(0, -0.38, -0.932 - overhang / 2, w * 1.93, 0.134, overhang, 0.067, hoodColor, -0.075)
    for (const side of [-1, 1])
      bar(
        side * w * 0.734,
        -0.329,
        -0.941 - overhang / 2,
        0.041,
        0.034,
        overhang * 0.86,
        0.016,
        hoodColor,
        -0.075,
      )
  }
  // Layered padded cowl, instrument shroud and vents.
  bar(0, -0.483, -0.847, w * 2, 0.498, 0.458, 0.058, charcoal)
  bar(0, -0.298, -0.848, w * 2, 0.132, 0.493, 0.048, ink)
  bar(0, -0.33, -0.615, w * 2, 0.016, 0.031, 0.006, satin)
  bar(0, -0.344, -0.614, w * 2, 0.009, 0.032, 0.003, accent)
  bar(x, -0.247, -0.739, 0.416, 0.172, 0.272, 0.051, ink)
  bar(x, -0.24, -0.604, 0.382, 0.149, 0.045, 0.021, satin, -0.2)
  bar(x, -0.24, -0.601, 0.373, 0.142, 0.048, 0.019, ink, -0.2)
  const cluster = gauges(spec, accent)
  const dial = mesh(
    frame,
    new T.PlaneGeometry(0.341, 0.12),
    new T.MeshBasicMaterial({ map: cluster.tex, toneMapped: false }),
    x,
    -0.24,
    -0.573,
  )
  dial.rotation.x = -0.2
  for (const vx of [w * 0.8, -w * 0.8, 0]) {
    const vd = vx === 0 ? 0.32 : 0.151
    bar(vx, -0.284, -0.599, vd, 0.061, 0.034, 0.014, 0x07090b, -0.16)
    for (let j = -2; j <= 2; j++)
      bar(vx, -0.283 + j * 0.009, -0.581 - j * 0.0015, vd - 0.02, 0.004, 0.008, 0.001, soft)
    bar(vx, -0.282, -0.57, 0.037, 0.009, 0.008, 0.003, satin)
  }
  bar(0, -0.506, -0.592, 0.384, 0.282, 0.143, 0.034, ink, -0.2)
  bar(0, -0.465, -0.502, 0.316, 0.174, 0.024, 0.01, satin, -0.22)
  bar(0, -0.465, -0.499, 0.307, 0.165, 0.03, 0.009, 0x060c13, -0.22)
  for (const side of [-1, 1]) {
    cabin.add(new T.CylinderGeometry(0.024, 0.024, 0.026, 24), satin, side * 0.124, -0.592, -0.47, PI * 0.5)
    cabin.add(new T.CylinderGeometry(0.022, 0.022, 0.026, 24), ink, side * 0.124, -0.592, -0.466, PI * 0.5)
  }
  bar(0, -0.654, 0.069, 0.31, 0.27, 1.31, 0.06, ink)
  bar(0, -0.504, -0.201, 0.077, 0.149, 0.085, 0.026, charcoal, 0.22)
  bar(0, -0.424, -0.201, 0.087, 0.057, 0.099, 0.02, satin)
  // Steering column, tilting rim, three spokes and thumb controls.
  const wx = x,
    wy = work ? -0.444 : -0.418,
    wz = -0.427
  cabin.add(new T.CylinderGeometry(0.05, 0.066, 0.23, 16), ink, wx, wy - 0.023, wz - 0.103, PI * 0.46)
  const hub = group(frame, wx, wy, wz)
  hub.rotation.x = work ? -0.64 : -0.315
  const wheel = group(hub)
  const rim = trimBatch(wheel),
    radius = work ? 0.193 : 0.174
  rim.add(new T.TorusGeometry(radius, 0.017, 10, 56), ink, 0, 0, 0)
  rim.add(new T.TorusGeometry(radius - 0.006, 0.0034, 6, 64), soft, 0, 0, 0.014)
  rim.add(new T.TorusGeometry(radius, 0.0178, 10, 6, 0.102), accent, 0, 0, 0, 0, 0, PI * 0.5 - 0.051)
  rim.pad(0, -radius * 0.64, 0, 0.045, radius * 0.68, 0.022, 0.01, charcoal)
  rim.pad(0, -radius * 0.64, 0.012, 0.009, radius * 0.59, 0.002, 0, satin)
  for (const side of [-1, 1]) {
    rim.pad(side * 0.111, -0.011, 0, 0.124, 0.046, 0.024, 0.01, soft, 0, 0, side * 0.11)
    rim.pad(side * 0.111, -0.007, 0.013, 0.051, 0.033, 0.003, 0.001, ink, 0, 0, side * 0.11)
    for (let k = -1; k <= 1; k++)
      rim.pad(side * 0.111 + k * 0.013, -0.006, 0.015, 0.008, 0.004, 0.001, 0, satin)
  }
  rim.pad(0, 0, 0.012, 0.149, 0.108, 0.046, 0.022, charcoal)
  rim.pad(0, 0.009, 0.036, 0.051, 0.025, 0.004, 0.002, satin)
  rim.pad(0, 0.009, 0.039, 0.044, 0.019, 0.004, 0.002, ink)
  rim.pad(0, 0.009, 0.041, 0.026, 0.005, 0.002, 0, accent)
  rim.finish()
  // All three mirrors share one rear camera. The side panels crop its edges.
  const glassMat = new T.MeshBasicMaterial({ color: 0x526671, toneMapped: false })
  function glass(mx, my, mz, width, height, yaw, slice) {
    const geo = new T.PlaneGeometry(width, height),
      uv = geo.attributes.uv
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, slice[1] - (slice[1] - slice[0]) * uv.getX(k), uv.getY(k))
    }
    mesh(frame, geo, glassMat, mx, my, mz).rotation.y = yaw
    bar(
      mx - Math.sin(yaw) * 0.023,
      my,
      mz - Math.cos(yaw) * 0.023,
      width + 0.021,
      height + 0.018,
      0.043,
      0.02,
      ink,
      0,
      yaw,
    )
  }
  const mirrorY = work ? 0.229 : 0.192
  bar(0, mirrorY + 0.07, -0.754, 0.026, 0.16, 0.039, 0.01, ink)
  glass(0, mirrorY, -0.693, 0.259, 0.083, 0, [0, 1])
  for (const side of [-1, 1]) {
    bar(side * w, -0.163, -0.704, 0.232, 0.063, 0.081, 0.025, ink)
    glass(
      side * (w + 0.102),
      -0.108,
      -0.693,
      0.168,
      0.098,
      -side * 0.51,
      side === -1 ? [0.655, 1] : [0, 0.345],
    )
  }
  cabin.finish()
  const screen = painted(512, 256, (c) => {
    c.fillStyle = '#09141e'
    c.fillRect(0, 0, 512, 256)
    c.textAlign = 'center'
    c.font = 'bold 26px Arial'
    c.fillStyle = '#a6dded'
    c.fillText('R  O  U  T  E', 256, 86)
    c.fillStyle = '#4a7282'
    c.fillRect(97, 114, 318, 2)
    c.font = 'bold 21px Arial'
    c.fillStyle = '#f4fbff'
    c.fillText(spec.name.toUpperCase(), 256, 163)
    c.font = '18px Arial'
    c.fillStyle = '#93afbf'
    c.fillText(spec.power + ' HP    /    ' + spec.ratios.length + ' SPEED', 256, 209)
  })
  mesh(
    frame,
    new T.PlaneGeometry(0.279, 0.14),
    new T.MeshBasicMaterial({ map: screen, toneMapped: false }),
    0,
    -0.465,
    -0.48,
  ).rotation.x = -0.22
  return {
    frame,
    setMirror(map) {
      glassMat.map = map
      glassMat.color.set(map ? 0xeef7ff : 0x526671)
      glassMat.needsUpdate = true
    },
    update(s, t) {
      wheel.rotation.z = -(s.steer || 0) * 10.2
      frame.rotation.z = (s.roll || 0) * 0.72
      frame.rotation.x = (s.pitch || 0) * 0.72
      cluster.update(s, t)
    },
    dispose() {
      const materials = new Set()
      frame.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose()
          materials.add(o.material)
        }
      })
      materials.forEach((m) => m.dispose())
      screen.dispose()
      cluster.tex.dispose()
    },
  }
}
