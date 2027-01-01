// Distant stands have a solid, irregular ridge line. Each is fixed to a world
// cell, so a bend or a backwards look reveals its depth. Keep the bottoms below
// the sampled ground, including in the gap between the DEM and the road mesh.
import * as T from 'three'
import { rand } from './road.js'

const stride = 276
function stand() {
  const xyz = [],
    color = [],
    index = []
  for (let j = 0; j <= 16; j++) {
    const t = j / 16,
      k = j * 3
    const bend = 0.16 * Math.sin(t * 6.28) + 0.09 * rand(j + 85)
    const h = (0.71 + rand(j * 8) * 0.35) * Math.min(1, 0.25 + 5 * Math.min(t, 1 - t))
    for (const [width, y, c] of [
      [-0.54, -2.5, 0.21],
      [0, 1, 1.26],
      [0.53, -2.5, 0.21],
    ]) {
      xyz.push(t - 0.5, y < 0 ? y : y * h, width + bend)
      const v = c * (0.72 + rand(j * 31) * 0.45)
      color.push(v, v, v)
    }
    if (j) for (let i = k; i < k + 2; i++) index.push(i - 3, i - 2, i, i, i - 2, i + 1)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  g.setIndex(index)
  return g
}

export function windbreaks(scene, weather) {
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, fog: false })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.air = { value: scene.fog.color }
    sh.uniforms.visibility = weather
    sh.vertexShader =
      'varying float distanceToStand;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    vec3 center=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
    distanceToStand=length(center.xz);
    float appear=smoothstep(780.,1320.,distanceToStand)*(1.-smoothstep(3250.,3930.,distanceToStand));
    transformed.y-=(1.-appear)*1.72;
   `,
      )
    sh.fragmentShader =
      'varying float distanceToStand; uniform vec3 air; uniform float visibility;\n' +
      sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
     float haze=1.-.85*exp(-distanceToStand*visibility*.00049);
     outgoingLight=mix(outgoingLight,air,haze);
     #include <opaque_fragment>
   `,
      )
  }
  const group = new T.InstancedMesh(stand(), mat, 1024)
  group.count = 0
  group.frustumCulled = false
  scene.add(group)
  const matrix = new T.Matrix4(),
    scale = new T.Vector3(),
    shade = new T.Color()
  return {
    update(anchor, pivot) {
      if (anchor) group.position.set(anchor.x - pivot.x, anchor.y - pivot.y, anchor.z - pivot.z)
    },
    build(reg, anchor, sample) {
      group.count = 0
      if (reg.desert || reg.coast || reg.h > 3280) return
      const ix = Math.floor(anchor.x / stride),
        iz = Math.floor(anchor.z / stride)
      const farm = reg.field,
        prob = reg.prairie ? 0.26 : farm ? 0.46 : reg.evergreen ? 0.86 : 0.71
      for (let i = ix - 16; i <= ix + 16; i++)
        for (let j = iz - 16; j <= iz + 16; j++) {
          const key = i * 18973 + j * 347 + 7
          if (rand(key) > prob) continue
          const x = (i + 0.14 + 0.72 * rand(key + 2)) * stride - anchor.x,
            z = (j + 0.13 + 0.74 * rand(key + 3)) * stride - anchor.z
          const d = x * x + z * z
          if (d < 500 ** 2 || d > 4210 ** 2) continue
          const ground = sample(x, z)
          if (ground > 3320 || ground < 1) continue
          // The regional heights include canopy in places. Sink the roots a
          // few metres and carry the same curvature correction as the far terrain.
          const y = ground - anchor.y - 4 - d / 14700000
          const a = farm
            ? (rand(key + 7) < 0.5 ? 0 : Math.PI / 2) + 0.08 * rand(key + 1)
            : Math.PI * rand(key + 1)
          const h = 8 + rand(key + 5) * (reg.evergreen ? 24 : 13)
          matrix
            .makeRotationY(a)
            .scale(scale.set((farm ? 60 : 145) + rand(key + 6) * 231, h, 29 + rand(key + 9) * 75))
            .setPosition(x, y, z)
          group.setMatrixAt(group.count, matrix)
          group.setColorAt(
            group.count++,
            shade.set(reg.evergreen ? 0x253832 : 0x414e2c).multiplyScalar(0.46 + rand(key + 4) * 0.62),
          )
        }
      group.instanceMatrix.needsUpdate = true
      if (group.instanceColor) group.instanceColor.needsUpdate = true
    },
    dispose() {
      group.removeFromParent()
      group.dispose()
      group.geometry.dispose()
      mat.dispose()
    },
  }
}
