import * as T from 'three'

// Each layer is a single draw. Seed points tile continuously in world space
// around the camera. Wrapping only happens beyond the visible part of the cell.
const vertex = `
uniform float clockTime, intensity, night, storm, pixels, cabin, lights;
uniform vec3 origin, motion, wind;
attribute vec3 seed;
varying float alpha;
varying vec3 tint;
void main(){
  const vec3 span=vec3(51.,29.,51.);
  vec3 flow;
  vec3 start=position;
  #ifdef RAIN
    flow=vec3(2.4,-17.-seed.x*10.,1.1); start.x+=wind.x;
  #elif defined(SNOW)
    flow=vec3(1.4,-1.22-seed.x*2.4,.95); start.xz+=wind.yz;
    start.x+=.55*sin(clockTime*1.35+seed.z*75.);
    start.z+=.46*sin(clockTime*.77+seed.y*51.);
  #else
    flow=vec3(11.+seed.x*6.,-.4,3.);
    start.y+=sin(clockTime*1.9+seed.x*95.)*1.3;
  #endif
  vec3 local=mod(start*span+flow*clockTime-origin+span*.5,span)-span*.5;
  #ifdef RAIN
    local+=(flow+vec3(storm*8.,0.,0.)-motion)*(.007+seed.x*.008)*seed.y;
  #endif
  vec4 eye=viewMatrix*vec4(cameraPosition+local,1.);
  float dist=length(local);
  float lit=(1.-smoothstep(.05,.62,abs(eye.x)/max(1.,-eye.z)))*
    (1.-smoothstep(.065,.34,abs(eye.y+.7)/max(1.,-eye.z)))*
    (1.-smoothstep(7.,23.,dist))*lights;
  float fade=(1.-smoothstep(14.,25.,dist))*smoothstep(.5+cabin*.7,1.4+cabin*.7,dist)*
    (1.-smoothstep(9.,14.,abs(local.y)))*smoothstep(0.,.24,intensity);
  gl_Position=projectionMatrix*eye;
  #ifdef RAIN
    tint=mix(vec3(.78,.85,.92),vec3(.28,.36,.47),night)+lit*vec3(.79,.71,.54);
    alpha=(.14+.16*seed.x)*fade*(.58+.49*intensity+lit*.75);
  #elif defined(SNOW)
    tint=mix(vec3(.98),vec3(.35,.42,.54),night)+lit*vec3(.78,.75,.63);
    alpha=(.55+.42*seed.y)*fade;
    gl_PointSize=clamp(pixels*(.014+.06*seed.y)/max(1.,-eye.z),1.3,21.);
  #else
    tint=mix(vec3(.64,.39,.17),vec3(.22,.13,.07),night)+lit*vec3(.45,.33,.2);
    gl_PointSize=clamp(pixels*(.025+seed.y*seed.y*.76)/max(1.,-eye.z),1.,68.);
    alpha=fade*(.08+.15*seed.x)*(.65+.35*intensity);
  #endif
}`
const fragment = `
varying float alpha;
varying vec3 tint;
void main(){
  float a=alpha;
  #ifndef RAIN
    float r=length(gl_PointCoord-.5)*2.;
    #ifdef SNOW
      a*=1.-smoothstep(.18,1.,r);
    #else
      a*=pow(max(0.,1.-r*r),2.);
    #endif
  #endif
  if(a<.006) discard;
  gl_FragColor=vec4(tint,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const mistVertex = `
