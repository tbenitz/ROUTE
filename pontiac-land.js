import * as T from 'three'
import { roadside } from './pontiac-grass.js'
import { buffers } from './pontiac-fields.js'
import { habitat } from './pontiac-habitat.js'
function terrainMaterial(kit, state) {
  const m = new T.MeshLambertMaterial({ map: kit.grass, side: T.DoubleSide })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, state, { micro: { value: kit.grassNormal } })
    shader.vertexShader =
      'attribute vec3 zone; varying vec3 vZone;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvZone=zone;')
    shader.fragmentShader =
      'uniform sampler2D micro; uniform float frost, rain; varying vec3 vZone;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 p=vMapUv;
        vec3 grass=texture2D(map,p*.391).rgb;
        vec2 spin=mat2(.8,.6,-.6,.8)*p;
        vec3 dry=texture2D(map,spin*.175).rgb;
        float n=.5+.18*sin(p.x*.53+p.y*.76)+.21*sin(p.y*.045-p.x*.25)+.11*cos(p.x*.059+p.y*.083);
        float patches=smoothstep(.5,1.,n+sin(spin.x*.13)*.17);
        vec3 soil=mix(grass,dry,.19+.50*patches);
        float intensity=clamp(soil.g*4.9,.18,1.7);
        vec3 mat=mix(vec3(.082,.138,.022),vec3(.248,.212,.060),patches*.72);
        mat=mix(mat,vec3(.118,.176,.038),.6*(1.-vZone.y));
        mat*=.73+.31*intensity;
        mat+=.19*soil*vec3(.72,1.1,.5);
        vec2 land=(p+vec2(114.,87.))/vec2(281.,363.);
        vec2 d=min(fract(land),1.-fract(land))*vec2(281.,363.);
        vec2 lot=floor(land);
        float r=mod(lot.x*137.+lot.y*277.+lot.x*lot.y*71.+19.,503.)/503.;
        float y=p.x;
        float fading=1.-smoothstep(.20,.53,fwidth(y));
        float row=sin(y*7.854+sin(spin.x*.014)*.13);
        vec3 plant=r<.47?vec3(.068,.125,.016):r<.86?vec3(.129,.185,.039):vec3(.31,.219,.086);
        plant*=.91+.17*n+.19*row*fading+.13*sin(y*.286)+.16*intensity;
        float field=vZone.x*smoothstep(.7,3.,min(d.x,d.y));
        mat=mix(mat,plant,field);
        mat*=mix(1.,.78+.15*sin(p.x*.124+p.y*.09),smoothstep(.4,1.,field));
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
    worker = new Worker(new URL('./pontiac-worker.js', import.meta.url), { type: 'module' })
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
          else g.setAttribute(a, new T.BufferAttribute(v, a === 'uv' ? 2 : a === 'height' ? 1 : 3))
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
    state = { frost: { value: 0 }, rain: { value: 0 } }
  const mat = terrainMaterial(kit, state),
    live = new Map(),
    stream = producer(env),
    grass = roadside(stream, group)
  const median = new T.MeshLambertMaterial({ map: kit.grass, side: T.DoubleSide })
  median.color.setRGB(0.48, 0.88, 0.29)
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
    update(x, z, eco, w, t) {
      state.frost.value = w.cover
      state.rain.value = w.wet
      grass.update(x, z, eco, w, t)
      if ((lx - x) ** 2 + (lz - z) ** 2 < 14 ** 2) return
      const jump = Math.hypot(lx - x, lz - z) > 60
      lx = x
      lz = z
      const X = Math.floor(x / size),
        Z = Math.floor(z / size)
      const next = new Set()
      for (let i = X - 7; i <= X + 7; i++)
        for (let j = Z - 7; j <= Z + 7; j++) {
          const d = Math.hypot((i + 0.5) * size - x, (j + 0.5) * size - z)
          if (d > 1240) continue
          const id = i * 1000 + j,
            old = live.get(id)
          next.add(id)
          const n =
            d < 245 + (old?.n === 64 ? 50 : 0)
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
