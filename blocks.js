import * as T from 'three'
import { normalizeBuilding } from './buildings.js'
import { rand } from './road.js'
const blacktop = new T.MeshLambertMaterial({ color: 0x58595a, side: T.DoubleSide })
const white = new T.MeshLambertMaterial({ color: 0xfaf8ed, side: T.DoubleSide })
const gold = new T.MeshLambertMaterial({ color: 0xffce4c, side: T.DoubleSide })
const sidewalk = new T.MeshLambertMaterial({ color: 0xb9b6ac, side: T.DoubleSide })
const bay = new T.PlaneGeometry(1, 1),
  shell = new T.BoxGeometry()
const casing = new T.MeshStandardMaterial({ color: 0x393832, roughness: 0.6 })
const materials = {},
  textures = {},
  night = { value: 0 }
const lightPool = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  color: 0xffd294,
})
export function roomLight(n) {
  night.value = n
  lightPool.opacity = n * 0.31
}
function layer(id) {
  if (!textures[id]) {
    const t = (textures[id] = new T.TextureLoader().load('assets/rooms/' + id + '.webp'))
    t.colorSpace = T.SRGBColorSpace
  }
  return { value: textures[id] }
}
function windowGlass(id, home) {
  const key = id + (home ? 100 : 0)
  if (materials[key]) return materials[key]
  return (materials[key] = new T.ShaderMaterial({
    uniforms: {
      farLayer: layer('far' + (id % 4)),
      midLayer: layer((home ? [12, 13, 14, 15, 18, 19] : [0, 1, 3, 6, 24, 26])[id % 6]),
      nearLayer: layer(id % 2 ? 'desk' : 'table'),
      night,
      lit: { value: home && id % 3 === 0 ? 0.08 : 0.85 },
    },
    vertexShader: `varying vec2 v; varying vec3 eye;
 void main(){
 v=uv;
 vec4 world=modelMatrix*vec4(position,1.);
 vec3 ray=cameraPosition-world.xyz;
 eye=vec3(dot(ray,normalize(modelMatrix[0].xyz)),dot(ray,normalize(modelMatrix[1].xyz)),dot(ray,normalize(modelMatrix[2].xyz)));
 gl_Position=projectionMatrix*viewMatrix*world;
 }`,
    fragmentShader: `varying vec2 v; varying vec3 eye;
 uniform sampler2D farLayer,midLayer,nearLayer;
 uniform float night,lit;
 void main(){
 vec2 delta=clamp(eye.xy/max(.5,eye.z),-2.,2.);
 vec2 room=vec2(.5)+vec2(.39,.61)*(v-.5)-.095*delta;
 vec3 col=texture2D(farLayer,room).rgb;
 vec2 p=(v-vec2(.48,.31))*vec2(2.15,1.46)+.5-.17*delta;
 vec4 item=texture2D(midLayer,p);
 if(all(greaterThan(p,vec2(0.)))&&all(lessThan(p,vec2(1.))))col=mix(col,item.rgb,item.a);
 p=(v-vec2(.09,.05))*vec2(3.,1.95)+.5-.05*delta;
 item=texture2D(nearLayer,p);
 if(all(greaterThan(p,vec2(0.)))&&all(lessThan(p,vec2(1.))))col=mix(col,item.rgb,item.a);
 float fresnel=pow(1.-max(0.,normalize(eye).z),3.);
 col=col*mix(.48,lit,night)+mix(vec3(.085,.135,.19),vec3(.005,.012,.025),night)*(.45+1.5*fresnel+v.y*.4);
 if(abs(v.x-.5)<.012||v.y>.79&&v.y<.815||min(min(v.x,1.-v.x),min(v.y,1.-v.y))<.024)col=vec3(.028,.025,.023)*(1.-.78*night);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  }))
}
// Bay windows are attached to the normalized model footprint, with recessed
// sides so the glass has a return wall at grazing angles.
export function fitBay(group, key, specs, size) {
  normalizeBuilding(key, specs)
  const home = /bungalow|ranch-style|cape-cod/.test(key)
  if (!home && !/storefront|general-store|strip-mall|fast-food|corner-cafe/.test(key)) return
  for (const [, p, k, a, mode, , stretch] of specs) {
    if (mode !== 'foot' || Math.abs(p.x) + Math.abs(p.z) > 225) continue
    const sc = k / Math.max(size.x, size.z),
      width = sc * size.x,
      height = sc * size.y * stretch
    if (width < 6 || height < 2.6) continue
    const wrapper = new T.Group()
    wrapper.position.copy(p)
    wrapper.rotation.y = a
    group.add(wrapper)
    for (const side of home ? [1] : [-1, 1]) {
      const w = Math.min(width * 0.27, home ? 2.55 : 5.5),
        h = home ? 1.35 : 2.25,
        z = size.z * sc * 0.5
      const board = new T.Mesh(shell, casing)
      board.scale.set(w + 0.18, h + 0.22, 1.6)
      board.position.set(side * width * 0.255, home ? 1.75 : 1.54, z - 0.68)
      const glass = new T.Mesh(
        bay,
        windowGlass(Math.floor(Math.abs(p.z * 31 + p.x * 51 + side * 2)) % 12, home),
      )
      glass.position.copy(board.position)
      glass.position.z += 0.815
      glass.scale.set(w, h, 1)
      wrapper.add(board, glass)
    }
  }
}
export function blocks({ road, s, end, root, Surface, loc, add, sign, peds }) {
  if (!blacktop.map) {
    const load = (file) => {
      const t = new T.TextureLoader().load('assets/' + file + '.webp')
      t.colorSpace = T.SRGBColorSpace
      t.wrapS = t.wrapT = T.RepeatWrapping
      return t
    }
    blacktop.map = load('asphalt_02color')
    blacktop.color.set(0xa8a7a5)
    sidewalk.map = load('pavement')
  }
  const h = road.hub(s + 75, 76)
  if (!h) return
  const { m, front: f, outer: o, high, lines } = h
  if (!lightPool.map) {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const ctx = c.getContext('2d'),
      g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
    g.addColorStop(0, 'white')
    g.addColorStop(0.32, 'rgba(255,255,255,.49)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 96, 96)
    lightPool.map = new T.CanvasTexture(c)
  }
  const pools = new Surface()
  const tar = new Surface(),
    yellow = new Surface(),
    paint = new Surface(),
    walk = new Surface()
  function ribbon(dst, a, b, width, height, offset = 0) {
    const ds = b[0] - a[0],
      dx = b[1] - a[1],
      l = Math.hypot(ds, dx),
      n = Math.ceil(l / 3)
    const at = (t, x) => loc(a[0] + t * ds - (x * dx) / l, a[1] + t * dx + (x * ds) / l, height)
    for (let i = 0; i < n; i++) {
      const t = i / n,
        u = (i + 1) / n,
        A = offset - width,
        B = offset + width
      dst.panel(at(t, A), at(t, B), at(u, B), at(u, A), 0, (t * l) / 6, width / 3, (u * l) / 6)
    }
  }
  if (m >= s && m < end) {
    for (const { points, width, one } of lines)
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i]
        ribbon(tar, a, b, width, one ? 0.012 : 0.017)
        if (one) {
          for (const side of [-1, 1])
            ribbon(side === 1 ? paint : yellow, a, b, 0.078, 0.036, side * (width - 0.47))
        } else {
          const len = Math.hypot(b[0] - a[0], b[1] - a[1])
          for (let j = 9; j < len - 7; j += 10) {
            const at = (t) => [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len]
            const [q, x] = at(j)
            if (points[0][0] === points[1][0] ? Math.abs(x - f) < 8 : Math.abs(q - m) < 8) continue
            ribbon(yellow, at(j), at(j + 3), 0.085, 0.044)
          }
        }
      }
    for (const side of [-1, 1]) {
      const q = m + side * 40
      for (const x of [f - 6.3, f + 6.3, o - 6.3, o + 6.3])
        ribbon(walk, [q - 33, x], [q + 33, x], 1.16, 0.074)
      const houses = [
        'brick-bungalow-house',
        'ranch-style-house',
        'blue-suburban-house',
        'cape-cod-house',
        'split-level-house',
        'gray-suburban-house',
        'craftsman-bungalow-house',
      ]
      const pick = (k) => houses[Math.floor(rand(m + k) * houses.length)]
      for (let i = -1; i <= 1; i++) {
        const a = q + i * 21
        add(pick(a + 11), a, o + 19, 12 + rand(a) * 3, -Math.PI / 2, 'foot', -0.13)
        ribbon(walk, [a - 3, o + 5], [a - 3, o + 16], 1.65, 0.04)
        add('tree_small_02', a + 7, o + 10, 3 + rand(a + 17) * 10, a, 'y', -0.25)
        if (i !== 0) add(pick(a + 9), a, o - 18, 13, Math.PI / 2, 'foot', -0.17)
      }
      if (h.services || h.pop > 21000) {
        ribbon(tar, [q - 29, f + 18], [q + 29, f + 18], 12, 0.023)
        ribbon(tar, [q + 21, f + 4], [q + 21, f + 16], 3.7, 0.039)
        const key = h.services
          ? side < 0
            ? 'modern-gas-station'
            : 'fast-food-restaurant'
          : 'downtown-storefront-row'
        add(key, q, f + 23, 20, -Math.PI / 2, 'foot', 0.02)
        for (let i = 0; i < 4; i++) {
          ribbon(paint, [q - 22 + i * 3, f + 7], [q - 22 + i * 3, f + 12], 0.058, 0.057)
          if (i % 2)
            add(
              i === 1 ? 'black-suv' : 'silver-sedan-car',
              q - 23.5 + i * 3,
              f + 9.8,
              4.6,
              -Math.PI / 2,
              'foot',
              0.04,
            )
        }
      } else add('country-general-store', q, f + 18, 15, -Math.PI / 2, 'foot', -0.1)
      for (const [a, x] of [
        [q - 29, f + 6.9],
        [q + 21, f - 6.9],
        [q + 5, o + 6.9],
      ]) {
        add('modern-led-street-light', a, x, 6, x === f - 6.9 ? -Math.PI / 2 : Math.PI / 2)
        const center = x === o + 6.9 ? o : f
        for (let j = 0; j < 8; j++) {
          const d = a - 12 + 3 * j
          pools.panel(
            loc(d, center - 10, 0.106),
            loc(d, center + 10, 0.106),
            loc(d + 3, center + 10, 0.106),
            loc(d + 3, center - 10, 0.106),
            0,
            j / 8,
            1,
            (j + 1) / 8,
          )
        }
      }
      add(
        h.pop > 85000 ? (side > 0 ? 'brick-apartment-building' : 'modern-apartment-building') : pick(q + 21),
        q,
        f - 20,
        h.pop > 85000 ? 20 : 14,
        Math.PI / 2,
        'foot',
        -0.1,
      )
      for (let j = 0; j < 5; j++) {
        const a = q - 24 + j * 12
        add(
          j % 2 ? 'shrub_02' : 'tree_small_02',
          a,
          f - 8.5,
          j % 2 ? 1.15 : 5 + rand(a) * 6,
          rand(a + 4) * 6,
          'y',
          -0.17,
        )
        add('shrub_02', a, o - 8, 1.1 + rand(a + 6) * 1.2, 2, 'y', -0.2)
      }
      if (h.pop > 30000 && o > 135) {
        add(
          side > 0 ? 'brick-apartment-building' : 'mid-rise-office-building',
          q,
          f + 49,
          20,
          -Math.PI / 2,
          'foot',
          -0.14,
        )
        add('tree_small_02', q - 17, f + 49, 10, 0, 'y', -0.2)
      }
      add('tree_small_02', q + 15, f - 17, 6 + rand(q) * 8, 0, 'y', -0.22)
      peds.push([q, f + 6.2])
    }
    sign(m + 64, f + 7, 'WEST  ↖', road.name.split(' ·')[0], '#106144', 4.7, 1.85)
    if (h.stop?.type === 'light') peds.push([m - 5.9, h.e + 2, h.stop])
    pools.finish(root, lightPool)
    tar.finish(root, blacktop)
    paint.finish(root, white)
    yellow.finish(root, gold)
    walk.finish(root, sidewalk)
  }
}