attribute float age;
uniform float night, intensity, pixels;
varying float alpha;
varying vec3 tint;
void main(){
  vec4 view=viewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*view;
  gl_PointSize=clamp((.36+age*1.6)*pixels/max(-view.z,1.),1.,85.);
  tint=mix(vec3(.72,.77,.81),vec3(.22,.26,.3),night);
  alpha=intensity*.18*(1.-age)*smoothstep(1.,3.,-view.z);
}`
const uniform = (value) => ({ value })
function layer(scene, kind, count, common) {
  const pair = kind === 'RAIN' ? 2 : 1,
    n = count * pair
  const g = new T.BufferGeometry(),
    p = new Float32Array(n * 3),
    seed = new Float32Array(n * 3)
  for (let i = 0; i < n; i += pair) {
    const a = Math.random(),
      b = Math.random(),
      c = Math.random()
    const x = Math.random(),
      y = Math.random(),
      z = Math.random()
    for (let j = 0; j < pair; j++) {
      const k = (i + j) * 3
      p[k] = a
      p[k + 1] = b
      p[k + 2] = c
      seed[k] = x
      seed[k + 1] = pair === 2 ? j : y
      seed[k + 2] = z
    }
  }
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  if (kind === 'MIST') {
    g.attributes.position.setUsage(T.DynamicDrawUsage)
    g.setAttribute('age', new T.BufferAttribute(new Float32Array(n), 1).setUsage(T.DynamicDrawUsage))
  } else g.setAttribute('seed', new T.BufferAttribute(seed, 3))
  const mat = new T.ShaderMaterial({
    uniforms: { ...common, intensity: uniform(0) },
    defines: { [kind]: 1 },
    vertexShader: kind === 'MIST' ? mistVertex : vertex,
    fragmentShader: fragment,
    depthWrite: false,
    transparent: true,
  })
  const object = pair === 2 ? new T.LineSegments(g, mat) : new T.Points(g, mat)
  object.name = 'Weather · ' + kind
  object.frustumCulled = false
  object.visible = false
  object.renderOrder = 8
  scene.add(object)
  return {
    object,
    seed,
    p,
    g,
    show(intensity, limit = count) {
      object.visible = intensity > 0.005 && limit > 0
      if (!object.visible) return
      mat.uniforms.intensity.value = intensity
      g.setDrawRange(0, pair * Math.min(count, Math.ceil(limit * (kind === 'MIST' ? 1 : intensity))))
    },
  }
}

// Reuse the same lens sprite for small water beads. Highlights stay near the
// upper edge and a narrow caustic collects at the bottom of each bead.
function bead() {
  const c = document.createElement('canvas')
  c.width = c.height = 48
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 3, 0, 45)
  for (const [stop, color] of [
    [0, '#feffffeb'],
    [0.16, '#d5e7f36e'],
    [0.4, '#67757e29'],
    [0.57, '#0d1f3645'],
    [0.8, '#0d172a6a'],
    [0.94, '#e2f3ffd9'],
    [1, '#8497a799'],
  ])
    g.addColorStop(stop, color)
  ctx.beginPath()
  ctx.ellipse(24, 24, 20, 21, 0, 0, Math.PI * 2)
  ctx.fillStyle = g
  ctx.shadowBlur = 4
  ctx.shadowColor = '#112133bc'
  ctx.shadowOffsetY = 1
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#0b1d2a5a'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(16, 11, 6, 2.7, -0.51, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffffec'
  ctx.fill()
  return c
}

export class Precipitation {
  constructor(scene, canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    canvas.style.pointerEvents = 'none'
    this.u = {
      clockTime: uniform(0),
      origin: uniform(new T.Vector3()),
      motion: uniform(new T.Vector3()),
      wind: uniform(new T.Vector3()),
      night: uniform(0),
      storm: uniform(0),
      pixels: uniform(720),
      cabin: uniform(0),
      lights: uniform(0),
    }
    this.rain = layer(scene, 'RAIN', 14500, this.u)
    this.snow = layer(scene, 'SNOW', 13000, this.u)
    this.dust = layer(scene, 'DUST', 3300, this.u)
    this.mist = layer(scene, 'MIST', 480, this.u)
    this.scene = scene
    this.time = 0
    this.last = null
    this.cam = new T.Vector3()
    this.delta = new T.Vector3()
    this.forward = new T.Vector3()
    this.vehicleVelocity = new T.Vector3()
    this.lastSpray = []
    this.bead = bead()
    this.drops = []
    this.phase = 0
    this.angle = 0.075
    this.spawn = 0
  }
  update(dt, camera, opts = {}) {
    const {
      rain = 0,
      snow = 0,
      dust = 0,
      night = 0,
      speed = 0,
      interior = false,
      wipers = 0,
      spray = [],
      storm = 0,
      lights = night,
    } = opts
    const u = this.u
    dt = Math.min(0.1, Math.max(0, dt))
    this.time += dt
    u.clockTime.value = this.time
    u.night.value = night
    u.storm.value = storm
    u.lights.value = Math.min(1, lights)
    u.cabin.value = interior ? 1 : 0
    u.pixels.value = Math.min(1350, window.innerHeight * camera.projectionMatrix.elements[5] * 0.55)
    camera.getWorldPosition(this.cam)
    if (!this.last) this.last = this.cam.clone()
    // Engine keeps the car at the origin. Restore vehicle translation to
    // camera and spray velocities before computing apparent particle motion.
    const d = this.delta.subVectors(this.cam, this.last)
    const v = this.vehicleVelocity.set(0, 0, 0)
    if (opts.vehicle) v.set(0, 0, -1).applyQuaternion(opts.vehicle.quaternion).multiplyScalar(speed)
    if (d.length() > Math.max(0.45, dt * 53)) d.set(0, 0, 0)
    d.addScaledVector(v, dt)
    const orig = u.origin.value.add(d),
      wind = u.wind.value
    orig.x %= 51
    orig.y %= 29
    orig.z %= 51
    wind.x = (wind.x + (storm * dt * 8) / 51) % 1
    wind.y = (wind.y + (snow * dt * 5) / 51) % 1
    wind.z = (wind.z + (snow * dt * 2) / 51) % 1
    if (dt) u.motion.value.lerp(d.multiplyScalar(1 / dt), 1 - Math.exp(-dt * 8))
    this.last.copy(this.cam)
    const outside = opts.tunnel ? 0 : 1
    this.rain.show(rain * outside)
    this.snow.show(snow * outside)
    this.dust.show(dust * outside)
    this._spray(dt, spray, (rain + snow * 0.65) * outside, speed)
    const vehicle = opts.vehicle
    if (this.pane?.parent && this.pane.parent !== vehicle) this.pane.removeFromParent()
    if (
      interior &&
      vehicle?.userData?.eyes &&
      (wipers || rain + snow > 0.005 || this.phase || (opts.tunnel && this.drops.length))
    ) {
      this._pane(vehicle, opts.model || 0)
    } else if (this.pane) this.pane.visible = false
    this.canvas.style.visibility = this.pane?.visible ? 'hidden' : ''
    this._glass(dt, interior, rain * outside, snow * outside, night, speed, wipers, opts.tunnel)
    if (this.pane?.visible) this.pane.material.map.needsUpdate = true
  }
  // Place the transparent canvas on the windscreen itself when a calibrated
  // car is supplied. Seats, mirror, pillars and trim then occlude it naturally,
  // including from the back seat and when the player turns their head.
  _pane(vehicle, model) {
    if (!this.pane) {
      const tex = new T.CanvasTexture(this.canvas)
      tex.colorSpace = T.SRGBColorSpace
      tex.generateMipmaps = false
      tex.minFilter = T.LinearFilter
      const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
      this.pane = new T.Mesh(new T.PlaneGeometry(), mat)
      this.pane.renderOrder = 16
      this.pane.name = 'Windshield'
    }
    if (this.pane.parent !== vehicle) {
      const eye = vehicle.userData.eyes[0],
        width = Math.abs(eye.x) * 2.045
      const bus = model === 5,
        work = [3, 4, 5, 7].includes(model)
      const top = bus ? 0.61 : work ? 0.347 : 0.247
      const z = -(bus ? 0.89 : work ? 0.755 : 0.697)
      const attr = this.pane.geometry.attributes.position
      for (let i = 0; i < 4; i++) {
        const high = i < 2
        attr.setXYZ(i, (i % 2 ? 1 : -1) * width * (high ? 0.92 : 1), high ? top : -0.229, high ? z : -1.005)
      }
      attr.needsUpdate = true
      this.pane.geometry.computeBoundingSphere()
      vehicle.add(this.pane)
      this.drops.length = 0
      this._glassHeight = bus ? 450 : work ? 410 : 365
    }
    this.pane.position.set(0, vehicle.userData.eyes[0].y, vehicle.userData.eyes[0].z)
    if (vehicle.userData.cabinFrame) this.pane.quaternion.copy(vehicle.userData.cabinFrame.quaternion)
    this.pane.visible = true
  }
  _spray(dt, sources, wet, speed) {
    const m = this.mist,
      n = Math.min(12, sources.length),
      age = m.g.attributes.age.array
    m.show(Math.min(1, wet), n * 40)
    if (!m.object.visible) {
      this.lastSpray.length = 0
      return
    }
    for (let j = 0; j < n; j++) {
      const point = sources[j]
      let prev = this.lastSpray[j]
      if (!prev) prev = this.lastSpray[j] = point.clone()
      let dx = point.x - prev.x + this.vehicleVelocity.x * dt,
        dz = point.z - prev.z + this.vehicleVelocity.z * dt
      let v = Math.hypot(dx, dz) / Math.max(0.001, dt)
      if (v > 65 || v < 0.01) {
        dx = this.vehicleVelocity.x
        dz = this.vehicleVelocity.z || -1
        v = Math.abs(speed)
      }
      const inv = 1 / (Math.hypot(dx, dz) || 1)
      dx *= inv
      dz *= inv
      prev.copy(point)
      for (let i = j * 40; i < j * 40 + 40; i++) {
        const k = i * 3,
          t = (this.time * 1.8 + m.seed[k]) % 1,
          side = (i % 2 ? 1 : -1) * (0.74 + t * m.seed[k + 1] * 1.36)
        const distance = t * Math.min(7, v * 0.29)
        m.p[k] = point.x - dx * distance + dz * side
        m.p[k + 1] = point.y + t * m.seed[k + 2] * 1.15
        m.p[k + 2] = point.z - dz * distance - dx * side
        age[i] = 1 - (1 - t) * Math.min(1, v / 15)
      }
    }
    m.g.attributes.position.needsUpdate = m.g.attributes.age.needsUpdate = true
  }
  _glass(dt, interior, rain, snow, night, speed, wipers, tunnel) {
    const canvas = this.canvas,
      ctx = this.ctx
    const rate = rain + 0.38 * snow
    if (!interior || (rate < 0.005 && !wipers && !this.phase && (!tunnel || !this.drops.length))) {
      if (this.showing) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        this.showing = false
      }
      this.drops.length = 0
      this.phase = 0
      this.angle = 0.075
      return
    }
    const scale = Math.min(1.45, window.devicePixelRatio || 1, 1650 / window.innerWidth)
    const fitted = this.pane?.visible
    const w = fitted ? 930 : Math.round(window.innerWidth * scale),
      h = fitted ? this._glassHeight : Math.round(window.innerHeight * scale)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      this.drops.length = 0
    }
    this.showing = true
    ctx.clearRect(0, 0, w, h)
    const size = fitted ? 0.93 : Math.max(0.55, h / 800),
      bottom = fitted ? h : h * 0.613
    const radius = fitted ? Math.min(h * 0.978, w * 0.436) : Math.min(h * 0.426, w * 0.33)
    const pivots = fitted ? [w * 0.108, w * 0.535] : [w * 0.366, w * 0.649]
    const prev = this.angle,
      moving = !!wipers || this.phase !== 0
    if (moving) {
      this.phase += dt * (wipers === 2 ? 1.32 : 0.72)
      if (this.phase >= 1) this.phase = wipers ? this.phase % 1 : 0
      this.angle = 0.075 + 1.75 * (0.5 - 0.5 * Math.cos(this.phase * 2 * Math.PI))
    }
    const lo = Math.min(prev, this.angle) - 0.018,
      hi = Math.max(prev, this.angle) + 0.018
    const rush = Math.min(1.2, Math.abs(speed) / 32)
    this.spawn += dt * rate * (105 + 145 * rush)
    while (this.spawn >= 1) {
      this.spawn--
      if (this.drops.length >= 860) continue
      const r = (0.9 + Math.random() ** 2.35 * 4.6) * size
      this.drops.push({
        x: Math.random() * w,
        y: Math.random() * bottom,
        r,
        age: 0,
        life: 1.9 + Math.random() * 7.2,
        vy: 0,
        drift: Math.random() * 2 - 1,
        freeze: snow > rain && Math.random() < 0.48,
      })
    }
    ctx.save()
    ctx.beginPath()
    if (fitted) ctx.rect(0, 0, w, bottom)
    else {
      ctx.moveTo(w * 0.25, h * 0.169)
      ctx.lineTo(w, h * 0.169)
      ctx.lineTo(w, bottom)
      ctx.lineTo(w * 0.34, bottom)
    }
    ctx.clip()
    ctx.lineCap = 'round'
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const b = this.drops[i]
      b.age += dt
      const movingDrop = !b.freeze && b.r > 3.1 * size && b.age > 0.72
      if (movingDrop) {
        b.vy += dt * (64 * size + b.r * 18 - 215 * rush * rush - b.vy * 2)
        b.y += b.vy * dt
        b.x += dt * (b.drift * 9 + Math.sin(b.y * 0.055) * 5 + rush * (b.x / w - 0.5) * 44) * size
      }
      let clear = b.age > b.life || b.y > bottom || b.y < 0 || b.x < 0 || b.x > w
      if (moving && !clear)
        for (const pivot of pivots) {
          const x = b.x - pivot,
            y = bottom - b.y,
            a = Math.atan2(y, x),
            d = x * x + y * y
          if (a >= lo && a <= hi && d <= radius * radius && d > radius * radius * 0.025) {
            clear = true
            break
          }
        }
      if (clear) {
        this.drops[i] = this.drops[this.drops.length - 1]
        this.drops.pop()
        continue
      }
      ctx.globalAlpha = Math.min(1, b.age * 8, b.life - b.age) * (0.89 - night * 0.25)
      if (movingDrop) {
        ctx.strokeStyle = 'rgba(192,217,230,.19)'
        ctx.lineWidth = b.r * 0.63
        ctx.beginPath()
        ctx.moveTo(b.x, b.y)
        ctx.quadraticCurveTo(b.x + b.drift * 3, b.y - b.vy * 0.18, b.x - b.drift * 3, b.y - b.vy * 0.38)
        ctx.stroke()
      }
      const rx = b.r,
        ry = b.r * (1 + Math.abs(b.vy) * 0.007)
      if (b.freeze) {
        ctx.fillStyle = 'rgba(227,239,245,.62)'
        ctx.beginPath()
        ctx.arc(b.x, b.y, rx * 0.68, 0, Math.PI * 2)
        ctx.fill()
      } else ctx.drawImage(this.bead, b.x - rx, b.y - ry, rx * 2, ry * 2)
    }
    ctx.globalAlpha = 1
    if (moving)
      for (const pivot of pivots) {
        ctx.save()
        ctx.translate(pivot, bottom)
        ctx.rotate(-this.angle)
        const line = (color, width, x1, y1, x2, y2) => {
          ctx.beginPath()
          ctx.strokeStyle = color
          ctx.lineWidth = width * size
          ctx.moveTo(radius * x1, y1 * size)
          ctx.lineTo(radius * x2, y2 * size)
          ctx.stroke()
        }
        line('rgba(202,228,237,.34)', 2, 0.158, -5, 1, -5)
        line('#15191b', 7, 0.158, 0, 1, 0)
        line('#41484b', 1.3, 0.165, -2, 0.991, -2)
        line('#121619', 10, 0, 0, 0.43, 12)
        line('#272b2f', 6, 0.43, 12, 0.59, 0)
        line('#161a1e', 11, 0.52, 0, 0.6, 0)
        line('#464e51', 1.6, 0.53, -3, 0.59, -3)
        ctx.restore()
      }
    ctx.restore()
  }
  dispose() {
    if (this.pane) {
      this.pane.removeFromParent()
      this.pane.geometry.dispose()
      this.pane.material.map.dispose()
      this.pane.material.dispose()
    }
    for (const { object } of [this.rain, this.snow, this.dust, this.mist]) {
      object.removeFromParent()
      object.geometry.dispose()
      object.material.dispose()
    }
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
  }
}
