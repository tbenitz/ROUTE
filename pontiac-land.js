import * as T from 'three'
import { roadside } from './pontiac-grass.js'
import { buffers } from './pontiac-fields.js'
import { habitat } from './pontiac-habitat.js'
function terrainMaterial(kit, state) {
  const m = new T.MeshLambertMaterial({ map: kit.grass, side: T.DoubleSide })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, state, { micro: { value: kit.grassNormal } })
    shader.vertexShader =
      'attribute vec3 zone; attribute float canopy; varying vec3 vZone;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvZone=zone; transformed.y+=canopy*smoothstep(42.,97.,length((modelMatrix*vec4(position,1.)).xz));',
      )
    shader.fragmentShader =
      `uniform sampler2D micro; uniform float frost, rain, prairie; varying vec3 vZone;
        float grain(vec2 p){
          vec3 k=fract(p.xyx*vec3(.1031,.0967,.0911));
          k+=dot(k,k.zyx+31.32);
          return fract((k.x+k.y)*k.z);
        }
        float cloud(vec2 x){
          vec2 a=floor(x),t=fract(x);t=t*t*(3.-2.*t);
          return mix(mix(grain(a),grain(a+vec2(1.,0.)),t.x),mix(grain(a+vec2(0.,1.)),grain(a+1.),t.x),t.y);
        }
      ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 p=vMapUv;
        vec3 grass=texture2D(map,p*.391).rgb;
        vec2 spin=mat2(.8,.6,-.6,.8)*p;
        vec3 dry=texture2D(map,spin*.175).rgb;
        float microNoise=cloud(spin*1.27);
        float n=cloud(p*.027)*.44+cloud(spin*.217)*.36+.20*microNoise;
        float patches=smoothstep(.31,.86,n+.16*prairie);
        vec3 soil=mix(grass,dry,.14+.42*patches);
        float intensity=clamp(soil.g*5.,.16,1.7);
        vec3 mat=mix(vec3(.045,.097,.014),vec3(.216,.183,.059),patches);
        mat=mix(mat,vec3(.087,.155,.038),.48*(1.-vZone.y));
        mat*=.47+.54*intensity+.32*microNoise;
        mat+=.17*soil*vec3(.77,1.,.51);
        vec2 land=(p+vec2(114.,87.))/vec2(281.,363.);
        vec2 d=min(fract(land),1.-fract(land))*vec2(281.,363.);
        vec2 lot=floor(land);
        float r=mod(lot.x*137.+lot.y*277.+lot.x*lot.y*71.+19.,503.)/503.;
        float y=p.x;
        float fading=1.-smoothstep(.19,.56,fwidth(y));
        float row=cos(y*7.854);
        float track=abs(mod(y,28.8)-6.8);
        float wheels=(1.-smoothstep(.2,.42,abs(track-.8)))*fading;
        float edge=min(d.x,d.y)+.9*(microNoise-.5);
        float headland=1.-smoothstep(2.,4.,edge);
        bool straw=r>=.86||(prairie>.5 && r<.47);
        vec3 plant=straw?vec3(.315,.218,.076):r<.47?vec3(.057,.112,.015):vec3(.111,.166,.027);
        float streak=cloud(vec2(y*.37,p.y*.021));
        plant*=.49+.40*n+.22*streak+.15*intensity+.19*r-.17*row*fading;
        plant=mix(plant,vec3(.126,.079,.033)*(.43+intensity*.52+n*.49),max(wheels*.78,headland*.83));
        mat=mix(mat,plant,vZone.x*smoothstep(.55,1.94,edge));
        mat*=vZone.z*(1.-.25*rain);
        diffuseColor.rgb=mix(mat,vec3(.69,.73,.74),clamp(frost*(1.06+n*.18),0.,1.));
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
         vec2 detail=(texture2D(micro,vMapUv*.391).rg-.5)*.78;
         normal=normalize(normal+mat3(viewMatrix)*vec3(detail.x,0.,-detail.y));
      `,
        )
  }
  return m
}
// Terrain blocks use a finer mesh by the road. A narrow vertical return hides
// height differences where neighbouring blocks use different resolutions.
const size = 192
// A cold start or a camera jump needs coverage immediately. During ordinary
// driving, leave the previous mesh in place until its replacement is ready.
function producer(env) {
  let worker,
    seq = 0,
    closed = false
  const pending = new Map()
  function fallback() {
    worker?.terminate()
    worker = null
    if (!closed) for (const { job, replace } of pending.values()) replace(buffers(env, job))
    pending.clear()
  }
  try {
    worker = new Worker(new URL('./pontiac-worker.js?v=3', import.meta.url), { type: 'module' })
    worker.onerror = fallback
    worker.onmessage = ({ data: { id, result } }) => {
      const callback = pending.get(id)
      pending.delete(id)
      callback?.replace(result)
    }
    worker.postMessage({ data: env.data })
  } catch {
    fallback()
  }
  return {
    render(i, j, n, plants, instant, material, cb) {
      const job = { i, j, n, plants, id: seq++ }
      function replace(attributes) {
        if (!attributes) return cb(null)
        const g = new T.BufferGeometry()
        for (const [a, v] of Object.entries(attributes)) {
          if (a === 'index') g.setIndex(new T.BufferAttribute(v, 1))
          else
            g.setAttribute(
              a,
              new T.BufferAttribute(v, a === 'uv' ? 2 : a === 'height' || a === 'canopy' ? 1 : 3),
            )
        }
        if (!plants) g.computeVertexNormals()
        const mesh = new T.Mesh(g, material)
        mesh.receiveShadow = !plants
        cb(mesh)
      }
      if (!worker || instant) replace(buffers(env, job))
      else {
        pending.set(job.id, { job, replace })
        worker.postMessage({ job })
      }
    },
    dispose() {
      closed = true
      fallback()
    },
  }
}
export function createPasture(city, group, kit) {
  const env = habitat(city),
    state = { prairie: { value: env.data.arid ? 1 : 0 }, frost: { value: 0 }, rain: { value: 0 } }
  const mat = terrainMaterial(kit, state),
    live = new Map(),
    stream = producer(env),
    grass = roadside(stream, group)
  const median = new T.MeshLambertMaterial({ map: kit.grass, side: T.DoubleSide })
  median.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec3 turf=texture2D(map,vMapUv*2.78).rgb;
      vec3 mixedSod=texture2D(map,vMapUv*.81).rgb;
      diffuseColor.rgb*=turf*.42+mixedSod*.24+vec3(.045,.071,.012);
    `,
    )
  }
  median.color.setRGB(0.83, 0.95, 0.57)
  let lx = Infinity,
    lz = Infinity
  function remove(v) {
    v.mesh?.removeFromParent()
    v.mesh?.geometry.dispose()
  }
  return {
    ground: env.ground,
    sample: env.sample,
    median,
    update(x, z, eco, w, t, approach = false) {
      state.frost.value = w.cover
      state.rain.value = w.wet
      if (!approach) grass.update(x, z, eco, w, t)
      if ((lx - x) ** 2 + (lz - z) ** 2 < 14 ** 2) return
      const jump = !approach && Math.hypot(lx - x, lz - z) > 60
      lx = x
      lz = z
      const X = Math.floor(x / size),
        Z = Math.floor(z / size)
      const next = new Set()
      for (let i = X - 7; i <= X + 7; i++)
        for (let j = Z - 7; j <= Z + 7; j++) {
          const d = Math.hypot((i + 0.5) * size - x, (j + 0.5) * size - z)
          if (d > (eco ? 1030 : 1240)) continue
          const id = i * 1000 + j,
            old = live.get(id)
          next.add(id)
          const n =
            d < (eco ? 184 : 235) + (old?.n === 64 ? 50 : 0)
              ? 64
              : d < 430 + (old?.n === 32 ? 50 : 0)
                ? 32
                : d < 750
                  ? 16
                  : 8
          if (old?.n === n) continue
          const slot = { n, mesh: old?.mesh }
          live.set(id, slot)
          stream.render(i, j, n, false, jump, mat, (mesh) => {
            if (live.get(id) !== slot) {
              mesh.geometry.dispose()
              return
            }
            remove(slot)
            group.add(mesh)
            slot.mesh = mesh
          })
        }
      for (const [id, v] of live)
        if (!next.has(id)) {
          remove(v)
          live.delete(id)
        }
    },
    clear() {
      for (const v of live.values()) remove(v)
      live.clear()
      grass.clear()
      lx = lz = Infinity
    },
    dispose() {
      for (const v of live.values()) remove(v)
      stream.dispose()
      live.clear()
      mat.dispose()
      median.dispose()
      grass.dispose()
    },
  }
}
