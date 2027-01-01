import { selection, navigate, tours } from './navigator.js'
import { trialMenu, trials, count } from './pontiac-menu.js'
import { trialStart, interstateStart } from './pontiac-course.js'
import { beginTour, enterStreet, freeMove } from './network.js'
let large = false
import { checks, reviewHTML, streetMap } from './review.js'
let scout = null,
  oldRoads = false,
  trialSky = 0
import { district } from './districts.js'
import { routes } from './data/index.js'
import { VEHICLES, Sim, DEFAULTS } from './sim.js'
import { loadCar } from './cars.js'
import { openRoad, clamp, MILE } from './road.js'
import { Engine, views } from './engine.js'
import { zone, conditions } from './sky.js'
import { radioUI } from './radio.js'
import { Sound } from './sound.js'
import { icon, shield, $, button, miles, place, chart } from './ui.js'
const defaultOptions = {
  ...DEFAULTS,
  weather: 'Sunny',
  hour: 14,
  clock: 1,
  rate: 1,
  fov: 65,
  view: 0,
  peds: 0.27,
  vibration: true,
  seat: 0,
  head: true,
  autoLight: true,
  wipers: 0,
  volume: 0.37,
  dynamic: false,
  quality: 'Balanced',
  mouse: false,
  startAuto: false,
}
const opt = { ...defaultOptions }
const order = ['66', '20', '6', '30', '90', '50', '80']
const byId = (id) => routes.find((r) => r.id === id)
const carName = (i) => VEHICLES[i].name
const nameOf = (r) => (r.id.startsWith('66') ? 'Route 66' : r.name)
let engine,
  meta = byId('66'),
  model = 0,
  from = 0,
  to = meta.towns.length - 1,
  sim = null,
  modal = '',
  busy = false,
  toastTimer,
  frameStamp = 0,
  hudStamp = 0,
  saveAt = 0,
  clock = 0,
  day = 0,
  homeZone = 0,
  hidden = false,
  mouseX = 0,
  stored = {},
  lastImpact = 0
const held = new Set(),
  audio = new Sound()
