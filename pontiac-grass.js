// Botanical cutouts are built once per test. A field is a planting grid, while
// the ditch is full of irregular bunches, fine blades and occasional seed heads.
import * as T from 'three'
import { rand } from './road.js'
export function seedAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')
  let seed = 176
  const random = () => rand(++seed)
  function line(x, y, X, Y, width, col) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(X, Y)
    c.lineWidth = width
    c.strokeStyle = col
    c.stroke()
  }
  function blade(x, y, bend, height, w, tint, fold) {
    const tip = x + bend,
      top = y - height,
      drop = Math.abs(bend) * fold
    c.beginPath()
    c.moveTo(x - w, y)
    c.quadraticCurveTo(x + bend * 0.12 - w, top - drop, tip, top + drop)
    c.quadraticCurveTo(x + bend * 0.17 + w, top - drop + w, x + w, y)
    c.fillStyle = tint
    c.fill()
  }
  for (let k = 0; k < 4; k++) {
    c.save()
    c.translate((k % 2) * 512, Math.floor(k / 2) * 512)
    c.beginPath()
    c.rect(4, 5, 504, 503)
    c.clip()
    if (k < 2) {
      for (let i = 0; i < 384; i++) {
        const x = 16 + 480 * random(),
          h =
            (75 + 315 * random()) *
            (1 - 0.23 * Math.cos(x * 0.043)) *
            (k === 1 ? 0.76 : 1) *
            Math.min(1, x * 0.01, (512 - x) * 0.01)
        const beige = random() < (k === 0 ? 0.086 : 0.28)
        const col = beige
          ? 'hsl(43 44% ' + (43 + random() * 29) + '%)'
          : 'hsl(' + (67 + random() * 18) + ' 42% ' + (18 + random() * 32) + '%)'
        blade(x, 514, random() * 106 - 40, h, 0.7 + random() * 2.05, col, 0.32)
      }
      for (let i = 0; i < (k === 0 ? 14 : 47); i++) {
        const x = 23 + 420 * random(),
          X = x + random() * 77 - 29,
          Y = 25 + random() * 230
        const tone = random() > 0.3 ? '#c8b479' : '#b7ad62'
        line(x, 512, X, Y, 1.8, tone)
        for (let j = 0; j < 8; j++) line(X, Y + j * 4, X + random() * 16 - 6, Y + j * 4 - 9, 2.4, tone)
      }
    } else if (k === 2) {
      for (let j = 0; j < 5; j++) {
        const x = 82 + 82 * j,
          y = 29 + random() * 75
        line(x, 512, x + 8, y, 7, '#6c831b')
        for (let l = 0; l < 17; l++) {
          const s = l % 2 === 0 ? 1 : -1
          blade(
            x + 3,
            465 - l * 18,
            (75 + 41 * random()) * s,
            98 + 32 * random(),
            8 + random() * 9,
            'hsl(' + (76 + random() * 22) + ' 57% ' + (21 + random() * 20) + '%)',
            0.51,
          )
        }
        for (let l = 0; l < 7; l++)
          line(x + 8, y + 51, x + random() * 52 - 19, y + random() * 29 - 8, 2.6, '#bdb352')
      }
    } else {
      for (let j = 0; j < 32; j++) {
        const x = 8 + random() * 486,
          y = 65 + random() * 170
        line(x, 512, x + 8, y, 7, '#6e8924')
        for (let l = 0; l < 18; l++) {
          const a = random() * 6.28
          c.beginPath()
          c.ellipse(
            x + 8 + random() * 76 - 38,
            y + random() * 308,
            12 + random() * 18,
            9 + random() * 14,
            a,
            0,
            6.29,
          )
          c.fillStyle = 'hsl(' + (70 + random() * 22) + ' 48% ' + (17 + random() * 26) + '%)'
          c.fill()
        }
      }
    }
    c.restore()
  }
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  return t
}
const size = 24
export function roadside(stream, group) {
  const mat = new T.MeshLambertMaterial({
    map: seedAtlas(),
    alphaTest: 0.43,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const wind = { value: 0 },
    radius = { value: 1 }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { wind, radius })
    sh.vertexShader =
      'attribute float height; uniform float wind,radius;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float tip=smoothstep(.0,.26,height);
      float distanceToCar=length((modelMatrix*vec4(position,1.)).xz);
      float crop=1.-step(.5,uv.y);
      float waving=.022*sin(wind*1.95+position.z*.83)+.024*sin(wind*1.17+position.x*.69);
      transformed.z+=tip*.027*sin(wind*1.35+dot(position.xz,vec2(.68,.3)));
      transformed.x+=tip*waving*(1.+crop);
      transformed.y-=height*smoothstep(.55,1.,distanceToCar*radius/(mix(64.,118.,crop)));
    `,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      // Sample the cutout one mip more sharply while driving. A short blade
      // uses a solid vertex tint and a negative U coordinate.
      vec4 tuft=texture2D(map,vMapUv,-.28);
      // Suppress dark mip fringes along the cut grass. Give each clump
      // a soft taper where the individual tops thin out.
      vec2 tile=fract(vMapUv*2.);
      float taper=smoothstep(0.,.22,min(tile.x,1.-tile.x));
      tuft.a*=mix(.4+.6*taper,1.,1.-step(.5,vMapUv.y));
      tuft.rgb=mix(tuft.rgb,tuft.rgb/max(.54,tuft.a),.51);
      diffuseColor*=mix(vec4(1.),tuft,step(0.,vMapUv.x));
    `,
      )
      .replace(
        '#include <normal_fragment_begin>',
        T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
      )
  }
  const live = new Map()
  function clear(mesh) {
    if (mesh) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
  }
  let X = Infinity,
    Z = Infinity
  return {
    update(x, z, eco, w, time) {
      wind.value = time
      radius.value = eco ? 1.26 : 1
      mat.color.setRGB(0.91, 0.93, 0.87).multiplyScalar(1 - 0.27 * w.wet + w.cover * 0.65)
      if ((X - x) ** 2 + (Z - z) ** 2 < 6 * 6) return
      const jump = Math.hypot(x - X, z - Z) > 48
      X = x
      Z = z
      const next = new Set(),
        r = eco ? 5 : 6
      for (let i = Math.floor(x / size) - r; i <= Math.floor(x / size) + r; i++)
        for (let j = Math.floor(z / size) - r; j <= Math.floor(z / size) + r; j++) {
          const d = Math.hypot(x - (i + 0.5) * size, z - (j + 0.5) * size) * radius.value
          if (d > 139) continue
          const id = i * 1000 + j
          const old = live.get(id)
          const level = d < (old?.level === 2 ? 49 : 43) ? 2 : d < (old?.level === 1 ? 84 : 79) ? 1 : 0
          next.add(id)
          if (old?.level === level) continue
          const slot = { level, mesh: old?.mesh }
          live.set(id, slot)
          stream.render(i, j, level, true, jump, mat, (mesh) => {
            if (live.get(id) !== slot) {
              mesh?.geometry.dispose()
              return
            }
            clear(slot.mesh)
            if (mesh) group.add(mesh)
            slot.mesh = mesh
          })
        }
      for (const [id, v] of live)
        if (!next.has(id)) {
          clear(v.mesh)
          live.delete(id)
        }
    },
    clear() {
      for (const v of live.values()) clear(v.mesh)
      live.clear()
      X = Z = Infinity
    },
    dispose() {
      for (const v of live.values()) clear(v.mesh)
      live.clear()
      mat.map.dispose()
      mat.dispose()
    },
  }
}
