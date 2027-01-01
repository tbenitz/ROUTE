import * as T from 'three'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import { clamp, mix, rand } from './road.js'
const files = [
  'goegap_road',
  'kloofendal_48d_partly_cloudy_puresky',
  'kloofendal_overcast_puresky',
  'qwantani_sunset_puresky',
  'qwantani_night_puresky',
]
const skies = []
export function hdr(i) {
  return (skies[i] ??= new RGBELoader().loadAsync('./light/' + files[i] + '.hdr').then((t) => {
    t.mapping = T.EquirectangularReflectionMapping
    return t
  }))
}
export const conditions = {
  Sunny: [0, 0, 0, 0, 0, 0],
  'Partly cloudy': [0.24, 0, 0, 0, 0, 0],
  Overcast: [0.89, 0, 0, 0, 0, 0],
  'Light rain': [0.76, 0.35, 0, 0.12, 0, 0],
  'Heavy rain': [0.94, 0.88, 0, 0.44, 0, 0],
  Thunderstorm: [1, 1, 0, 0.49, 0, 1],
  Fog: [0.8, 0, 0, 0.87, 0, 0],
  'Light snow': [0.73, 0, 0.41, 0.17, 0, 0],
  'Heavy snow': [0.93, 0, 0.84, 0.54, 0, 0],
  Blizzard: [1, 0, 1, 1, 0, 0],
  'Dust storm': [0.68, 0, 0, 0.77, 1, 0],
}
const C = (n) => new T.Color(n)
export function zone({ state, lon, lat }) {
  if ('WA CA NV OR'.split(' ').includes(state) || (state === 'ID' && lat > 45.7)) return -8
  if (
    'CO MT WY UT NM AZ ID'.split(' ').includes(state) ||
    (state === 'TX' && lon < -104) ||
    (['NE', 'SD'].includes(state) && lon < -101.2)
  )
    return -7
  if ('IL MO AR IA NE WI OK TX KS MN SD'.split(' ').includes(state) || (state === 'IN' && lon < -86.9))
    return -6
  return -5
}
export class Sky {
  constructor(scene) {
    this.scene = scene
    this.sun = new T.DirectionalLight(0xffedca, 2.25)
    this.hemi = new T.HemisphereLight(0xdceeff, 0xbd9c86, 1.54)
    scene.add(this.sun, this.hemi, this.sun.target)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 0.5, far: 210 })
    this.sun.shadow.normalBias = 0.04
    this.sun.shadow.bias = -0.00022
    scene.fog = new T.FogExp2(0xe1e4df, 0.0022)
    let u = (this.u = {
      day: { value: null },
      grey: { value: null },
      dusk: { value: null },
      dark: { value: null },
      sun: { value: new T.Vector3() },
      air: { value: C(0xcedef0) },
      night: { value: 0 },
      over: { value: 0 },
      gold: { value: 0 },
      mist: { value: 0 },
      dust: { value: 0 },
      flash: { value: 0 },
    })
    this.dome = new T.Mesh(
      new T.SphereGeometry(2140, 50, 30),
      new T.ShaderMaterial({
        depthWrite: false,
        depthTest: false,
        uniforms: u,
        side: T.BackSide,
        vertexShader: `
   varying vec3 pos; void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
        fragmentShader: `
  varying vec3 pos; uniform vec3 sun,air; uniform sampler2D day,grey,dusk,dark;
  uniform float night,over,gold,mist,dust,flash;
  void main(){
   vec3 d=normalize(pos);float a=atan(d.z,d.x)-atan(sun.z,sun.x);
   vec2 uv=vec2(fract(a*.159155+.5),asin(clamp(d.y,0.,1.))*.31831+.5);
   float solar=max(dot(d,sun),0.);
   vec3 blue=min(vec3(1.28),texture2D(day,uv).rgb*.59);
   vec3 color=mix(blue,vec3(.12,.36,.68),.15);
   color=mix(color,min(vec3(2.),texture2D(dusk,uv).rgb*.85)*vec3(1.18,.69,.45),gold);
   color=mix(color,min(vec3(1.4),texture2D(grey,uv).rgb*.54),over);
   color+=vec3(1.,.79,.44)*(pow(solar,38.)*.46+pow(solar,900.)*2.+smoothstep(.9997,.99994,solar)*7.)*(1.-over);
   color=mix(color,vec3(.001,.003,.012)+min(texture2D(dark,uv).rgb*.04,vec3(.019))*(1.-over*.9),night);
   vec3 cell=d*144.;
   vec3 k=floor(cell);
   float id=fract(sin(dot(k,vec3(11.253,67.59,79.84)))*27348.197);
   float stars=step(.925,id)*exp(-dot(fract(cell)-.5,fract(cell)-.5)*47.)*(1.+2.*fract(id*98.));
   float moon=max(0.,dot(d,normalize(vec3(-.36,.29,-.84))));
   color+=night*(1.-over)*(1.-over)*vec3(.77,.86,1.)*(stars+smoothstep(.99987,.99991,moon)*1.5+pow(moon,450.)*.064);
   float band=clamp((.13-d.y)*7.8,0.,1.);
   color=mix(color,air,clamp(band+mist*.85+dust*.2,0.,1.));
   gl_FragColor=vec4(color+vec3(flash),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,
      }),
    )
    this.dome.renderOrder = -10000
    this.dome.frustumCulled = false
    scene.add(this.dome)
    ;['day', 'grey', 'dusk', 'dark'].forEach((k, i) =>
      hdr(i + 1).then((t) => {
        u[k].value = t
        if (!i) scene.environment = t
      }),
    )
    this.w = { cover: 0, wet: 0, night: 0 }
  }
  update(sim, dt, time) {
    const opt = sim.settings,
      reg = sim.road.region(sim.car.s),
      w = this.w,
      u = this.u
    let name = opt.weather
    if (opt.dynamic) {
      let r = rand(Math.floor(sim.time / 1000) + Math.floor(sim.car.s / 50000))
      name =
        r < 0.48
          ? 'Sunny'
          : r < 0.69
            ? 'Partly cloudy'
            : r < 0.82
              ? 'Overcast'
              : reg.desert
                ? 'Dust storm'
                : reg.alpine
                  ? r < 0.97
                    ? 'Light snow'
                    : 'Heavy snow'
                  : r > 0.98
                    ? 'Thunderstorm'
                    : 'Light rain'
    }
    let delta = Math.min(1, dt * (opt.dynamic ? 0.044 : 1.3)),
      value = conditions[name] || conditions.Sunny
    ;['cloud', 'rain', 'snow', 'mist', 'dust', 'storm'].forEach(
      (k, i) => (w[k] = mix(w[k] ?? value[i], value[i], delta)),
    )
    w.name = name
    w.cover = clamp(w.cover + dt * (w.snow * 0.22 - (1 - w.snow) * 0.065))
    w.wet = clamp(w.wet + dt * (w.rain * 0.4 - (1 - w.rain) * 0.07))
    const decl = 0.409 * Math.sin((time.day - 81) * 0.017202),
      lat = (reg.lat * Math.PI) / 180,
      H = ((time.hour - 12 + (reg.lon - zone(reg) * 15) / 15) * Math.PI) / 12
    const y = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H)
    const dir = u.sun.value
      .set(
        -Math.sin(H) * Math.cos(decl),
        y,
        Math.cos(H) * Math.cos(decl) * Math.sin(lat) - Math.sin(decl) * Math.cos(lat),
      )
      .normalize()
    let night = (w.night = clamp((0.045 - y) * 5.3)),
      gold = clamp((0.4 - y) * 2.8),
      flash = (w.flash = Math.max(0, (w.flash || 0) - dt * 8))
    if (w.storm > 0.5 && Math.random() < dt * 0.12) w.flash = 1
    const sun = this.sun
    sun.position.copy(dir).multiplyScalar(93)
    sun.position.y = Math.max(12, sun.position.y)
    sun.intensity = (2.6 - night * 2.52) * (1 - w.cloud * 0.94) + flash * 3
    sun.color.set(0xfff2d8).lerp(C(0xff9941), gold)
    this.hemi.intensity = 1.77 - night * 1.37 - w.cloud * 0.19 + flash * 3
    this.hemi.color.set(0xd9ebff).lerp(C(0xffd5a5), gold).lerp(C(0x8394c6), night)
    this.scene.environmentIntensity = 0.48 - night * 0.39
    u.air.value
      .set(0xc4d8e6)
      .lerp(C(0xffcb82), gold)
      .lerp(C(0x9ba2a4), w.cloud)
      .lerp(C(0xe6aa67), w.dust)
      .lerp(C(0x111931), night)
    this.scene.fog.color.copy(u.air.value)
    this.scene.fog.density = 0.00129 + 0.003 * w.rain + 0.006 * w.snow + 0.031 * w.mist ** 3 + 0.0038 * night
    for (let [k, v] of Object.entries({ gold, night, over: w.cloud, mist: w.mist, dust: w.dust, flash }))
      u[k].value = v
    opt.grip = clamp(1 - 0.24 * w.wet - 0.58 * w.cover - 0.1 * w.dust, 0.33, 1)
    return w
  }
}
