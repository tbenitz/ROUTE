import * as T from 'three'
import { makeCar, loadCar } from './cars.js'
import { VEHICLES } from './sim.js'
import { World } from './world.js'
import { Sky, hdr } from './sky.js'
import { Precipitation } from './precipitation.js'
import { clamp, mix } from './road.js'
export const views = [
  'Chase',
  'Driver',
  'Passenger',
  'Back seat',
  'Distant chase',
  'Hood',
  'Bumper',
  'Roof',
  'Side mount',
  'Wheel level',
  'Rear facing',
  'Cinematic',
  'Free orbit',
  'Drone',
]
const V = T.Vector3,
  up = new V(0, 1, 0)
export class Engine {
  constructor(canvas, windshield) {
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    }))
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = 1.04
    r.shadowMap.type = T.PCFSoftShadowMap
    this.cam = new T.PerspectiveCamera(42, 1, 0.054, 66000)
    this.showroom = new T.Scene()
    this.scene = new T.Scene()
    const light = new T.DirectionalLight(0xffd398, 2.3)
    light.position.set(-4, 6, -3)
    this.showroom.add(light, new T.HemisphereLight(0xd6eaff, 0xbb9166, 1.29))
    const rim = new T.DirectionalLight(0xfff8eb, 0.68)
    rim.position.set(9, 3, 2)
    this.showroom.add(rim)
    hdr(0).then((t) => {
      this.showroom.environment = t
      this.showroom.environmentIntensity = 0.18
      this.showroom.environmentRotation.y = 2
      this.previewFrame()
    })
    this.scale = 1
    this.frames = 0
    this.total = 0
    this.chosen = -1
    this.lookX = this.lookY = 0
    this.orbitZoom = 1
    this.rain = new Precipitation(this.scene, windshield)
    this.actors = new Map()
    this.mirror = new T.WebGLRenderTarget(384, 112)
    this.backCamera = new T.PerspectiveCamera(36, 384 / 112, 0.25, 66000)
    this.resize()
    addEventListener('resize', () => {
      this.resize()
      this.previewFrame()
    })
  }
  resize() {
    const width = innerWidth,
      height = innerHeight,
      ratio = width / height
    const q = !this.driving
      ? 1.4
      : this.sim.settings.quality === 'Eco'
        ? 0.69
        : this.sim.settings.quality === 'High'
          ? 1.25
          : this.scale
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q, Math.sqrt(2300000 / (width * height))))
    this.renderer.setSize(width, height, false)
    this.cam.aspect = ratio
    this.cam.updateProjectionMatrix()
  }
  adapt(dt) {
    if (this.sim.settings.quality !== 'Balanced' || dt <= 0) return
    this.total += dt
    if (++this.frames < 48) return
    const avg = this.total / this.frames,
      prev = this.scale
    this.scale = clamp(prev + (avg > 0.042 ? -0.12 : avg < 0.023 ? 0.06 : 0), 0.64, 1)
    if (Math.abs(prev - this.scale) > 0.02) this.resize()
    this.frames = 0
    this.total = 0
  }
  async preview(n) {
    this.chosen = n
    await loadCar(n)
    if (this.chosen !== n) return
    this.display?.userData.dispose()
    this.display = makeCar(n)
    this.showroom.add(this.display)
    this.display.rotation.y = -0.84
    this.display.userData.update({}, 0)
    this.previewFrame()
  }
  previewFrame() {
    if (this.driving || !this.display) return
    const cam = this.cam,
      car = VEHICLES[this.chosen],
      slim = innerWidth < 760
    const span = Math.max(car.length * 1.08, car.height * 2.45),
      range = span * (slim ? 2.25 : 1.95)
    cam.fov = (2 * Math.atan(span / ((slim ? 1.35 : 1.02) * range * cam.aspect)) * 180) / Math.PI
    cam.position.set(0, car.height * 0.47 + 0.123 * range, -range)
    cam.lookAt(0, car.height * 0.47, 0)
    cam.setViewOffset(
      innerWidth,
      innerHeight,
      (slim ? -0.022 : -0.184) * innerWidth,
      (slim ? -0.05 : -0.012) * innerHeight,
      innerWidth,
      innerHeight,
    )
    this.renderer.toneMappingExposure = 0.78
    this.renderer.render(this.showroom, cam)
    this.renderer.toneMappingExposure = 1.04
    cam.clearViewOffset()
  }
  start(sim) {
    this.clear()
    this.driving = true
    this.sim = sim
    this.frames = 0
    this.total = 0
    this.sky ??= new Sky(this.scene)
    this.world = new World(this.scene, sim)
    this.sky.w = { cover: 0, wet: 0, night: 0 }
    this.player = makeCar(sim.car.model, true)
    this.player.userData.setMirror(this.mirror.texture)
    this.scene.add(this.player)
    this.lookX = this.lookY = 0
    this.follow = null
    this.lastMirror = -5
    this.resize()
    this.renderer.shadowMap.enabled = sim.settings.quality !== 'Eco'
  }
  clear() {
    this.world?.dispose()
    this.world = null
    this.player?.userData.dispose()
    for (let a of this.actors.values()) a.obj?.userData.dispose()
    this.actors.clear()
    this.driving = false
    this.player = null
  }
  menu() {
    this.clear()
    this.sim = null
    this.renderer.shadowMap.enabled = false
    this.resize()
    this.previewFrame()
  }
  async swap(index) {
    await loadCar(index)
    if (!this.sim.setVehicle(index)) return false
    this.player.userData.dispose()
    this.player = makeCar(index, true)
    this.player.userData.setMirror(this.mirror.texture)
    this.scene.add(this.player)
    return true
  }
  look(dx, dy) {
    this.lookX = clamp(this.lookX - dx * 0.005, -3.14, 3.14)
    this.lookY = clamp(this.lookY - dy * 0.004, -1.2, 1.15)
  }
  camera(dt, view, grade, h) {
    const { cam, sim, player } = this,
      { car: c, settings: opt } = sim,
      m = VEHICLES[c.model],
      ey = player.userData.eyes
    const interior = view >= 1 && view <= 3,
      vibrate = opt.vibration ? Math.sin(sim.time * 26) * Math.min(0.006, Math.abs(c.v) * 0.0003) : 0
    if (!this.drag && view !== 12) {
      let decay = Math.exp(-dt * 3.75)
      this.lookX *= decay
      this.lookY *= decay
    }
    const t = sim.time,
      l = m.length,
      w = m.width,
      high = m.height
    let rel = new V(),
      aim = new V(0, high * 0.54, -4),
      fov = opt.fov
    switch (view) {
      case 1:
      case 2:
      case 3:
        rel.copy(ey[view - 1])
        rel.y += opt.seat + vibrate
        aim.copy(rel).add(new V(0, -0.066, -1))
        break
      case 4:
        rel.set(0, 4.6 + high * 0.86, 10 + l * 0.69)
        aim.z = -6
        break
      case 5:
        rel.set(0, 0.89 * high, -l * 0.33)
        aim.set(0, 0.68 * high, -6)
        break
      case 6:
        rel.set(0, 0.54, -l * 0.51)
        aim.set(0, 0.49, -10)
        break
      case 7:
        rel.set(0, high + 0.22, -l * 0.14)
        aim.set(0, high - 0.2, -8)
        break
      case 8:
        rel.set(w * 0.78, high * 0.71, l * 0.35)
        aim.set(w * 0.24, 0.88, -6)
        break
      case 9:
        rel.set(-w * 0.61, 0.35, l * 0.36)
        aim.set(-w * 0.51, 0.42, -5)
        break
      case 10:
        rel.set(0, high + 0.32, l * 0.46)
        aim.set(0, high - 0.32, 10)
        break
      case 11:
        rel.set(Math.sin(t * 0.19) * (6 + l), high + 1.5 + Math.sin(t * 0.37), Math.cos(t * 0.19) * (6 + l))
        aim.set(0, high * 0.46, 0)
        fov = 45
        break
      case 12:
        rel.set(0, high * 0.9 + 1, 6 + 1.1 * l).multiplyScalar(this.orbitZoom)
        aim.set(0, high * 0.5, 0)
        break
      case 13:
        rel.set(9, 28, 16)
        aim.set(0, 0, -13)
        break
      default:
        rel.set(0, 1.86 + high * 0.87, 5.4 + l * 0.65)
        aim.set(0, high * 0.45, -4.6)
        fov *= 0.91
    }
    const chase = view === 0 || view === 4 || view === 13
    if (chase) {
      this.follow ??= h
      this.follow +=
        Math.atan2(Math.sin(h - this.follow), Math.cos(h - this.follow)) * (1 - Math.exp(-dt * 7))
    } else this.follow = null
    if (view === 12) {
      rel.applyAxisAngle(new V(1, 0, 0), clamp(this.lookY, -1.15, 0.14))
      rel.y = Math.max(0.45, rel.y)
      rel.applyAxisAngle(up, this.lookX)
    }
    const q = new T.Quaternion().setFromEuler(new T.Euler(grade, -(chase ? this.follow : h), 0, 'YXZ'))
    rel.applyQuaternion(q)
    aim.applyQuaternion(q)
    cam.position.copy(rel)
    cam.position.y += 0.042
    cam.lookAt(aim)
    if (view !== 12) {
      cam.rotateY(this.lookX - (interior && opt.head ? c.steer * 0.23 : 0))
      cam.rotateX(this.lookY)
    }
    if (interior) cam.rotateZ(c.roll * 0.35)
    if (cam.fov !== fov) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.updateMatrixWorld()
  }
  draw(dt, time) {
    const { sim, scene, player, renderer: r, world, cam } = this,
      { car: c, settings: opt, road } = sim
    const view = opt.view,
      interior = view >= 1 && view <= 3
    const w = this.sky.update(sim, dt, time),
      region = world.update(dt, w, this.scale),
      ctr = world.pivot,
      h = ctr.a + c.yaw
    r.shadowMap.enabled = opt.quality === 'High' || (opt.quality === 'Balanced' && this.scale > 0.7)
    if (opt.autoLight)
      c.lights = w.night > 0.3 || w.rain > 0.28 || w.snow > 0.25 || w.mist > 0.4 || region.tunnel ? 1 : 0
    c.night = w.night
    c.cover = w.cover
    c.wet = w.wet
    player.rotation.set(Math.atan(region.grade * (c.free ? 1 : Math.cos(c.yaw))), -h, 0, 'YXZ')
    player.position.y = 0.042
    player.userData.update(c, dt, interior)
    this.camera(
      Math.min(dt, 0.08),
      (road.structureAt(c.s, 35)?.[2] === 'tunnel' ||
        road.underpassAt(c.s, 29) ||
        (!c.free && road.pilot?.art.underDeck(c.s))) &&
        [4, 11, 12, 13].includes(view)
        ? 0
        : view,
      Math.atan(region.grade * (c.free ? 1 : Math.cos(c.yaw))),
      h,
    )
    this.sky.dome.position.copy(cam.position)
    const spray = []
    const actors = sim.traffic.concat(sim.local)
    for (let [t, a] of this.actors)
      if (!actors.includes(t)) {
        a.obj?.userData.dispose()
        this.actors.delete(t)
      }
    for (let t of actors) {
      if (!this.actors.has(t)) {
        let entry = { obj: null }
        this.actors.set(t, entry)
        loadCar(t.model)
          .then(() => {
            if (this.actors.get(t) !== entry) return
            entry.obj = makeCar(t.model)
            scene.add(entry.obj)
          })
          .catch(console.warn)
      }
      let obj = this.actors.get(t).obj
      if (!obj) continue
      const p = road.point(t.s, t.x),
        dist = Math.abs(t.s - c.s)
      if (road.pilot) p.y += road.pilot.art.height(t.s, t.x)
      obj.position.set(p.x - ctr.x, p.y - ctr.y + 0.043, p.z - ctr.z)
      obj.rotation.set(Math.atan(road.at(t.s).grade * Math.cos(t.yaw)), -p.a - t.yaw, 0, 'YXZ')
      t.night = w.night
      t.lights =
        road.structureAt(t.s)?.[2] === 'tunnel' ||
        w.mist > 0.35 ||
        w.night > 0.28 ||
        w.rain > 0.2 ||
        w.snow > 0.2
          ? 1
          : 0
      obj.userData.update(t, dt, false, dist)
      if (dist < 45 && Math.abs(t.v) > 4)
        spray.push(
          new V(0, 0.21, VEHICLES[t.model].length * 0.51).applyQuaternion(obj.quaternion).add(obj.position),
        )
    }
    if (!interior && Math.abs(c.v) > 5)
      spray.push(new V(0, 0.22, VEHICLES[c.model].length * 0.51).applyQuaternion(player.quaternion))
    this.rain.update(dt, cam, {
      ...w,
      tunnel: region.tunnel,
      speed: c.v,
      interior,
      wipers: opt.wipers,
      spray,
      vehicle: player,
      model: c.model,
      lights: c.lights,
    })
    if (interior && sim.time > this.lastMirror + (opt.quality === 'Eco' ? 0.23 : 0.117)) {
      this.lastMirror = sim.time
      const b = this.backCamera
      b.position.set(0, VEHICLES[c.model].height * 0.85, 0)
      b.rotation.set(-Math.atan(region.grade * (c.free ? 1 : Math.cos(c.yaw))), -h + Math.PI, 0, 'YXZ')
      player.visible = false
      r.setRenderTarget(this.mirror)
      r.render(scene, b)
      r.setRenderTarget(null)
      player.visible = true
    }
    r.render(scene, cam)
    return { region, w }
  }
}
