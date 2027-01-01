// All road pieces, including highway chunks, use one fixed east/south UV frame.
// Kinds are per triangle. The marking layer reuses the pavement grain underneath.
import * as T from 'three'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

const scans = {
  sod: 'grass_ground_Diffuse',
  sodN: 'grass_ground_nor_gl',
  binder: 'clean_asphalt_Diffuse',
  aggregate: 'asphalt_02_Diffuse',
  smoothN: 'clean_asphalt_nor_gl',
  gritN: 'asphalt_02_nor_gl',
  grainARM: 'asphalt_02_arm',
  cement: 'brushed_concrete_03_Diffuse',
  cementN: 'brushed_concrete_03_nor_gl',
  ballast: 'gravel_road_Diffuse',
  ballastN: 'gravel_road_nor_gl',
}
const sample = `
varying vec3 vCourse;
varying vec2 vSite;
uniform sampler2D binder,aggregate,smoothN,gritN,grainARM,cement,cementN,ballast,ballastN;
uniform float film,flurry;
float hashSite(vec2 p) {
 vec3 h=fract(p.xyx*vec3(.1031,.103,.0973));
 h+=dot(h,h.yzx+33.33);
 return fract((h.x+h.y)*h.z);
}
float mottling(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hashSite(i),hashSite(i+vec2(1.,0.)),f.x),
 mix(hashSite(i+vec2(0.,1.)),hashSite(i+1.),f.x),f.y);
}
`
const shade = `
 float kind=floor(vCourse.x+.5);
 vec2 st=vSite;
 float blot=mottling(st*.21),regional=mottling(st*.023);
 float wet=film*smoothstep(.12,.8,blot*.56+regional*.44);
 float scuff=0.,rough=.86;
 vec2 bump=vec2(0.);
 vec3 base;
 if(kind==1.||kind==15.||kind==3.||kind==12.){
   vec2 u=st/2.;
   vec3 mixC=texture2D(cement,u).rgb;
   base=mix(vec3(dot(mixC,vec3(.299,.587,.114))),mixC,.28)*2.08;
   vec2 seam=abs(fract(st/1.92)-.5);
   float cut=1.-smoothstep(.002,.005+length(fwidth(st))*.26,min(seam.x,seam.y));
   base*=1.-.39*cut;
   if(kind==15.)base*=.76;
   if(kind==3.) base*=.56;
   if(kind==12.)base*=.86;
   bump=(texture2D(cementN,u).rg-.5)*.54;
 }else if(kind==2.||kind==13.){
   vec2 u=st/2.;
   vec3 gravel=texture2D(ballast,u).rgb;
   base=mix(vec3(dot(gravel,vec3(.3,.58,.12))),gravel,.28)*(.63+blot*.54);
   bump=(texture2D(ballastN,u).rg-.5)*1.33;
   rough=.97;
 }else{
   vec2 u=st/2.1;
   vec2 v=mat2(.8,.6,-.6,.8)*st/3.+vec2(regional,blot)*.24;
   vec3 fresh=texture2D(binder,u).rgb;
   vec3 old=texture2D(aggregate,v).rgb;
   vec3 arm=texture2D(grainARM,v).rgb;
   // Vary exposure of older aggregate over broad patches, not at segment ends.
   float age=.09+.55*smoothstep(.25,.78,regional*.51+blot*.49);
   float pit=1.-smoothstep(.007,.045,old.g);
   base=mix(fresh*1.04,old*1.02,age)*(.78+.27*arm.r)*(.86+.20*regional+.11*blot);
   base*=1.-.32*pit*smoothstep(.4,.66,blot);
   bump=mix(texture2D(smoothN,u).rg-.5,mat2(.8,-.6,.6,.8)*(texture2D(gritN,v).rg-.5),age)*.93;
   rough=.53+.39*arm.g;
   if(kind==14.){
     float x=abs(vCourse.y),chain=vCourse.z;
     // Wheel-path polish widens with wear and softens away from traffic.
     float tracks=abs(abs(mod(x-1.85+.14*(regional-.5),3.7)-1.85)-.8);
     scuff=(1.-smoothstep(.067,.29+.18*blot,tracks))*step(1.85,x)*(1.-smoothstep(9.15,9.48,x));
     scuff*=(.36+.53*regional+.20*blot)*mix(.74,1.,step(5.55,x));
     float rumble=(1.-smoothstep(.13,.17,abs(x-9.64)))*(1.-smoothstep(.084,.115,abs(mod(chain,.315)-.1575)));
     rumble*=1.-smoothstep(8.,34.,length(vViewPosition));
     rumble*=smoothstep(0.,4.,min(min(abs(chain-152300.),abs(chain-153200.)),min(abs(chain-158580.),abs(chain-159532.)))-125.);
     base*=1.-.31*rumble;
     bump.x+=rumble*.13;
     base*=1.-.115*smoothstep(9.24,9.46,x);
     // Pavement placed on different days leaves a subtle cold joint.
     float joint=abs(x-5.55-.014*(blot-.5));
     base*=1.-(.09+.09*regional)*(1.-smoothstep(.012,.055,joint));
     float margin=smoothstep(10.48,11.30,x+.18*(blot-.5));
     base=mix(base,texture2D(ballast,st/2.).rgb*.62,.48*margin);
   }
   if(kind==18.||kind==19.) {
     float x=abs(vCourse.y),line=.14;
     float edge=line+(kind==19.?7.4:3.7);
     float wear=abs(abs(mod(x-line,3.7)-1.85)-.81);
     scuff=.76*(1.-smoothstep(.07,.34,wear));
     base=mix(base,texture2D(ballast,st/2.).rgb*.56,.58*smoothstep(edge+.73,edge+2.,x+.21*blot));
   }
   if(kind==9.)scuff=.18+.25*blot;
   if(kind==16.){base=vec3(.024);rough=.48;}
   if(kind==17.){base=vec3(.092,.087,.08);rough=.57;}
   if(kind==6.){
     // Keep tar darker up close, then fade it before it becomes sub-pixel.
     float strength=(.83-.37*blot)*(1.-smoothstep(11.,34.,length(vViewPosition)));
     base*=1.-strength;
     rough=mix(rough,.43,strength);
   }
   if(kind==7.){base=mix(base,fresh,.66)*(.64+.23*regional);rough=.66+.13*blot;}
   if(kind==8.){base*=.53;rough=.34;}
   base*=1.-scuff*.196;
   rough-=.085*scuff;
   if(kind==4.||kind==5.||kind==10.||kind==11.){
     vec3 paint=kind==5.?vec3(.95,.512,.031):vec3(.92,.91,.835);
     float worn=smoothstep(.22,.8,blot+old.r*.5);
     float coverage=clamp(.61+arm.r*.4+fresh.g-.185*worn-.28*pit,.32,.985);
     if(kind==11.)coverage=1.;
     base=mix(base,paint,coverage);
     rough=.75;
   }
 }
 float snow=clamp(flurry*1.29+flurry*(blot-.54)*.67-scuff*flurry*.77,0.,1.);
 diffuseColor.rgb=mix(base*(1.-film*.31-wet*.28),vec3(.67,.735,.79),snow);
 float localRough=mix(clamp(rough-.26*film-wet*.53,.115,.97),.91,snow);
 bump*=(1.-snow*.82)*(1.-wet*.58);
`
function material(state, layer) {
  const m = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.9,
    polygonOffset: layer,
    polygonOffsetFactor: layer ? -0.38 : 0,
    polygonOffsetUnits: layer ? -2 : 0,
  })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, state)
    shader.vertexShader =
      'attribute vec3 course; varying vec3 vCourse; varying vec2 vSite;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vCourse=course; vSite=uv;',
      )
    shader.fragmentShader =
      sample +
      shader.fragmentShader
        .replace('#include <map_fragment>', shade)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=localRough;')
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize(normal+mat3(viewMatrix)*vec3(bump.x,0.,-bump.y));',
        )
  }
  m.customProgramCacheKey = () => 'pontiac-v2'
  return m
}
export async function loadSurface(renderer) {
  const loader = new KTX2Loader()
    .setTranscoderPath('vendor/libs/basis/')
    .setWorkerLimit(2)
    .detectSupport(renderer)
  const state = { film: { value: 0 }, flurry: { value: 0 } },
    textures = []
  try {
    const jobs = await Promise.allSettled(
      Object.entries(scans).map(async ([key, file]) => {
        const t = await loader.loadAsync('assets/pontiac/' + file + '.ktx2?v=2')
        textures.push(t)
        if (t.image.width !== 2048 || t.image.height !== 2048 || t.mipmaps.length < 12)
          throw Error('Incomplete texture ' + file)
        t.wrapS = t.wrapT = T.RepeatWrapping
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
        t.colorSpace = file.endsWith('Diffuse') ? T.SRGBColorSpace : T.NoColorSpace
        t.needsUpdate = true
        state[key] = { value: t }
      }),
    )
    const err = jobs.find((j) => j.status === 'rejected')
    if (err) throw err.reason
  } catch (e) {
    textures.forEach((t) => t.dispose())
    throw e
  } finally {
    loader.dispose()
  }
  const surface = material(state, false),
    overlay = material(state, true)
  return {
    surface,
    overlay,
    textures,
    grass: state.sod.value,
    grassNormal: state.sodN.value,
    concrete: state.cement.value,
    update(w) {
      state.film.value = w.wet
      state.flurry.value = w.cover
    },
    dispose() {
      textures.forEach((t) => t.dispose())
      surface.dispose()
      overlay.dispose()
    },
  }
}