function notify(message, wait = 2900) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), wait)
}
const radio = radioUI($('music'), notify)
const db = new Promise((resolve) => {
  try {
    const req = indexedDB.open('route-drive', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('garage')
    req.onsuccess = () => {
      const q = req.result.transaction('garage').objectStore('garage').get('trips')
      q.onsuccess = () => {
        stored = q.result || {}
        if (!sim && stored.options) {
          Object.assign(opt, stored.options)
          if (stored.last) selectRoute(stored.last)
          if (stored.vehicle != null) preview(stored.vehicle)
        }
        resolve(req.result)
      }
      q.onerror = () => resolve(null)
    }
    req.onerror = () => resolve(null)
  } catch {
    resolve(null)
  }
})
let storageWarning = false
async function persist(explicit = false) {
  const d = await db
  const err = () => {
    if (!storageWarning || explicit) notify('Browser storage unavailable. This session is still playable.')
    storageWarning = true
  }
  if (!d) return err()
  if (!scout) {
    stored.options = { ...opt, end: Infinity }
    stored.vehicle = sim?.car.model ?? model
    stored.last = meta.id
  }
  try {
    let t = d.transaction('garage', 'readwrite')
    t.onabort = err
    t.onerror = err
    t.objectStore('garage').put(stored, 'trips')
    t.oncomplete = () => {
      if (explicit) notify('Trip saved on this device')
    }
  } catch {
    err()
  }
}
function save(explicit = false) {
  if (scout) {
    if (explicit) notify('Test drive · checkpoint protected')
    return
  }
  if (!sim) return persist()
  const c = sim.car
  stored[meta.id] = {
    id: meta.id,
    s: c.s,
    x: c.x,
    free: c.free ? { ...c.free } : null,
    yaw: c.yaw,
    model: c.model,
    fuel: c.fuel,
    odo: c.odo,
    lights: c.lights,
    clock,
    homeZone,
    day,
    time: sim.time,
    from,
    to,
    end: sim.end,
    updated: Date.now(),
  }
  persist(explicit)
}
function selectRoute(id) {
  meta = byId(id)
  from = 0
  to = meta.towns.length - 1
  const interstate = ['90', '80'].includes(id)
  $('kind').textContent = id.startsWith('66')
    ? 'Historic U.S. highway'
    : interstate
      ? 'Interstate highway'
      : 'U.S. highway'
  $('title').textContent = interstate
    ? 'Interstate ' + id
    : id.startsWith('66')
      ? 'Route 66'
      : 'US Route ' + id
  $('title').style.fontSize = interstate ? 'min(8.6vw,14vh)' : ''
  $('ends').innerHTML = place(meta.towns[0]) + icon('arrow') + place(meta.towns[to])
  $('stats').innerHTML =
    '<span>' +
    icon('route') +
    miles(meta.miles * MILE) +
    '</span><em></em><span>' +
    icon('map') +
    new Set(meta.states.map((s) => s[1])).size +
    ' ' +
    (id === '50' ? 'regions' : 'states') +
    '</span><em></em><span>' +
    icon('clock') +
    '~' +
    Math.round(meta.miles / (interstate ? 65 : 55)) +
    ' hr</span>'
  $('rail').innerHTML = order
    .map((key) => {
      const r = key === '66' && id.startsWith('66') ? meta : byId(key)
      return (
        '<button data-do="route-' +
        key +
        '" aria-pressed="' +
        (r === meta) +
        '" class="' +
        (r === meta ? 'active' : '') +
        '">' +
        shield(key) +
        '<span>' +
        nameOf(r) +
        '<small>' +
        miles(r.miles * MILE) +
        '</small></span></button>'
      )
    })
    .join('')
}
async function preview(i) {
  model = (i + VEHICLES.length) % VEHICLES.length
  $('vehicle').innerHTML = icon('car') + carName(model)
  try {
    await engine?.preview(model)
  } catch (e) {
    console.error(e)
    notify('Could not load this vehicle. Check the connection and try again.')
  }
}
function show(id, title, html = '') {
  modal = id
  held.clear()
  mouseX = 0
  audio.pause()
  $('overlay').hidden = false
  $('panelName').textContent = title
  $('content').innerHTML = html
  $('music').hidden = id !== 'radio'
  $('content').hidden = id === 'radio'
  $('panel').scrollTop = 0
  if (engine) engine.drag = false
}
function close() {
  if (modal === 'arrived' && sim) {
    goHome()
    return
  }
  $('overlay').hidden = true
  modal = ''
  held.clear()
  frameStamp = performance.now()
  if (sim) audio.resume()
  persist()
}
function tripList() {
  const entries = Object.values(stored)
    .filter((o) => o?.updated)
    .sort((a, b) => b.updated - a.updated)
  show(
    'trips',
    'My trips',
    entries.length
      ? entries
          .map(
            (o) =>
              '<div class="row">' +
              shield(o.id) +
              '<span><b>' +
              byId(o.id).name +
              '</b> · ' +
              miles(o.s) +
              '<small>' +
              carName(o.model) +
              ' &nbsp; / &nbsp; ' +
              new Date(o.updated).toLocaleString() +
              '</small></span>' +
              button('resume-' + o.id, 'Resume') +
              '</div>',
          )
          .join('') +
          '<p>One checkpoint per alignment. Starting a new drive on the same alignment replaces its checkpoint. You resume stationary at the saved position.</p>'
      : '<p>Your road trips save automatically on this device. Start a drive to create your first checkpoint.</p>',
  )
}
function plan() {
  const is66 = meta.id.startsWith('66')
  show(
    'plan',
    'Plan your trip',
    '<div id="itinerary" class="' +
      (is66 ? 'withChoice' : '') +
      '"></div>' +
      (is66
        ? '<div class="row"><span>Alignment</span><select id="alignment">' +
          [
            ['66', 'Preserved segments'],
            ['66historic', 'Historic via Santa Fe'],
            ['66modern', 'Modern freeway'],
          ]
            .map(
              ([id, lab]) =>
                '<option value="' + id + '" ' + (meta.id === id ? 'selected' : '') + '>' + lab + '</option>',
            )
            .join('') +
          '</select></div><p class="muted">Historic sections are linked by modern roads. The itinerary assumes open connections.</p>'
        : meta.id === '20'
          ? '<p class="muted">The Yellowstone gap uses park roads in the open season.</p>'
          : '') +
      '<div class="pair"><label>Start<select id="startPoint"></select></label>' +
      icon('arrow') +
      '<label>Destination<select id="finishPoint"></select></label></div><div class="row"><span>Trip distance</span><b id="tripMiles"></b></div>' +
      check('startAuto', 'Start with auto drive') +
      '<div class="tools">' +
      button('drive', 'Start driving', true) +
      button('cars', 'Choose vehicle') +
      '</div><p class="muted">Westbound · 1× is real time. Pick towns for a shorter trip or use time acceleration in Settings.</p>',
  )
  const fill = () => {
    const options = (start, end, n) =>
      meta.towns
        .map((t, i) =>
          i >= start && i <= end
            ? '<option value="' + i + '" ' + (n === i ? 'selected' : '') + '>' + place(t) + '</option>'
            : '',
        )
        .join('')
    $('startPoint').innerHTML = options(0, meta.towns.length - 2, from)
    $('finishPoint').innerHTML = options(from + 1, meta.towns.length - 1, to)
    let trip = meta.towns[to][0] - meta.towns[from][0]
    $('tripMiles').textContent = miles(trip)
    $('itinerary').innerHTML = chart(meta, null, meta.towns[from][0], meta.towns[to][0])
    $('ends').innerHTML = place(meta.towns[from]) + icon('arrow') + place(meta.towns[to])
    if (from !== 0 || to !== meta.towns.length - 1) {
      $('stats').innerHTML =
        '<span>' + icon('route') + miles(trip) + '</span><em></em><span>' + icon('map') + 'Custom trip</span>'
    } else selectRoute(meta.id)
  }
  fill()
  $('startPoint').onchange = (e) => {
    from = +e.target.value
    to = Math.max(to, from + 1)
    fill()
  }
  $('finishPoint').onchange = (e) => {
    to = +e.target.value
    fill()
  }
  if (is66)
    $('alignment').onchange = (e) => {
      selectRoute(e.target.value)
      plan()
    }
}
function map() {
  const r = sim.road,
    c = sim.car,
    p = r.region(c.s),
    next = r.towns.filter((t) => t[0] > c.s + 10 && t[0] < sim.end + 2).slice(0, 4)
  show(
    'map',
    meta.name,
    chart(meta, [p.lat, p.lon], meta.towns[from][0], sim.end) +
      '<div class="row">' +
      (p.structure?.[3] || district(r, c.s).label) +
      ' · ' +
      p.state +
      '<span></span>' +
      p.lat.toFixed(4) +
      '°, ' +
      p.lon.toFixed(4) +
      '° · ' +
      Math.round(p.h * 3.281).toLocaleString() +
      ' ft</div>' +
      next.map((t) => '<div class="row">' + place(t) + '<b>' + miles(t[0] - c.s) + '</b></div>').join('') +
      '<div class="tools">' +
      button('close', 'Resume', true) +
      button('service', 'Stops') +
      button('save', 'Save trip') +
      '</div>',
  )
}
function cars() {
  let selected = sim?.car.model ?? model
  show(
    'cars',
    'Choose vehicle',
    VEHICLES.map(
      (v, i) =>
        '<div class="row"><span>' +
        v.name +
        '<small>' +
        v.power +
        ' hp &nbsp; · &nbsp; ' +
        v.mass.toLocaleString() +
        ' kg &nbsp; · &nbsp; ' +
        v.top +
        ' mph</small></span>' +
        button('car-' + i, i === selected ? 'Selected' : 'Choose', i === selected) +
        '</div>',
    ).join('') + '<p>Performance figures are game estimates.</p>',
  )
}
function service() {
  const c = sim.car,
    n = sim.road.services.find((o) => o.s > c.s + 30 && o.s < sim.end)
  show(
    'service',
    'Roadside stops',
    '<h3>' +
      carName(c.model) +
      ' · ' +
      Math.round(c.fuel * 100) +
      '% fuel</h3><p>' +
      (sim.canService()
        ? 'You can refuel or switch vehicles here.'
        : n
          ? 'Next stop near ' +
            n.name +
            ' in ' +
            miles(n.s - c.s) +
            '. Auto drive can pull over and park for you.'
          : 'No further services before the destination.') +
      '</p><div class="tools">' +
      (sim.canService() || c.fuel < 0.01 ? button('fuel', 'Refuel', true) : '') +
      (sim.canService() ? button('cars', 'Switch vehicle') : '') +
      (n || sim.stopTarget
        ? button('request', sim.stopTarget ? 'Cancel stop' : 'Pull over at next stop')
        : '') +
      button('close', 'Back to drive') +
      '</div><p class="muted">Stop within 55 m of a service point to refuel. Automatic fuel stops are available in Settings.</p>',
  )
}
function range(k, title, min, max, step, unit = '') {
  return (
    '<label class="row"><span>' +
    title +
    '</span><input type="range" data-option="' +
    k +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    opt[k] +
    '" data-unit="' +
    unit +
    '"><output>' +
    opt[k] +
    unit +
    '</output></label>'
  )
}
function check(k, title) {
  return (
    '<label class="row"><span>' +
    title +
    '</span><input type="checkbox" data-option="' +
    k +
    '" ' +
    (opt[k] ? 'checked' : '') +
    '></label>'
  )
}
function select(k, title, values, labels = values) {
  return (
    '<label class="row"><span>' +
    title +
    '</span><select data-option="' +
    k +
    '">' +
    values
      .map(
        (v, i) =>
          '<option value="' + v + '" ' + (opt[k] === v ? 'selected' : '') + '>' + labels[i] + '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
function settings(tab = 'Drive') {
  if (tab === 'Weather') opt.hour = clamp(Math.round(opt.hour * 4) / 4, 0, 23.75)
  const opts = {
    Drive: () =>
      select('rate', 'Travel speed', [1, 2, 4, 8, 16], ['1× real time', '2×', '4×', '8×', '16×']) +
      range('density', 'Traffic', 0, 1, 0.05) +
      range('peds', 'Pedestrians', 0, 1, 0.1) +
      check('events', 'Roadworks and disruptions') +
      check('assist', 'Steering assist') +
      check('brakeAssist', 'Brake assist') +
      check('mouse', 'Mouse steering · drag to steer') +
      range('sensitivity', 'Sensitivity', 0.5, 1.5, 0.05) +
      check('manual', 'Manual transmission') +
      range('volume', 'Road and engine sound', 0, 1, 0.05),
    'Auto drive': () =>
      select('personality', 'Personality', ['Relaxed', 'Conservative', 'Normal', 'Efficient', 'Sport']) +
      range('target', 'Target speed', 15, 100, 1, ' mph') +
      check('obey', 'Observe speed limits') +
      range('gap', 'Following distance', 1, 5, 0.1, ' s') +
      check('passing', 'Overtake slower vehicles') +
      check('keepRight', 'Prefer right lane') +
      range('accel', 'Acceleration', 0.7, 4, 0.1, ' m/s²') +
      range('decel', 'Braking', 1, 4.5, 0.1, ' m/s²') +
      range('response', 'Traffic response', 0.5, 1.5, 0.1) +
      check('autoFuel', 'Automatic fuel stops') +
      check('autoRest', 'Automatic rest stops') +
      select('arrival', 'Arrival', ['Park', 'Coast']) +
      check('startAuto', 'Start new drives in auto mode'),
    Weather: () =>
      select('weather', 'Conditions', Object.keys(conditions)) +
      check('dynamic', 'Change with region and time') +
      range('hour', 'Local time', 0, 23.75, 0.25, ' h') +
      select('clock', 'Daylight cycle', [0, 1, 10, 60, 240], ['Fixed', 'Real time', '10×', '60×', '240×']) +
      select('wipers', 'Wipers', [0, 1, 2], ['Off', 'Low', 'High']) +
      check('autoLight', 'Automatic headlights') +
      '<p>Changing the time sets a new local start time. Time zones follow approximate regional boundaries.</p>',
    Camera: () =>
      select(
        'view',
        'Camera',
        views.map((_, i) => i),
        views,
      ) +
      select('quality', 'Rendering', ['Eco', 'Balanced', 'High']) +
      range('fov', 'Field of view', 45, 95, 1, '°') +
      range('seat', 'Seat height', -0.14, 0.14, 0.01, ' m') +
      check('vibration', 'Road vibration') +
      check('head', 'Look into turns') +
      '<p>Drag the scene to look around. In free orbit, scroll to zoom. Eco lowers resolution and disables real-time shadows.</p>',
  }
  show(
    'settings',
    'Settings',
    '<div class="tabs">' +
      Object.keys(opts)
        .map(
          (k) =>
            '<button class="' + (tab === k ? 'active' : '') + '" data-do="set-' + k + '">' + k + '</button>',
        )
        .join('') +
      '</div>' +
      opts[tab]() +
      '<div class="tools">' +
      button('close', 'Done', true) +
      button('reset', 'Restore defaults') +
      '</div>',
  )
  if (tab === 'Weather')
    document.querySelector('[data-option="hour"]').nextElementSibling.textContent = fmtClock(opt.hour)
}
$('content').addEventListener('input', (e) => {
  const a = e.target,
    k = a.dataset.option
  if (!k) return
  opt[k] =
    a.type === 'checkbox' ? a.checked : typeof defaultOptions[k] === 'number' ? Number(a.value) : a.value
  if (a.type === 'range') a.nextElementSibling.textContent = a.value + a.dataset.unit
  if (k === 'quality') {
    engine.scale = 1
    engine.resize()
  }
  if (k === 'hour') a.nextElementSibling.textContent = fmtClock(opt.hour)
  if (k === 'hour' && sim) {
    clock = opt.hour
    homeZone = zone(sim.road.gps(sim.car.s))
  }
  if (k === 'clock' && sim) {
    clock = opt.hour
    homeZone = zone(sim.road.gps(sim.car.s))
  }
  if (k === 'weather') {
    opt.dynamic = false
    let b = document.querySelector('[data-option="dynamic"]')
    if (b) b.checked = false
  }
  if (k === 'peds' && engine.world) for (let ch of engine.world.live.values()) ch.setDetail(false, 0)
  if (k === 'view') engine.lookX = engine.lookY = 0
})
function controls() {
  const help = [
    ['W / S', 'Throttle / brake'],
    ['A / D', 'Steer · arrow keys also work'],
    ['F', 'Auto drive · any driving input takes over'],
    ['K', 'Cruise control'],
    ['Q / E', 'Reverse / drive when stopped · shift down / up'],
    ['Space / P', 'Handbrake / parking brake'],
    ['C / 1–4', 'Cycle cameras / direct camera selection'],
    ['Drag / scroll', 'Look around / orbit zoom'],
    ['Z / X / V', 'Left / right / hazards'],
    ['L / J', 'Lights and high beams / wipers'],
    ['H / B', 'Horn / emergency lights and siren'],
    [
      'Town exits',
      'Follow amber directions or choose a side street. Tab enlarges the map. Y starts a guided drive before the marked exit. R returns to the highway.',
    ],
    ['T / G', 'Trip map / service stops'],
    ['M / N / [ ]', 'Radio / play or pause / previous or next track'],
    ['R / U', 'Return to lane / hide HUD'],
    ['Esc / ?', 'Pause or resume / controls'],
  ]
  show(
    'controls',
    'Controls',
    help
      .map(([key, action]) => '<div class="row"><span>' + action + '</span><kbd>' + key + '</kbd></div>')
      .join('') +
      '<p>Gamepad controls use the left stick to steer, triggers to drive and brake, A for auto drive and Y for cameras. For mouse steering, enable it under Drive and drag horizontally.</p>',
  )
}
function pause() {
  show(
    'pause',
    scout?.pilot ? 'Pontiac · ' + (oldRoads ? 'Original' : '2K road test') : 'Trip paused',
    (scout?.pilot
      ? button('pontiac', 'Compare roads & review', true) +
        '<p>' +
        miles(sim.car.odo) +
        ' driven · ' +
        carName(model) +
        '</p>'
      : '<h3>' +
        place(meta.towns[from]) +
        ' → ' +
        place(meta.towns[to]) +
        '</h3><p>' +
        miles(Math.max(0, sim.end - sim.car.s)) +
        ' remaining · ' +
        carName(sim.car.model) +
        '</p>') +
      '<div class="tools">' +
      button('close', 'Resume', true) +
      button('towns', 'Mapped towns') +
      button('review', 'Realism review') +
      (scout ? '' : button('save', 'Save now')) +
      button('map', 'Trip map') +
      button('weather', 'Weather & time') +
      button('settings', 'Settings') +
      button('cameraMenu', 'Camera') +
      button('controls', 'Controls') +
      button('radio', 'Radio') +
      button('full', 'Fullscreen') +
      button('home', scout ? 'End test drive' : 'Save and exit') +
      '</div>',
  )
}
function credits() {
  show(
    'credits',
    'About the drive',
    '<h3>Geographic scale</h3><p>The game follows connected westbound road paths. Mileage is measured along each path. Curves are smoothed for driving. Detours and connectors can differ from signed highways. This simulation has no live road or closure information.</p><p>Elevations use smoothed terrain samples. Towns, selected bridges, tunnels and grade-separated crossings use public map and inventory records. Neighborhoods and fields follow the 2024 USGS land cover sampled on each side. The game estimates structure designs and deck heights. Individual buildings, lane layouts, lights, speed limits, service stops and side roads are generated. Mapped towns use OpenStreetMap street lines and Microsoft building footprints. Other marked town loops and ramps are generated and driveable. Other cross roads are scenery. Some urban viaducts are illustrative. Distant relief uses Mapzen elevation tiles. Window layers come from Parallax-Spaces. Cabins and vehicle specifications are approximations.</p><p>Auto drive uses an in-game steering, speed and traffic controller. It has no connection to a real vehicle.</p><p>Roads © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a> · OSRM · GeoNames · USGS · Mapzen · U.S. Census · FHWA</p><p>Models from Game-Assets and Photoreal Nature. Materials and lighting from Photoreal Terrain PBR and Photoreal Skies HDRI. Rendered with Three.js.</p><p><a href="https://github.com/tbenitz/ROUTE/blob/main/data/CREDITS.md" target="_blank">Road atlas and licenses</a> &nbsp; · &nbsp; <a href="https://github.com/tbenitz/ROUTE/blob/main/README.md" target="_blank">Asset credits and guide</a></p>',
  )
}
const fmtClock = (n) => {
  let m = Math.floor(((n + 24) % 24) * 60)
  return (Math.floor(m / 60) % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (m >= 720 ? ' PM' : ' AM')
}
function cycle() {
  opt.view = (opt.view + 1) % views.length
  engine.lookX = engine.lookY = 0
  engine.orbitZoom = 1
  notify(views[opt.view], 1400)
}
async function drive(record) {
  if (!engine) return notify('WebGL 2 is required. Enable graphics acceleration in Chrome.')
  if (busy) return
  await db
  if (busy) return
  if (record) {
    selectRoute(record.id)
    from = record.from
    to = record.to
    model = record.model
  } else if (stored[meta.id] && modal !== 'restart') {
    show(
      'restart',
      'Saved drive found',
      '<p>You have a checkpoint at ' +
        miles(stored[meta.id].s) +
        ' on ' +
        meta.name +
        '. Starting here replaces that save.</p><div class="tools">' +
        button('resume-' + meta.id, 'Resume', true) +
        button('replace', 'Start new drive') +
        button('close', 'Cancel') +
        '</div>',
    )
    return
  }
  busy = true
  close()
  audio.resume()
  $('loading').hidden = false
  $('stage').textContent = 'Mapping ' + meta.name + ' · ' + place(meta.towns[from])
  try {
    const [road] = await Promise.all([openRoad(meta), loadCar(model)])
    opt.end = to === meta.towns.length - 1 ? road.length : meta.towns[to][0]
    const start = record?.s ?? meta.towns[from][0]
    if (!record?.pilot || !oldRoads) {
      $('stage').textContent = 'Loading 2K pavement and roadside scenery'
      try {
        if (road.id === '66modern' && start < 165500 && opt.end > 146500) {
          const { initPontiac } = await import('./pontiac.js')
          await initPontiac(road, engine.renderer, record.interstate ?? !record?.free)
          road.scans = road.pilot.art.kit
        } else {
          const { loadSurface } = await import('./pontiac-surface.js')
          road.scans = await loadSurface(engine.renderer)
        }
      } catch (err) {
        if (record?.pilot) throw err
        console.warn('Using the standard surface textures for this drive', err)
      }
    }
    if (record?.pilot) {
      const city = road.city(156360)
      city.prepare()
      opt.end = record.interstate
        ? interstateStart + 10 * MILE
        : city.finish[1] + 10 * MILE - (city.start[1] - trialStart) - city.spline.at(-1).length
    }
    sim = new Sim(road, opt, model, start)
    lastImpact = 0
    homeZone = record?.homeZone ?? zone(road.gps(start))
    clock = record?.clock ?? opt.hour
    day = record?.day ?? Math.floor((Date.now() - Date.UTC(new Date().getFullYear(), 0, 0)) / 86400000)
    if (record) {
      for (let k of ['x', 'yaw', 'fuel', 'odo', 'lights'])
        if (Number.isFinite(record[k])) sim.car[k] = record[k]
      if (record.free && road.city(record.free.m)) {
        road.city(record.free.m).prepare()
        sim.car.free = { ...record.free }
      }
      sim.time = record.time || 0
      sim.car.park = true
    } else if (opt.startAuto) sim.toggleAuto()
    $('stage').textContent = 'Loading ' + carName(model).toLowerCase() + ' and road scenery'
    large = false
    if (record?.pilot && record.travel) {
      const c = sim.car
      beginTour(sim)
      enterStreet(sim)
      c.free.travel = record.travel
      const city = road.city(c.free.m),
        [vx, vz] = city.points[city.via]
      c.free.visited = city.spline.some(
        (p) => p.length < record.travel && Math.hypot(vx - p.x, vz - p.z) < 38,
      )
      freeMove(sim, 0, 0, 0)
      c.guide = record.guided
      c.park = !record.guided
      sim._clearSpace()
    } else if (record?.guided) {
      if (record.interstate) sim.toggleAuto()
      else beginTour(sim)
    }
    engine.start(sim)
    if (record?.pilot && trialSky === 2) engine.sky.w.wet = 0.86
    $('home').hidden = true
    $('wind').hidden = false
    $('land').hidden = true
    $('badge').innerHTML = shield(meta.id)
    hidden = false
    await Promise.race([
      Promise.allSettled(sim.traffic.map((t) => loadCar(t.model))),
      new Promise((r) => setTimeout(r, 2400)),
    ])
    paint(0)
    if (!engine.warmed)
      await new Promise((resolve) => {
        const current = THREE_LOADING.onLoad
        const done = () => {
          THREE_LOADING.onLoad = current
          resolve()
        }
        THREE_LOADING.onLoad = done
        setTimeout(() => {
          if (THREE_LOADING.onLoad === done) done()
        }, 3200)
      })
    engine.warmed = true
    paint(0.016)
    $('game').hidden = false
    notify(
      record?.pilot
        ? (oldRoads ? 'Original' : 'Pontiac 2K') +
            (record.guided ? ' · Steer to take over' : ' · P to drive') +
            ' · Esc for review'
        : record?.town
          ? record.guided
            ? 'Following mapped streets · steer to take over'
            : 'P to drive · Y for guided drive · Tab for map'
          : record
            ? scout
              ? 'Test drive · P to release · Esc for review'
              : 'Trip restored · P to release parking brake or F for auto drive'
            : sim.car.auto
              ? 'Auto drive active · steer or brake to take over'
              : 'WASD to drive   ·   F for auto drive   ·   C for cameras',
      5300,
    )
    frameStamp = performance.now()
    saveAt = frameStamp + 6500
    held.clear()
  } catch (e) {
    console.error(e)
    notify('Drive could not start. ' + e.message, 7500)
    goHome(false)
  } finally {
    busy = false
    $('loading').hidden = true
  }
}
import { DefaultLoadingManager as THREE_LOADING } from 'three'
function goHome(keep = true) {
  if (keep && sim) save()
  if (sim) model = sim.car.model
  sim = null
  if (scout) {
    Object.assign(opt, scout.opt)
    model = scout.model
    selectRoute(scout.id)
    scout = null
  }
  audio.pause()
  engine?.menu()
  close()
  $('game').hidden = $('wind').hidden = true
  $('land').hidden = $('home').hidden = false
  preview(model)
}
document.addEventListener('input', (e) => {
  const { pass, note } = e.target.dataset
  if (!pass && !note) return
  const record = (stored.review[pass || note] ??= {})
  if (pass) record.ok = e.target.checked
  else record.note = e.target.value
  if ($('pCount')) $('pCount').textContent = count(stored.review)
  if ($('passed'))
    $('passed').textContent =
      checks.filter(([key]) => stored.review[key]?.ok).length + ' of ' + checks.length + ' accepted'
  persist()
})
function action(act) {
  if (busy) return
  if (act === 'pilotEnd') {
    goHome()
    return action('pontiac')
  }
  if (act === 'pontiac') {
    show('pontiac', 'Pontiac road test', trialMenu((stored.review ??= {}), oldRoads, trialSky))
    for (const field of document.querySelectorAll('[data-note]'))
      field.value = stored.review[field.dataset.note]?.note || ''
    return
  }
  if (act.startsWith('pilot-')) {
    const [, i, mode] = act.split('-'),
      [, , s, travel, interstate] = trials[+i]
    oldRoads = $('version').value === 'old'
    trialSky = Number($('trialSky').value)
    if (sim) goHome()
    scout = { opt: { ...opt }, id: meta.id, model, pilot: true, interstate, start: s }
    const hour = [14, 18.5, 15, 23][trialSky]
    Object.assign(opt, {
      hour,
      weather: trialSky === 2 ? 'Light rain' : 'Sunny',
      clock: 0,
      dynamic: false,
      autoLight: true,
      events: false,
      view: 5,
      rate: 1,
      manual: false,
      assist: false,
      density: 0.38,
      arrival: 'Park',
    })
    return drive({
      id: '66modern',
      s,
      x: 7.4,
      clock: hour,
      model,
      from: 0,
      to: byId('66modern').towns.length - 1,
      day: 188,
      pilot: true,
      travel,
      interstate,
      guided: mode === 'guided',
    })
  }
  if (act === 'towns') {
    show('towns', 'Mapped towns', button('pontiac', 'Pontiac · 2K road test', true) + selection())
    return
  }
  if (act.startsWith('manualTown-') || act.startsWith('guidedTown-')) {
    const { city, id } = tours[Number(act.split('-')[1])],
      entry = city.off.find((g) => g[0] === city.path[0])
    if (sim) goHome()
    scout = { opt: { ...opt }, id: meta.id, model }
    Object.assign(opt, {
      hour: 14,
      weather: 'Sunny',
      dynamic: false,
      autoLight: true,
      events: true,
      view: 0,
      rate: 1,
      manual: false,
      assist: false,
      density: 0.48,
    })
    return drive({
      id,
      s: entry[1] - (city.high ? 220 : 74),
      clock: 14,
      model,
      from: 0,
      to: byId(id).towns.length - 1,
      day: 188,
      town: true,
      guided: act.startsWith('guided'),
    })
  }
  if (act === 'review') {
    show(
      'review',
      'Realism review',
      button('pontiac', 'Pontiac · 2K road test') + reviewHTML((stored.review ??= {}), sim && !scout),
    )
    for (const field of document.querySelectorAll('[data-note]'))
      field.value = stored.review[field.dataset.note]?.note || ''
    return
  }
  if (act.startsWith('scout-')) {
    const [, , id, s, clock, , x] = checks[Number(act.slice(6))]
    if (sim) goHome()
    scout = { opt: { ...opt }, id: meta.id, model }
    Object.assign(opt, {
      hour: clock,
      weather: 'Sunny',
      dynamic: false,
      autoLight: true,
      events: true,
      peds: 0.5,
      view: 0,
      density: 0.68,
      rate: 1,
      manual: false,
      assist: false,
    })
    return drive({ id, s, clock, x, model: 0, from: 0, to: byId(id).towns.length - 1, day: 188 })
  }
  if (act.startsWith('route-')) return selectRoute(act.slice(6))
  if (act.startsWith('resume-')) return drive(stored[act.slice(7)])
  if (act.startsWith('set-')) return settings(act.slice(4))
  if (act.startsWith('car-')) {
    let i = +act.slice(4)
    if (sim)
      engine
        .swap(i)
        .then((ok) => {
          if (ok) {
            model = i
            close()
            save()
            notify(carName(i))
          } else notify('Park at a service stop first')
        })
        .catch((e) => notify(e.message))
    else {
      preview(i)
      close()
    }
    return
  }
  const c = sim?.car
  switch (act) {
    case 'plan':
      plan()
      break
    case 'cars':
      cars()
      break
    case 'prevCar':
      preview(model - 1)
      break
    case 'nextCar':
      preview(model + 1)
      break
    case 'drive':
    case 'replace':
      drive()
      break
    case 'full':
      ;(document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      ).catch(() => notify('Fullscreen unavailable'))
      break
    case 'trips':
      tripList()
      break
    case 'radio':
      show('radio', 'Personal radio')
      break
    case 'controls':
      controls()
      break
    case 'settings':
      settings()
      break
    case 'cameraMenu':
      settings('Camera')
      break
    case 'weather':
      settings('Weather')
      break
    case 'reset':
      Object.assign(opt, defaultOptions, { end: sim?.end ?? Infinity })
      engine.resize()
      if (sim) {
        clock = 14
        homeZone = zone(sim.road.gps(c.s))
      }
      settings()
      break
    case 'credits':
      credits()
      break
    case 'close':
      close()
      break
    case 'pause':
      pause()
      break
    case 'home':
      goHome()
      break
    case 'save':
      save(true)
      break
    case 'service':
      service()
      break
    case 'fuel':
      if (sim.refuel()) {
        close()
        notify(c.fuel === 1 ? 'Tank filled' : 'Roadside reserve added')
      } else notify('Come to a stop first')
      break
    case 'request': {
      const was = sim.stopTarget != null,
        stopping = sim.requestStop()
      close()
      notify(
        stopping
          ? 'Auto drive · stopping in ' + miles(sim.stopTarget - c.s)
          : was
            ? 'Stop canceled'
            : 'No suitable stop ahead',
      )
      break
    }
    case 'map':
      map()
      break
    case 'camera':
      cycle()
      break
    case 'auto':
      notify(sim.toggleAuto() ? 'Auto drive engaged' : 'Manual driving')
      break
    case 'extend':
      to = meta.towns.length - 1
      opt.end = sim.road.length
      sim.arrived = false
      c.park = false
      modal = ''
      close()
      break
  }
}
$('streets').addEventListener('click', () => {
  large = !large
})
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-do]')
  if (a) {
    a.blur()
    action(a.dataset.do)
  } else if (e.target === $('overlay')) close()
})
const keyMap = {
  KeyF: 'auto',
  KeyC: 'camera',
  KeyM: 'radio',
  KeyT: 'map',
  KeyG: 'service',
  Slash: 'controls',
}
addEventListener('keydown', (e) => {
  if (busy) return
  if (e.code === 'Escape') {
    e.preventDefault()
    if (modal) close()
    else if (sim) pause()
    return
  }
  if (modal || e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input,select,textarea')) return
  if (!sim) {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      const k = order.indexOf(meta.id.startsWith('66') ? '66' : meta.id)
      selectRoute(order[(k + (e.code === 'ArrowLeft' ? 6 : 1)) % 7])
    } else if (e.code === 'Enter' && !e.target.closest('button')) drive()
    return
  }
  if (e.target.closest('button') && e.code === 'Enter') return
  e.preventDefault()
  held.add(e.code)
  if (e.repeat) return
  const c = sim.car
  if (keyMap[e.code]) return action(keyMap[e.code])
  if (/^Digit[1-4]$/.test(e.code)) {
    opt.view = +e.code.slice(-1) - 1
    notify(views[opt.view])
    return
  }
  switch (e.code) {
    case 'Tab':
      large = !large
      break
    case 'KeyY':
      if (c.guide) {
        c.guide = false
        notify('Manual driving')
      } else notify(beginTour(sim) ? 'Following mapped streets' : 'Use Mapped towns to start a guided drive')
      break
    case 'KeyK':
      notify(sim.toggleCruise() ? 'Cruise at ' + Math.round(c.cruiseSpeed / 0.44704) + ' mph' : 'Cruise off')
      break
    case 'KeyP':
      c.park = !c.park
      notify(c.park ? 'Parking brake engaged' : 'Parking brake released')
      break
    case 'KeyQ':
    case 'KeyE':
      sim.shift(e.code === 'KeyE' ? 1 : -1)
      notify(c.gear < 0 ? 'Reverse' : 'Drive · ' + c.gear)
      break
    case 'KeyV':
    case 'KeyZ':
    case 'KeyX': {
      let v = { KeyZ: -1, KeyX: 1, KeyV: 2 }[e.code]
      c.signal = c.signal === v ? 0 : v
      break
    }
    case 'KeyL':
      opt.autoLight = false
      c.lights = (c.lights + 1) % 3
      notify(['Headlights off', 'Low beams', 'High beams'][c.lights])
      break
    case 'KeyJ':
      opt.wipers = (opt.wipers + 1) % 3
      notify(['Wipers off', 'Wipers on', 'Fast wipers'][opt.wipers])
      break
    case 'KeyB':
      if (c.model >= 7) c.emergency = !c.emergency
      else notify('Emergency vehicles only')
      break
    case 'KeyN':
      radio.toggle()
      break
    case 'BracketLeft':
      radio.prev()
      break
    case 'BracketRight':
      radio.next()
      break
    case 'KeyR':
      sim.recover()
      notify('Back in lane')
      break
    case 'KeyU':
      hidden = !hidden
      $('game').hidden = hidden
      break
  }
})
addEventListener('keyup', (e) => held.delete(e.code))
addEventListener('blur', () => {
  held.clear()
  mouseX = 0
  if (engine) engine.drag = false
})
$('screen').onpointerdown = (e) => {
  if (sim && !modal) {
    engine.drag = true
    engine.mouseStart = e.clientX
    $('screen').setPointerCapture(e.pointerId)
  }
}
$('screen').onpointermove = (e) => {
  if (!sim || !engine.drag) return
  if (opt.mouse && opt.view !== 12) mouseX = clamp((e.clientX - engine.mouseStart) / 170, -1, 1)
  else engine.look(e.movementX, e.movementY)
}
$('screen').onlostpointercapture = () => {
  if (engine) engine.drag = false
  mouseX = 0
}
$('screen').onwheel = (e) => {
  if (sim && opt.view === 12) engine.orbitZoom = clamp(engine.orbitZoom * Math.exp(e.deltaY * 0.001), 0.4, 4)
}
let padA = false,
  padY = false
function input() {
  const down = (a, b) => +(held.has(a) || held.has(b)),
    pad = navigator.getGamepads?.()?.[0]
  const pressed = (i) => pad?.buttons[i]?.value || 0
  if (!padA && pressed(0)) action('auto')
  if (!padY && pressed(3)) cycle()
  padA = !!pressed(0)
  padY = !!pressed(3)
  const axis = pad?.axes[0] || 0
  return {
    gas: Math.max(pressed(7), down('KeyW', 'ArrowUp')),
    brake: Math.max(pressed(6), down('KeyS', 'ArrowDown')),
    steer: clamp(
      down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + mouseX + (Math.abs(axis) > 0.12 ? axis : 0),
      -1,
      1,
    ),
    handbrake: held.has('Space') || pressed(1) > 0.5,
  }
}
function updateHud(reg, w) {
  const { car: c, road } = sim,
    s = c.s,
    next = road.towns.find((t) => t[0] > s + 80 && t[0] <= sim.end + 2) || meta.towns[to]
  const special = road.parkRoad && s > road.parkRoad[0] && s < road.parkRoad[1]
  $('position').textContent = special ? 'Yellowstone park roads' : reg.structure?.[3] || place(reg.town)
  $('distance').textContent =
    (reg.structure ? reg.structure[2] + ' · ' : '') + next[1] + ' in ' + miles(Math.max(0, next[0] - s))
  $('outside').textContent = w.name + '  ·  ' + fmtClock(opt.hour)
  const height = c.free ? road.city(c.free.m).pivot(c.free).y : road.terrain(s)
  const slope = Math.round(1000 * reg.grade) / 10
  $('outside').textContent +=
    ' · ' +
    Math.round(height / 0.3048).toLocaleString('en-US') +
    ' ft · ' +
    (slope > 0.05 ? '+' : '') +
    slope.toFixed(1) +
    '%'
  $('mph').textContent = Math.round(Math.abs(c.v) / 0.44704)
  $('gear').textContent = c.park ? 'P' : c.gear < 0 ? 'R' : (opt.manual ? 'M' : 'D') + c.gear
  $('limit').lastChild.textContent = reg.limit
  $('fuel').value = c.fuel
  $('odometer').textContent = (c.odo / MILE).toFixed(1) + ' mi'
  $('lamps').textContent = [
    c.lights === 2 ? 'HIGH' : c.lights ? 'LIGHTS' : '',
    c.signal && sim.time % 0.84 < 0.48 ? (c.signal === 2 ? '◀ ▶' : c.signal === 1 ? '▶' : '◀') : '',
    c.emergency ? 'SIREN' : '',
    c.cruise ? 'CRUISE' : '',
    c.brake ? 'BRAKE' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  $('view').textContent = views[opt.view]
  $('fsd').classList.toggle('on', c.auto)
  $('fsd').setAttribute('aria-pressed', c.auto)
  $('onAir').hidden = !radio.playing
  $('onAir').textContent = '♫  ' + radio.title
  $('progress').firstChild.style.width =
    100 * clamp((s - meta.towns[from][0]) / Math.max(1, sim.end - meta.towns[from][0])) + '%'
  const fuel = road.services.find((o) => o.s >= s - 45)
  let msg = c.park
    ? 'Parked · P to release'
    : c.fuel === 0
      ? 'Out of fuel · G for help'
      : c.auto
        ? 'Auto  ·  ' + sim.status
        : ''
  const junction = road.junctions.find(
    ([m, , type]) =>
      m > s + 3 && m < s + 230 && ['turn', 'roundabout', 'fork', 'exit', 'merge'].includes(type),
  )
  if (junction) {
    const [at, exit, kind, , name] = junction
    const turn = road.point(at + 40).a - road.point(at - 40).a
    const action =
      kind === 'turn'
        ? turn < 0
          ? 'Left'
          : 'Right'
        : kind === 'exit'
          ? 'Exit ' + exit
          : kind[0].toUpperCase() + kind.slice(1)
    $('distance').textContent =
      action + (name ? ' · ' + name.slice(0, 22) : '') + ' · ' + Math.round((at - s) * 3.28084) + ' ft'
  }
  if (sim.stopTarget != null) msg = 'Service stop · ' + miles(Math.max(0, sim.stopTarget - s))
  else if (fuel && fuel.s - s < 260)
    msg =
      Math.abs(s - fuel.s) <= 55 ? 'G  ·  Stop for fuel' : 'Fuel in ' + Math.ceil((fuel.s - s) * 3.28) + ' ft'
  const h = road.hub(s, 175)
  streetMap($('streets'), sim, h && s > h.entry - (h.high ? 55 : 36) && s < h.end + 15 ? h : null)
  if (h && s < h.end) {
    const off = c.x > reg.edge + 1.6
    if (off) {
      $('limit').lastChild.textContent = 25
      msg = 'Town streets  ·  R returns to highway'
    }
    $('distance').textContent = off
      ? 'Local streets · west ↑'
      : h.name +
        ' ↗  ' +
        (s < h.entry ? Math.round((h.entry - s) * 3.28) + ' ft' : h.high ? 'Exit ramp' : 'Local streets')
  }
  const area = road.city(c.free?.m ?? s)
  const through = scout?.interstate && !c.free && !c.guide
  if (area && (!through || large)) {
    const [title, hint] = navigate($('streets'), sim, area, large)
    $('position').textContent = title
    $('distance').textContent = hint
    if (c.free) $('limit').lastChild.textContent = area.edges[c.free.edge].kind === 2 ? 35 : 25
    msg = c.park
      ? 'P · Drive   /   Tab · Map'
      : c.guide
        ? 'Guided drive · steer to take over'
        : c.free
          ? 'Tab · Map   /   R · Recover'
          : 'Mapped town · Tab for map'
  } else $('streets').classList.remove('largeMap')
  if (scout?.pilot) {
    const progress = scout.interstate ? (s - scout.start) / (sim.end - scout.start) : c.odo / (10 * MILE)
    $('progress').firstChild.style.width = 100 * clamp(progress) + '%'
    if (!area || through) {
      $('position').textContent = 'I-55 South · Pontiac'
      const ramp = s < 152210 ? [201, 152210] : s < 158490 ? [197, 158490] : null
      $('distance').textContent = ramp
        ? 'Exit ' + ramp[0] + ' in ' + miles(ramp[1] - s)
        : miles(Math.max(0, sim.end - s)) + ' to finish'
      if (through && c.auto) msg = 'I-55 · Steer to take over'
    }
    if (c.park) msg = 'P · Drive   /   Esc · Compare'
  }
  $('status').textContent = (opt.rate > 1 ? opt.rate + '×  ' : '') + msg
}
function paint(dt) {
  const { car, road } = sim
  const hr = clock + (opt.clock ? zone(road.gps(car.s)) - homeZone : 0)
  opt.hour = ((hr % 24) + 24) % 24
  const { region, w } = engine.draw(dt, { hour: opt.hour, day: day + Math.floor(hr / 24) })
  audio.update(car, w, opt.volume, held.has('KeyH'))
  if (performance.now() - hudStamp > 100 || dt === 0) {
    updateHud(region, w)
    hudStamp = performance.now()
  }
}
function frame(stamp) {
  if (sim && !busy && !modal && !document.hidden) {
    try {
      const realDt = clamp((stamp - frameStamp) / 1000, 0, 0.25)
      engine.adapt(realDt)
      const dt = realDt * opt.rate
      sim.step(dt, input())
      clock += (dt * opt.clock) / 3600
      paint(dt)
      if (stamp > saveAt) {
        save()
        saveAt = stamp + 10000
      }
      if (sim.impacts !== lastImpact) {
        lastImpact = sim.impacts
        notify('Contact · R to recover', 1500)
      }
      if (sim.arrived) {
        save()
        if (scout?.pilot) {
          show(
            'arrived',
            'Pontiac test complete',
            '<p>' +
              miles(sim.car.odo) +
              ' driven · ' +
              (oldRoads ? 'Original' : '2K roads') +
              '</p><div class="tools">' +
              button('pilotEnd', 'Compare roads & review', true) +
              button('home', 'End test') +
              '</div>',
          )
        } else
          show(
            'arrived',
            'Destination reached',
            '<h3>' +
              place(meta.towns[to]) +
              '</h3><p>' +
              miles(sim.car.odo) +
              ' driven · ' +
              Math.floor(sim.time / 3600) +
              ' hr ' +
              Math.floor((sim.time / 60) % 60) +
              ' min of driving</p><div class="tools">' +
              button('home', 'Back to highways', true) +
              (to < meta.towns.length - 1 ? button('extend', 'Continue west') : '') +
              '</div>',
          )
      }
    } catch (e) {
      console.error(e)
      show(
        'error',
        'Drive paused',
        '<p id="err"></p>' + button('home', scout ? 'End test drive' : 'Save and exit'),
      )
      $('err').textContent = e.message
    }
  }
  frameStamp = stamp
  requestAnimationFrame(frame)
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && sim && !busy) {
    save()
    if (!modal) pause()
  }
})
addEventListener('pagehide', () => {
  if (sim) save()
})
try {
  engine = new Engine($('screen'), $('wind'))
} catch (e) {
  console.error(e)
  notify('WebGL 2 could not start. Enable Chrome graphics acceleration.', 16000)
}
selectRoute('66')
preview(0)
requestAnimationFrame(frame)

if (new URLSearchParams(location.search).has('pontiac')) db.then(() => action('pontiac'))
