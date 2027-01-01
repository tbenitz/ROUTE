import { enterStreet, freeMove, along } from './network.js'
import { eventsNear } from './maintenance.js'
import { surface, townTraffic } from './towns.js'
// ROUTE vehicle and traffic simulation. Local road coordinates in metres, SI
// forces, positive x and steering to the driver's right. All specs are estimates
// for gameplay, independent of any manufacturer's specifications.
const G = 9.80665,
  MPH = 0.44704,
  LANE = 3.7
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const approach = (a, b, step) => a + clamp(b - a, -step, step)
const mix = (a, b, k) => a + (b - a) * k
const laneX = (r, lane) => r.median + LANE * (clamp(lane, 0, r.lanes - 1) + 0.5)
const edge = (r) => r.median + r.lanes * LANE
const nearest = (r, x) => clamp(Math.floor((Math.abs(x) - r.median) / LANE), 0, r.lanes - 1)
const hash = (i) => {
  const h = Math.sin(i * 113.457 + 9.21) * 45463.672
  return h - Math.floor(h)
}
const wheels = () => Array.from({ length: 4 }, () => ({ compression: 0, load: 0, spin: 0, slip: 0 }))

// Length, width, height, wheelbase, tyre radius, mass, hp, peak torque, mph,
// CdA, centre of mass height, tyre mu, max brake (m/s²), lock (degrees),
// suspension travel, rolling resistance, tank litres, final drive, shift RPM.
function vehicle(
  name,
  model,
  length,
  width,
  height,
  wheelbase,
  radius,
  mass,
  power,
  torque,
  top,
  drag,
  cg,
  mu,
  braking,
  lock,
  travel,
  rolling,
  tank,
  finalDrive,
  redline,
  ratios,
) {
  return {
    name,
    model,
    length,
    width,
    height,
    wheelbase,
    radius,
    mass,
    power,
    torque,
    top,
    drag,
    cg,
    mu,
    braking,
    lock: (lock * Math.PI) / 180,
    travel,
    rolling,
    tank,
    finalDrive,
    redline,
    ratios,
  }
}
const petrol = [4.18, 2.53, 1.71, 1.25, 0.96, 0.76],
  diesel = [4.52, 2.63, 1.68, 1.18, 0.88, 0.69]
export const VEHICLES = [
  vehicle(
    'Red sports car',
    'red-sports-car',
    4.5,
    1.94,
    1.3,
    2.65,
    0.335,
    1490,
    432,
    516,
    178,
    0.61,
    0.46,
    1.14,
    10.4,
    31,
    0.135,
    0.011,
    65,
    3.62,
    7150,
    [3.82, 2.33, 1.65, 1.29, 1.05, 0.84, 0.67],
  ),
  vehicle(
    'Silver sedan',
    'silver-sedan-car',
    4.72,
    1.88,
    1.49,
    2.8,
    0.32,
    1570,
    202,
    259,
    132,
    0.64,
    0.55,
    0.97,
    8.8,
    35,
    0.19,
    0.0115,
    57,
    3.49,
    6330,
    petrol,
  ),
  vehicle(
    'Black SUV',
    'black-suv',
    4.86,
    1.97,
    1.84,
    2.87,
    0.37,
    2180,
    275,
    366,
    124,
    0.91,
    0.73,
    0.9,
    8,
    36,
    0.24,
    0.013,
    74,
    3.65,
    6120,
    petrol,
  ),
  vehicle(
    'Compact pickup',
    'compact-pickup-truck',
    4.93,
    1.94,
    1.95,
    3.05,
    0.37,
    1990,
    234,
    382,
    116,
    1.07,
    0.76,
    0.88,
    7.8,
    34,
    0.26,
    0.014,
    78,
    3.73,
    5300,
    diesel,
  ),
  vehicle(
    'White delivery van',
    'white-delivery-van',
    5.5,
    2.05,
    2.49,
    3.36,
    0.365,
    3060,
    208,
    458,
    103,
    1.39,
    0.86,
    0.86,
    7.15,
    38,
    0.25,
    0.015,
    91,
    3.91,
    4330,
    diesel,
  ),
  vehicle(
    'City transit bus',
    'city-transit-bus',
    10.7,
    2.54,
    3.27,
    5.47,
    0.49,
    12550,
    344,
    1470,
    76,
    5.25,
    1.15,
    0.81,
    5.35,
    43,
    0.275,
    0.009,
    378,
    4.86,
    2310,
    [3.49, 1.86, 1.41, 1, 0.75, 0.64],
  ),
  vehicle(
    'Black city taxi',
    'black-city-taxi',
    4.8,
    1.92,
    1.83,
    2.93,
    0.35,
    1940,
    182,
    325,
    109,
    0.99,
    0.71,
    0.91,
    7.65,
    43,
    0.21,
    0.013,
    68,
    3.56,
    5150,
    petrol,
  ),
  vehicle(
    'Box ambulance',
    'box-ambulance-truck',
    6.33,
    2.42,
    2.93,
    3.95,
    0.41,
    5280,
    311,
    681,
    96,
    2.34,
    0.99,
    0.82,
    6.15,
    35,
    0.255,
    0.014,
    142,
    4.12,
    4030,
    diesel,
  ),
  vehicle(
    'Police cruiser',
    'black-and-white-police-car',
    4.99,
    1.95,
    1.59,
    3,
    0.34,
    1860,
    365,
    462,
    155,
    0.75,
    0.58,
    1.04,
    9.35,
    33,
    0.18,
    0.012,
    72,
    3.43,
    6450,
    petrol,
  ),
]
export const DEFAULTS = {
  target: 70,
  obey: true,
  gap: 2,
  passing: true,
  keepRight: true,
  personality: 'Normal',
  accel: 2.1,
  decel: 2.6,
  response: 1,
  autoRest: false,
  autoFuel: true,
  arrival: 'Park',
  assist: true,
  brakeAssist: true,
  sensitivity: 1,
  manual: false,
  density: 0.55,
  events: true,
  grip: 1,
  hour: 12,
  end: Infinity,
}
// speed preference, following-time factor, acceleration factor, lateral comfort
const styles = {
  Relaxed: [0.87, 1.22, 0.71, 1.65],
  Conservative: [0.92, 1.35, 0.78, 1.8],
  Normal: [1, 1, 1, 2.45],
  Efficient: [0.95, 1.1, 0.66, 2.1],
  Sport: [1, 0.82, 1.4, 3.6],
}

function firstAfter(list, s) {
  let lo = 0,
    hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list[mid].s < s) lo = mid + 1
    else hi = mid
  }
  return lo
}
function baseCar(model, s, x, lane, dir = 1) {
  return {
    model,
    s,
    x,
    v: 0,
    lane,
    dir,
    yaw: dir > 0 ? 0 : Math.PI,
    steer: 0,
    roll: 0,
    pitch: 0,
    spin: 0,
    brake: false,
    signal: 0,
    lights: 0,
    emergency: false,
    gear: 1,
    changeAt: 0,
    cleared: -1,
    dwell: 0,
  }
}

export class Sim {
  constructor(road, settings = {}, modelIndex = 0, startMeters = 0) {
    for (const k in DEFAULTS) if (settings[k] == null) settings[k] = DEFAULTS[k]
    this.road = road
    this.settings = settings
    const s = clamp(startMeters, 0, road.length),
      r = road.at(s)
    this.car = {
      ...baseCar(modelIndex, s, laneX(r, r.lanes - 1), r.lanes - 1),
      rpm: 750,
      fuel: 1,
      auto: false,
      cruise: false,
      park: false,
      odo: 0,
      wheels: wheels(),
      throttle: 0,
      slip: 0,
      ax: 0,
      ay: 0,
      shiftTime: 0,
    }
    this.local = []
    this.traffic = []
    this.events = []
    this.time = 0
    this.arrived = false
    this.impacts = 0
    this.status = 'Manual'
    this.stopTarget = null
    this.stopReason = ''
    this.serviceTimer = 0
    this._stops = road.stops || []
    this._services = this._stops.filter((t) => t.type === 'service')
    // The routed maneuvers name the chosen branch. Infer missing turn side
    // from signed curvature on the incoming and outgoing portions of the road.
    this._maneuvers = []
    for (const [at, exit, kind] of road.junctions || []) {
      if (!['turn', 'exit', 'merge', 'fork'].includes(kind)) continue
      let angle = 0
      for (let d = -40; d <= 40; d += 10) angle += this._at(at + d).curve * 10
      if (kind === 'turn' && Math.abs(angle) < 0.18) continue
      const side = kind === 'merge' || kind === 'exit' ? 1 : angle < 0 ? -1 : 1
      this._maneuvers.push({ s: at, kind, side, exit, signal: kind === 'merge' ? -1 : side })
    }
    this._restFrom = s
    this._seed = Math.floor(s * 1.89) + 52349
    this._steered = -10
    this._nextPlan = 0
    this._nextSpawn = 0
    this._eventsNear()
    this._placeInOpenLane()
    this._spawn(true)
  }
  get end() {
    return Math.min(this.settings.end || Infinity, this.road.length)
  }
  _at(s) {
    return this.road.at(clamp(s, 0, this.road.length))
  }
  _rand() {
    return (this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  _serviceAt(s, range) {
    const t = this._services[firstAfter(this._services, s - range)]
    return !!t && Math.abs(t.s - s) <= range
  }
  canService() {
    const { s, v } = this.car
    const h = this.road.hub?.(s)
    if (h?.services && Math.abs(s - h.m + 40) < 29 && Math.abs(this.car.x - h.front) < 8)
      return Math.abs(v) < 0.7
    return Math.abs(v) < 0.7 && (s < 55 || s >= this.end - 55 || this._serviceAt(s, 55))
  }
  refuel() {
    if (this.canService()) {
      this.car.fuel = 1
      this._restFrom = this.car.s
      return true
    }
    if (Math.abs(this.car.v) < 0.7 && this.car.fuel < 0.01) {
      this.car.fuel = 0.16
      return true
    }
    return false
  }
  setVehicle(index) {
    if (!VEHICLES[index] || !this.canService()) return false
    Object.assign(this.car, {
      model: index,
      v: 0,
      gear: 1,
      rpm: 750,
      wheels: wheels(),
      fuel: 1,
      roll: 0,
      yaw: 0,
      pitch: 0,
      emergency: false,
      shiftTime: 0,
      ax: 0,
      ay: 0,
      steer: 0,
    })
    this._clearSpace()
    this._nextPlan = 0
    return true
  }
  _clearSpace() {
    const c = this.car
    this.traffic = this.traffic.filter((v) => Math.abs(v.s - c.s) > 18 || Math.abs(v.x - c.x) > 3.2)
  }
  _placeInOpenLane() {
    const c = this.car,
      r = this._at(c.s)
    const closed = this.events.some((e) => e.closed && e.s < c.s + 155 && e.s + e.length + 24 > c.s)
    c.lane = closed ? 0 : r.lanes - 1
    c.x = laneX(r, c.lane)
  }
  recover() {
    this.car.free = null
    this.car.guide = false
    const c = this.car
    this._placeInOpenLane()
    Object.assign(c, {
      v: 0,
      yaw: 0,
      steer: 0,
      gear: 1,
      park: false,
      cruise: false,
      ax: 0,
      ay: 0,
      roll: 0,
      pitch: 0,
      signal: 0,
      shiftTime: 0,
    })
    this._clearSpace()
    this._nextPlan = 0
    this._steered = -10
  }
  _manual() {
    const c = this.car
    if (c.auto) c.signal = 0
    c.turning = false
    c.auto = c.cruise = false
    this.stopTarget = null
    this.serviceTimer = 0
    this.stopReason = ''
    this.status = 'Manual'
  }
  toggleAuto() {
    this.car.guide = false
    if (this.car.x > edge(this._at(this.car.s)) + 1) this.recover()
    const c = this.car
    if (c.auto) {
      this._manual()
      return false
    }
    if (c.s >= this.end - 0.1) return false
    const r = this._at(c.s)
    c.lane = nearest(r, c.x)
    c.auto = true
    c.cruise = c.park = false
    if (c.v > -0.4) c.gear = Math.max(1, c.gear)
    this.arrived = false
    this._nextPlan = 0
    this.status = 'Following route'
    return true
  }
  toggleCruise() {
    const c = this.car
    if (c.cruise) {
      c.cruise = false
      return false
    }
    this._manual()
    if (c.gear < 0 || c.park) return false
    c.cruise = true
    c.cruiseSpeed = c.v > 3 ? c.v : this.settings.target * MPH
    this._nextPlan = 0
    return true
  }
  shift(direction) {
    const c = this.car,
      m = VEHICLES[c.model]
    this._manual()
    if (Math.abs(c.v) < 0.5 && c.gear <= 1) {
      c.gear = direction > 0 ? 1 : -1
      c.v = 0
    } else if (this.settings.manual && c.gear > 0) {
      c.gear = clamp(c.gear + Math.sign(direction), 1, m.ratios.length)
      c.shiftTime = 0.15
    }
    return c.gear
  }
  _schedule(reason) {
    const c = this.car
    const st = this._services[firstAfter(this._services, c.s + Math.max(30, (c.v * c.v) / 4 + 40))]
    if (!st || st.s > this.end - 35) return false
    this.stopTarget = st.s
    this.stopReason = reason
    return true
  }
  requestStop() {
    if (this.stopTarget != null) {
      this.stopTarget = null
      this.stopReason = ''
      this.serviceTimer = 0
      return false
    }
    if (!this._schedule('requested')) return false
    if (!this.car.auto) this.toggleAuto()
    return true
  }
  lightPhase(stop) {
    return (this.time + hash(stop.s + 11) * 44) % 44
  }
  light(stop) {
    if (stop.type === 'stop' || (this.settings.events && hash(stop.s) < 0.025)) return 'stop'
    const phase = this.lightPhase(stop)
    return phase < 25 ? 'green' : phase < 28 ? 'amber' : 'red'
  }
  // A decision to proceed on amber is latched through the junction. A parked
  // car at the stop line instead has to wait for a legal departure.
  _junction(c) {
    const dir = c.dir,
      stops = this._stops
    let i = firstAfter(stops, c.s)
    if (dir < 0) i--
    while (stops[i]) {
      const t = stops[i],
        ahead = (t.s - c.s) * dir
      if (ahead > 460) break
      if (t.type !== 'service' && t.s !== c.cleared) {
        const d = ahead - VEHICLES[c.model].length / 2 - 8.3,
          state = this.light(t)
        const speed = Math.abs(c.v)
        if (d < -0.7 || (state === 'amber' && d < (speed * speed) / 6 + speed * 0.35 && speed > 2)) {
          c.cleared = t.s
          c.dwell = 0
        } else if (state !== 'green') {
          if (state === 'stop' && d < 1.4 && speed < 0.36) {
            if (!c.dwell) c.dwell = this.time + 1.4
            if (this.time >= c.dwell) {
              c.cleared = t.s
              c.dwell = 0
              i += dir
              continue
            }
          }
          return { d, state }
        } else if (d < 0.9 && speed > 1) c.cleared = t.s
      }
      i += dir
    }
    return null
  }
  _eventsNear() {
    const s = this.car.s,
      enabled = this.settings.events,
      key = Math.floor(s / 120)
    if (this._eventKey === key && this._enabled === enabled) return
    this._eventKey = key
    this._enabled = enabled
    this.events.length = 0
    if (enabled) this.events.push(...eventsNear(this.road, s))
    this.traffic = this.traffic.filter((v) => !v.broken || this.events.some((e) => e.s === v.s))
    for (const e of this.events)
      if (e.type !== 'work' && !this.traffic.some((t) => t.broken && t.s === e.s)) {
        this.traffic.push({
          ...baseCar(e.type === 'radar' ? 8 : 3, e.s, e.x, 1),
          radar: e.type === 'radar',
          broken: true,
          signal: e.type === 'radar' ? 0 : 2,
        })
      }
  }
  _spawn(initial = false) {
    const c = this.car,
      o = this.settings,
      r = this._at(c.s)
    const day = o.hour < 5 || o.hour >= 22 ? 0.54 : o.hour < 7 || o.hour >= 19 ? 0.77 : 1
    const n = Math.ceil((14 + 13 * r.urban + 3 * r.lanes) * o.density * day)
    this.traffic = this.traffic.filter(
      (t) =>
        t.broken || (n > 0 && t.s > c.s - 430 && t.s < c.s + 680 && t.s > -3 && t.s < this.road.length + 5),
    )
    let count = n - this.traffic.length
    for (let i = 0; count > 0 && i < (initial ? 100 : 9); i++) {
      const behind = c.s > 310 && this._rand() < 0.31
      const s =
        c.s +
        (behind ? -1 : 1) *
          (initial
            ? 42 + this._rand() * (behind ? 260 : 492)
            : behind
              ? 285 + this._rand() * 120
              : 493 + this._rand() * 145)
      if (s < 0 || s > this.road.length) continue
      const info = this._at(s),
        dir = behind ? 1 : this._rand() < 0.57 ? -1 : 1
      const lane = info.lanes === 1 || this._rand() < 0.34 ? 0 : info.lanes - 1
      const x = dir * laneX(info, lane)
      if (this.traffic.some((t) => Math.abs(t.x - x) < 3 && Math.abs(t.s - s) < 49)) continue
      if (dir > 0 && this.events.some((e) => e.closed && s > e.s - 160 && s < e.s + e.length + 15)) continue
      const p = this._rand()
      const model =
        p < 0.13
          ? 0
          : p < 0.38
            ? 1
            : p < 0.57
              ? 2
              : p < 0.75
                ? 3
                : p < 0.86
                  ? 4
                  : p < 0.9
                    ? 5
                    : p < 0.96
                      ? 6
                      : p < 0.98
                        ? 7
                        : 8
      const t = baseCar(model, s, x, lane, dir)
      const emergency = (t.emergency = o.events && model >= 7 && this._rand() < 0.42)
      t.factor = emergency ? 1.18 : o.events && this._rand() < 0.066 ? 0.65 : 0.86 + this._rand() * 0.23
      t.gap = 1.45 + this._rand() * 0.85
      t.dest = s + dir * (600 + this._rand() * 4100)
      t.v = dir * Math.min(info.limit * t.factor, VEHICLES[model].top * 0.9) * MPH
      // A driver joining the simulation behind a parked or slow car must have
      // enough room to brake on this surface, even during a hill start.
      if (behind && Math.abs(x - c.x) < 2.8) {
        const distance = Math.max(0, c.s - s - 18)
        t.v = Math.min(t.v, Math.max(0, c.v) + Math.sqrt(3.5 * o.grip * distance))
      }
      t.acc = 0
      t.to = x
      t.stoppedUntil = 0
      if (this._junction(t)?.d < 65) t.v = 0
      this.traffic.push(t)
      count--
      if (!initial && i > 2) break
    }
    // A vehicle parked just downstream of a rest area will merge when safe.
    if (o.events && n > 0) {
      const st = this._services[firstAfter(this._services, c.s + 290)]
      if (
        st &&
        st.s - c.s < 540 &&
        this._parkedAt !== st.s &&
        this._visitorAt !== st.s &&
        hash(st.s) < 0.53 &&
        st.s + 65 < this.road.length
      ) {
        this._parkedAt = st.s
        const r = this._at(st.s + 24)
        const t = baseCar(4, st.s + 24, edge(r) + 1.7, r.lanes - 1)
        Object.assign(t, {
          factor: 0.97,
          acc: 0,
          gap: 1.95,
          to: t.x,
          stoppedUntil: this.time + 8,
          dest: t.s + 1400,
          merging: true,
        })
        this.traffic.push(t)
      }
    }
  }
  // Evaluate front and rear gaps in a candidate lane. A signalling vehicle
  // reserves space in its intended lane before physically entering it.
  _sense(c, x, includeSignals = true) {
    const dir = c.dir,
      m = VEHICLES[c.model]
    let front = Infinity,
      speed = 0,
      rear = Infinity,
      closing = 0,
      emergency = false
    for (let i = -1; i < this.traffic.length; i++) {
      const t = i === -1 ? this.car : this.traffic[i]
      if (t === c) continue
      const dx = (x - t.x) * t.dir
      const delta = (t.s - c.s) * dir,
        extent = (m.length + VEHICLES[t.model].length) * 0.5
      if (Math.abs(dx) > (m.width + VEHICLES[t.model].width) * 0.5 + 0.26) {
        if (!(
          includeSignals &&
          !t.merging &&
          !t.turning &&
          t.signal !== 2 &&
          t.signal * dx > 0 &&
          Math.abs(dx) < 4.1
        ))
          continue
        // Do not stop abreast of a driver waiting to merge. The first car
        // clears their blind spot, then the next one leaves a zipper gap.
        if (t.waitingForGap && delta < extent + 2.6) continue
      }
      if (delta >= 0) {
        if (delta - extent < front) {
          front = delta - extent
          speed = t.v * dir
        }
      } else if (-delta - extent < rear) {
        rear = -delta - extent
        closing = t.v * dir - Math.abs(c.v)
        emergency = t.emergency
      }
    }
    return { front, speed, rear, closing, emergency }
  }
  _safe(c, g) {
    // Zipper merging from a queue must remain feasible at walking pace.
    const v = Math.abs(c.v),
      room = clamp(2.15 + v, 2.15, 10)
    return (
      g.front > Math.max(room, v * 0.95, (v - g.speed) * 3 + room) &&
      g.rear > Math.max(room, v * 0.65, g.closing * 3 + room)
    )
  }
  _lanes(c, r, desired, service = false, hint = 0) {
    const o = this.settings,
      isPlayer = c === this.car,
      dir = c.dir,
      v = Math.abs(c.v)
    const outer = r.lanes - 1
    c.lane = clamp(c.lane, 0, outer)
    const current = dir * laneX(r, c.lane),
      g = this._sense(c, current)
    let blocked = Infinity,
      slow = Infinity
    for (const e of this.events) {
      const d = (e.s - c.s) * dir
      if (d < -e.length - 26 || d > 370) continue
      if (e.type === 'work') {
        slow = Math.min(slow, d)
        if (dir > 0 && e.closed) blocked = Math.min(blocked, d)
      }
    }
    // Merge before the lane physically ends, including the end of a divided segment.
    if (outer > 0) {
      let lo = 0
      for (let hi = 36; hi <= 250; hi += 70) {
        if (this._at(c.s + dir * hi).lanes >= r.lanes) {
          lo = hi
          continue
        }
        for (let i = 0; i < 5; i++) {
          const mid = (lo + hi) * 0.5
          if (this._at(c.s + dir * mid).lanes < r.lanes) hi = mid
          else lo = mid
        }
        blocked = Math.min(blocked, lo - 12)
        break
      }
    }
    const closes = blocked < Math.max(145, v * 6)
    const urgent = closes || service || hint !== 0
    c.waitingForGap = false
    if (outer > 0 && (urgent || this.time >= c.changeAt)) {
      let next = c.lane
      const yielding = g.emergency && g.rear < 110
      if (closes) next = 0
      else if (service || yielding) next = outer
      else if (hint) next = hint > 0 ? outer : 0
      else if (
        c.lane > 0 &&
        (!isPlayer || o.passing) &&
        g.front < Math.max(37, v * 3.5) &&
        g.speed > 1 &&
        g.speed < desired - 1.2
      )
        next--
      else if (c.lane < outer && (!isPlayer || o.keepRight) && blocked > 300) {
        const right = this._sense(c, dir * laneX(r, c.lane + 1))
        if (right.front > Math.max(40, v * 3) || (right.speed >= desired - 0.65 && right.front > v * 1.8))
          next++
      }
      if (next !== c.lane) {
        const candidate = this._sense(c, dir * laneX(r, next))
        if (
          this._safe(c, candidate) &&
          (urgent || yielding || next > c.lane || candidate.front > g.front + 6)
        ) {
          c.lane = next
          c.changeAt = this.time + 6.5
        } else if (urgent) {
          c.signal = Math.sign(next - c.lane)
          c.waitingForGap = true
        }
      }
    }
    const preview = this._at(c.s + dir * Math.max(20, v * 1.3))
    const x = dir * mix(laneX(r, c.lane), laneX(preview, c.lane), c.lane >= preview.lanes ? 0 : 0.38),
      moving = Math.abs(c.x - x) > 0.28
    if (moving) c.signal = Math.sign((x - c.x) * dir)
    else if (!urgent || c.lane === (closes || (hint < 0 && !service) ? 0 : outer)) c.signal = 0
    let leader = this._sense(c, x)
    if (moving) {
      const side = this._sense(c, c.x, false)
      if (side.front < leader.front) leader = side
    }
    const obstruction =
      outer > 0 && closes && c.lane === outer ? blocked - VEHICLES[c.model].length * 0.5 - 6 : Infinity
    return { x, leader, slow, obstruction }
  }
  _follow(g, v, headway, response, comfort) {
    if (g.front > 350) return Infinity
    const gap = g.front - 3.5,
      rel = v - g.speed
    const match = (g.speed + (gap - v * headway) * 0.39 * response - v) * 1.35
    const brake =
      rel > 0 && gap < (rel * rel) / (2 * comfort) + v * 0.6
        ? (-rel * rel) / Math.max(0.1, 2 * gap)
        : Infinity
    return Math.min(match, brake)
  }
  _stopAcc(v, d, comfort) {
    if (d < 0.23) return -Math.max(1, v * 8)
    const max = Math.sqrt(2 * comfort * d)
    return v > max * 0.88 ? (-v * v) / (2 * d) : (max - v) * 1.6
  }
  _npcPlan(t) {
    const o = this.settings,
      r = this._at(t.s),
      v = Math.abs(t.v),
      dir = t.dir
    if (t.merging) {
      t.signal = -1
      if (this.time < t.stoppedUntil || !this._safe(t, this._sense(t, laneX(r, r.lanes - 1)))) {
        t.acc = 0
        return
      }
      t.merging = false
    }
    let goal =
      Math.min(
        r.limit * t.factor * MPH,
        VEHICLES[t.model].top * 0.92 * MPH,
        Math.sqrt(3 / Math.max(0.0001, Math.abs(r.curve))),
      ) *
      (0.5 + 0.5 * o.grip)
    const { x, leader, slow, obstruction } = this._lanes(t, r, goal)
    if (slow < 100) goal = Math.min(goal, 35 * MPH)
    t.to = x
    if (dir > 0 && !t.parking && t.s > t.dest && o.events && t.lane === r.lanes - 1) {
      // Each bay takes one visitor, downstream of the player parking space.
      const st = this._services[firstAfter(this._services, t.s + 50)]
      if (
        st &&
        st.s - t.s < 105 &&
        this.stopTarget !== st.s &&
        Math.abs(this.car.s - st.s) > 65 &&
        this._visitorAt !== st.s &&
        this._parkedAt !== st.s &&
        !this.traffic.some((b) => b !== t && Math.abs(b.s - st.s) < 70 && b.merging)
      ) {
        this._visitorAt = st.s
        t.parking = true
        t.parkAt = st.s + 24
      }
    }
    if (t.parking) {
      const bay = t.parkAt - 24
      if (this.stopTarget === bay || (Math.abs(this.car.s - bay) < 36 && this.car.x > edge(r) + 0.2)) {
        t.parking = false
        t.dest = t.s + 1200
      } else {
        t.signal = 1
        if (t.parkAt - t.s < 52) t.to = (edge(r) + 1.65) * dir
        goal = Math.min(goal, 12)
      }
    }
    if (t.emergency) goal *= 1.08
    const junction = this._junction(t)
    const stop = Math.min(junction?.d ?? Infinity, obstruction, t.parking ? (t.parkAt - t.s) * dir : Infinity)
    const acc = Math.min(
      (goal - v) * 1.2,
      this._follow(leader, v, t.gap, 1, 2.6),
      this._stopAcc(v, stop, 2.6),
    )
    t.acc = clamp(acc, -7.2 * o.grip, VEHICLES[t.model].mass > 3000 ? 1.25 : 2.2)
    t.brake = t.acc < -0.45
    t.lights = o.hour < 6 || o.hour > 18.75 || o.grip < 0.85 ? 1 : 0
  }
  _advanceTraffic(dt) {
    for (const t of this.traffic) {
      if (t.broken || t.merging) continue
      const v = Math.max(0, Math.abs(t.v) + t.acc * dt)
      t.v = t.dir * v
      t.s += t.v * dt
      t.spin += (v * dt) / VEHICLES[t.model].radius
      const dx = clamp((t.to - t.x) * 1.5, -1.3, 1.3) * Math.min(1, v * 0.24)
      t.x += dx * dt
      t.yaw = (t.dir > 0 ? 0 : Math.PI) + Math.atan2(dx * t.dir, Math.max(3, v))
      if (t.parking && v < 0.1 && Math.abs(t.x - t.to) < 0.35) {
        t.v = 0
        t.parking = false
        t.merging = true
        t.stoppedUntil = this.time + 16
        t.dest = t.s + 1200 * t.dir
      }
    }
  }
  _plan(r) {
    const c = this.car,
      o = this.settings,
      m = VEHICLES[c.model],
      v = Math.abs(c.v)
    const [pace, gap, accel, lat] = styles[o.personality] || styles.Normal
    const grip = clamp(o.grip, 0.15, 1),
      comfort = Math.min(o.decel, grip * m.braking * 0.7)
    const junction = this._junction(c)
    if (!c.auto) {
      const g = this._sense(c, c.x, false)
      this._safety = Infinity
      if (c.x < edge(r) + 0.4 && o.brakeAssist && c.gear > 0 && c.v > 0) {
        if (
          g.front < Math.max(4, (v - g.speed) ** 2 / Math.max(1, 1.25 * m.braking * grip) + v * 0.55) &&
          g.speed < v
        )
          this._safety = this._stopAcc(v - g.speed, g.front - 2, m.braking * grip)
        if (junction) this._safety = Math.min(this._safety, this._stopAcc(v, junction.d, comfort))
      }
      this._desired = c.cruise
        ? Math.min(
            this._safety,
            o.accel,
            (c.cruiseSpeed - v) * 1.5,
            this._follow(g, v, o.gap, o.response, comfort),
          )
        : Infinity
      this.status = this.arrived ? 'Arrived' : c.park ? 'Parked' : c.cruise ? 'Cruise control' : 'Manual'
      return
    }
    if (c.v < -0.01) {
      this._desired = -4
      this._to = c.x
      this.status = 'Stopping'
      return
    }
    c.gear = Math.max(c.gear, 1)
    if (this.stopTarget == null) {
      if (o.autoFuel && c.fuel < 0.24) this._schedule('fuel')
      else if (o.autoRest && c.s - this._restFrom > 120000) this._schedule('rest')
    }
    const pullIn = (this.stopTarget ?? Infinity) - c.s
    const turn = this._maneuvers[firstAfter(this._maneuvers, c.s - 16)]
    const turnDist = turn ? turn.s - c.s : Infinity
    const approachTurn = turnDist < Math.max(110, v * 7.5)
    c.turning = false
    const { x, leader, slow, obstruction } = this._lanes(
      c,
      r,
      o.target * MPH,
      pullIn < 225,
      approachTurn ? turn.side : 0,
    )
    if (turnDist < Math.max(50, v * 4.6) && !c.signal && pullIn > 160 && slow > 160) {
      c.signal = turn.signal
      c.turning = true
    }
    const pull = pullIn < 45
    this._to = pull ? edge(r) + 1.65 : x
    if (pull) c.signal = 1
    if (pullIn < 0.55 && v < 0.45) {
      c.v = 0
      c.ax = 0
      if (this.stopReason === 'requested') {
        this._manual()
        c.park = true
        this.status = 'At service area'
        return
      }
      if (!this.serviceTimer) this.serviceTimer = this.time + 8
      if (this.time < this.serviceTimer) {
        this._desired = -2
        this.status = 'Service stop · ' + Math.ceil(this.serviceTimer - this.time) + ' s'
        return
      }
      this.refuel()
      this.stopTarget = null
      this.serviceTimer = 0
      this.stopReason = ''
    }
    let goal = Math.min(m.top * MPH, o.target * MPH * pace)
    // Forward reachable speed envelope: a bend or lower speed zone limits
    // today's speed whenever a comfortable deceleration must start now.
    const maxDist = clamp((v * v) / (2 * comfort) + 2 * v + 35, 100, 630)
    for (let d = 0; d <= maxDist; d += d < 60 ? 6 : d < 200 ? 13 : 22) {
      const a = d === 0 ? r : this._at(c.s + d)
      const corner = (lat * grip) / Math.max(0.00001, Math.abs(a.curve))
      const limit = o.obey ? (a.limit * MPH) ** 2 : Infinity
      goal = Math.min(goal, Math.sqrt(Math.min(corner, limit) + 2 * comfort * Math.max(0, d - v * 0.65)))
    }
    goal *= 0.48 + 0.52 * grip
    if (slow < 210) goal = Math.min(goal, Math.sqrt((33 * MPH) ** 2 + 2 * comfort * Math.max(0, slow - 45)))
    if (pullIn < 170) goal = Math.min(goal, Math.sqrt(8.5 ** 2 + 2 * comfort * Math.max(0, pullIn - 53)))
    if (Math.abs(c.x - this._to) > 4.8 || Math.abs(c.yaw) > 0.36) goal = Math.min(goal, 8)
    if (turn?.kind === 'exit')
      goal = Math.min(goal, Math.sqrt((40 * MPH) ** 2 + 2 * comfort * Math.max(0, turnDist - 18)))
    const endStop = o.arrival !== 'Coast' || this.end === this.road.length ? this.end - c.s : Infinity
    const dist = Math.min(junction?.d ?? Infinity, obstruction, pullIn, endStop)
    const stopping = this._stopAcc(v, dist, comfort)
    const following = this._follow(leader, v, o.gap * gap, o.response, comfort)
    const drive = (goal - v) * 1.4
    this._desired = Math.min(o.accel * accel, drive, stopping, following)
    this.status =
      dist < Math.max(22, (v * v) / (2 * comfort) + 18) && stopping <= following
        ? dist === pullIn
          ? 'Pulling over'
          : dist === endStop
            ? 'Arriving'
            : dist === obstruction
              ? 'Yielding at work zone'
              : junction?.state === 'stop'
                ? 'Stop sign'
                : 'Traffic light'
        : following < Math.min(o.accel, drive)
          ? 'Following traffic'
          : slow < 150
            ? 'Road work'
            : c.turning
              ? turn.kind === 'exit'
                ? 'Taking exit ' + turn.exit
                : turn.kind === 'merge'
                  ? 'Merging'
                  : turn.side < 0
                    ? 'Bearing left'
                    : 'Bearing right'
              : c.signal < 0
                ? 'Changing left'
                : c.signal > 0
                  ? 'Changing right'
                  : goal < r.limit * MPH - 1 && goal < o.target * MPH * pace - 1
                    ? 'Slowing for curve'
                    : 'Following route'
  }
  _steering(dt, r, input, m) {
    const c = this.car,
      o = this.settings,
      v = Math.abs(c.v),
      stick = clamp(input.steer || 0, -1, 1)
    if (Math.abs(stick) > 0.035) this._steered = this.time
    const help =
      !c.auto && o.assist && this.time - this._steered > 0.32 && c.v > 1 && c.x > 0 && c.x < edge(r) + 0.16
    let target
    if (c.auto || help) {
      const aim = c.auto ? this._to : laneX(r, nearest(r, c.x))
      const angle = clamp(Math.atan2(aim - c.x, 4 + v * 0.6), -0.4, 0.4)
      const corr = ((angle - c.yaw) * (c.auto ? 3.8 : 2.65)) / Math.max(v, 3)
      const cap = ((c.auto ? 3.75 : 2.65) * o.grip) / Math.max(5, v * v)
      target = Math.atan(m.wheelbase * (r.curve + clamp(corr, -cap, cap)))
    } else {
      const range = Math.min(m.lock, Math.atan((9 * m.wheelbase) / (v * v + 20)))
      target = stick * range * o.sensitivity
    }
    c.steer = mix(c.steer, clamp(target, -m.lock, m.lock), 1 - Math.exp(-dt * (c.auto ? 11 : 8)))
  }
  // A torque curve and a separate power ceiling supply wheel force through
  // the selected ratio. RPM-dependent automatic changes interrupt power.
  _driveForce(m, dt, automatic) {
    const c = this.car,
      v = Math.abs(c.v),
      idle = m.redline < 3000 ? 570 : 770
    const axleRPM = (((v / m.radius) * 30) / Math.PI) * m.finalDrive
    const gears = m.ratios
    c.shiftTime = Math.max(0, c.shiftTime - dt)
    if (automatic && c.gear > 0 && c.shiftTime === 0) {
      const rpm = gears[c.gear - 1] * axleRPM
      if (rpm > m.redline * (0.68 + c.throttle * 0.24) && c.gear < gears.length) {
        c.gear++
        c.shiftTime = 0.17
      } else if (
        c.gear > 1 &&
        rpm < m.redline * (0.285 + 0.11 * c.throttle) &&
        axleRPM * gears[c.gear - 2] < m.redline * 0.78
      ) {
        c.gear--
        c.shiftTime = 0.13
      }
    }
    const ratio = c.gear < 0 ? gears[0] * 0.92 : gears[c.gear - 1]
    const rpm = Math.max(idle, axleRPM * ratio)
    c.rpm = mix(c.rpm, c.fuel ? Math.min(rpm, m.redline) : 0, 1 - Math.exp(-dt * 12))
    const torque = m.torque * (1 - 0.8 * (rpm / m.redline - 0.56) ** 2)
    const powerLimited = (m.power * 745.7 * 30) / (Math.PI * rpm)
    const limiter =
      clamp((m.redline - rpm) / (0.06 * m.redline), 0, 1) *
      clamp(((c.gear < 0 ? 19 : m.top) * MPH - v) / 0.5, 0, 1)
    return c.fuel > 0
      ? ((Math.min(torque, powerLimited) * ratio * m.finalDrive) / m.radius) *
          0.89 *
          limiter *
          (c.shiftTime > 0 ? 0.28 : 1)
      : 0
  }
  _contacts(dt, r, m) {
    const c = this.car,
      o = this.settings
    const track = m.width * 0.84
    let traction = 0,
      rolling = 0
    for (let i = 0; i < 4; i++) {
      const wheel = c.wheels[i],
        side = i % 2 ? 1 : -1,
        axle = i < 2 ? 1 : -1
      const ws = c.s + axle * m.wheelbase * 0.5
      const wx = c.x + side * track * 0.5 + axle * m.wheelbase * 0.5 * Math.sin(c.yaw)
      const shoulder = c.free ? -1 : Math.abs(wx) - edge(r)
      const terrain = !this.road.hub?.(c.s) && shoulder > 1.4 && !this._serviceAt(c.s, 105)
      const rough = terrain ? 0.025 : shoulder > 0 ? 0.005 : 0.001
      const bump = rough * (Math.sin(ws * 2.5 + side) + 0.36 * Math.sin(ws * 6.1 + wx))
      const transfer =
        ((-axle * c.ax * m.cg) / (G * m.wheelbase)) * 0.5 - ((side * c.ay * m.cg) / (G * track)) * 0.5
      const load = clamp(0.25 + transfer + (bump * 0.29) / m.travel, 0, 0.53)
      wheel.load = m.mass * G * load
      const target = clamp(m.travel * (load - 0.25) * 1.9 + bump, -m.travel * 0.5, m.travel * 0.5)
      wheel.compression = mix(wheel.compression, target, 1 - Math.exp(-dt * 15))
      traction += wheel.load * m.mu * o.grip * (terrain ? 0.53 : shoulder > 0 ? 0.84 : 1)
      rolling += wheel.load * m.rolling * (terrain ? 5.1 : shoulder > 0 ? 1.4 : 1)
    }
    return { traction, rolling }
  }
  _move(dt, r, input) {
    const c = this.car,
      o = this.settings,
      m = VEHICLES[c.model],
      v = Math.abs(c.v)
    this._steering(dt, r, input, m)
    const { traction, rolling } = this._contacts(dt, r, m)
    const force = this._driveForce(m, dt, !o.manual || c.auto)
    const gravity = (m.mass * G * r.grade * (c.free ? 1 : Math.cos(c.yaw))) / Math.sqrt(1 + r.grade * r.grade)
    const resistance = rolling + 0.6125 * m.drag * v * v + Math.min(v, 6) * m.mass * 0.018
    let gas = clamp(input.gas || 0, 0, 1),
      brake = clamp(input.brake || 0, 0, 1)
    if ((c.auto || c.cruise) && !gas && !brake) {
      const desired = this._desired * m.mass + gravity + resistance
      gas = clamp(desired / Math.max(1, force), 0, 1)
      brake = clamp(-desired / (m.mass * m.braking), 0, 1)
      if (this._desired <= 0 && v < 0.18) {
        gas = 0
        brake = 1
      }
    } else if (c.x < edge(r) + 0.4 && o.brakeAssist && this._safety < 0 && !gas)
      brake = Math.max(brake, clamp(-this._safety / m.braking, 0, 1))
    if (c.park || input.handbrake) {
      gas = 0
      brake = 1
    }
    if (brake > 0.01) gas = 0
    c.throttle = gas
    c.brake = brake > 0.045
    const direction = c.gear < 0 ? -1 : 1
    const drive = gas * force,
      braking = brake * m.braking * m.mass
    const steeringCurvature = Math.tan(c.steer) / m.wheelbase
    const requestedLat = v * v * steeringCurvature * m.mass
    const requestedLong = drive - braking
    const maxLong = Math.sqrt(
      Math.max(0, traction ** 2 - Math.min(Math.abs(requestedLat), traction * 0.8) ** 2),
    )
    const long = clamp(requestedLong, -maxLong, maxLong)
    const maxLat = Math.sqrt(Math.max(0, traction * traction - long * long)) * (input.handbrake ? 0.36 : 1)
    const lat = clamp(requestedLat, -maxLat, maxLat)
    c.slip = clamp((Math.hypot(requestedLong, requestedLat) - traction) / Math.max(1, traction), 0, 2)
    const prev = c.v
    // A resting vehicle resists rollback via automatic hill hold. Reverse
    // requires explicit gear selection and never follows from braking alone.
    const net = long - resistance - direction * gravity
    if (c.auto && prev < 0) c.v = Math.min(0, prev + dt * 4)
    else c.v = direction * Math.max(0, v + (dt * net) / m.mass)
    if (c.park && v < 0.15) c.v = 0
    const speed = (prev + c.v) * 0.5
    const lateralAccel = lat / m.mass
    const k = v > 0.2 ? lateralAccel / (v * v) : steeringCurvature
    if (c.free) freeMove(this, speed, k, dt)
    else {
      const local = !c.auto && (this.road.city?.(c.s) || this.road.hub?.(c.s, 7))
      const correction = local ? Math.max(0.51, 1 - r.curve * c.x) : 1
      const dyaw = (k - r.curve * (local ? Math.cos(c.yaw) / correction : 1)) * speed * dt
      const mid = c.yaw + dyaw * 0.5
      c.yaw = local
        ? Math.atan2(Math.sin(c.yaw + dyaw), Math.cos(c.yaw + dyaw))
        : clamp(c.yaw + dyaw, -1.22, 1.22)
      c.x += speed * Math.sin(mid) * dt
      c.s = clamp(c.s + (speed * Math.cos(mid) * dt) / correction, 0, this.road.length)
    }
    c.odo += Math.abs(speed) * dt
    if ((c.s === 0 && c.v < 0) || (c.s === this.road.length && c.v > 0)) c.v = 0
    const relax = 1 - Math.exp(-dt * 7.3)
    c.ax = mix(c.ax, (c.v - prev) / dt, relax)
    c.ay = mix(c.ay, lateralAccel, relax)
    c.roll = mix(c.roll, clamp(c.ay * m.cg * 0.019, -0.17, 0.17), relax)
    c.pitch = mix(c.pitch, clamp(c.ax * m.cg * 0.012, -0.105, 0.105), relax)
    c.spin += (speed * dt) / m.radius
    for (let i = 0; i < 4; i++) {
      const w = c.wheels[i]
      w.slip = c.slip * Math.sign(requestedLong)
      w.spin +=
        (speed * (1 - (i % 2 ? 1 : -1) * 0.42 * m.width * k) * (1 + clamp(w.slip, -0.7, 0.65)) * dt) /
        m.radius
    }
    // Mechanical work / estimated tank-to-wheel energy per litre + idle.
    c.fuel = Math.max(
      0,
      c.fuel -
        (dt *
          ((c.park ? 0 : 0.00018 * Math.sqrt(m.mass / 1500)) +
            (Math.max(0, long) * Math.max(v, 1.25)) / (m.mass > 2400 ? 11200000 : 8950000))) /
          m.tank,
    )
    if (!c.fuel) this.status = 'Empty tank · roadside fuel'
  }
  _hit() {
    if (!this._lastHit || this.time - this._lastHit > 1) this.impacts++
    this._lastHit = this.time
  }
  _collide(r) {
    const c = this.car,
      m = VEHICLES[c.model]
    if (c.free || enterStreet(this)) return
    const shoulder = this._serviceAt(c.s, 108) ? 4.5 : 2.85
    const right = edge(r) + shoulder - m.width * 0.5
    const left = r.median > 0.5 ? r.median + m.width * 0.5 - 0.2 : -right
    const hub = c.x > right && this.road.hub?.(c.s, 6)
    if (hub) {
      const p = surface(hub, c.s, c.x),
        allow = p.width - m.width * 0.45 + 0.55
      if (p.dist > allow) {
        const k = allow / p.dist
        const x = p.x + (c.x - p.x) * k
        if (x < right || p.dist - allow > c.x - right) c.x = right
        else {
          c.x = x
          c.s = p.s + (c.s - p.s) * k
        }
        c.v *= 0.95
      }
    } else if (c.x < left || c.x > right) {
      const side = c.x > right ? 1 : -1
      c.x = clamp(c.x, left, right)
      if (c.v * Math.sin(c.yaw) * side > 0) {
        c.v *= Math.max(0.32, 0.94 - Math.abs(Math.sin(c.yaw)) * 0.65)
        c.yaw *= -0.18
        this._hit()
      }
    }
    for (const e of this.events)
      if (
        e.closed &&
        c.s > e.s - m.length * 0.5 &&
        c.s < e.s + e.length + m.length * 0.5 &&
        Math.abs(c.x - e.x) < m.width * 0.5 + 1
      ) {
        if (c.s < e.s && c.v > 0) {
          c.s = e.s - m.length * 0.5
          c.v = 0
        } else {
          c.x = e.x - m.width * 0.5 - 1
          c.v *= 0.7
          c.yaw = Math.min(c.yaw, 0)
        }
        this._hit()
      }
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i],
        tm = VEHICLES[t.model]
      if (Math.abs(t.s - c.s) < 12) {
        const ds = t.s - c.s,
          dx = t.x - c.x
        const gap = (m.length + tm.length) * 0.5 - Math.abs(ds)
        const side = (m.width + tm.width) * 0.5 - Math.abs(dx)
        if (gap > 0 && side > 0) {
          if (Math.abs(t.v - c.v) > 1 || Math.abs(c.yaw * c.v) > 0.7) this._hit()
          if (gap < side || Math.abs(ds) > m.length * 0.45) {
            const dir = ds >= 0 ? 1 : -1
            c.s = clamp(t.s - dir * ((m.length + tm.length) * 0.5 + 0.02), 0, this.road.length)
            if ((c.v - t.v) * dir > 0) {
              const shared = (c.v * m.mass + t.v * tm.mass) / (m.mass + tm.mass)
              if (t.dir < 0 || t.broken || c.park) {
                c.v = 0
                t.v = 0
                t.acc = 0
              } else {
                t.v = Math.max(0, shared)
                c.v = Math.max(0, shared)
                t.acc = 0
              }
            }
          } else {
            c.x = clamp(c.x - Math.sign(dx || 1) * (side + 0.01), left, right)
            c.yaw = 0
            c.v *= 0.91
          }
          c.cruise = false
          this._nextPlan = 0
        }
      }
      for (let j = i + 1; j < this.traffic.length; j++) {
        const b = this.traffic[j]
        if (Math.abs(t.s - b.s) > 12 || Math.abs(t.x - b.x) > 2.6 || t.dir !== b.dir) continue
        const bm = VEHICLES[b.model],
          front = (t.s - b.s) * t.dir > 0 ? t : b,
          back = front === t ? b : t
        if (
          Math.abs(t.x - b.x) < (tm.width + bm.width) * 0.5 &&
          Math.abs(t.s - b.s) < (tm.length + bm.length) * 0.5
        ) {
          if (!back.broken) {
            back.v = front.v
            back.acc = Math.min(0, back.acc)
            back.s = front.s - t.dir * ((tm.length + bm.length) * 0.5 + 0.02)
          }
        }
      }
    }
  }
  step(dt, input = {}) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const c = this.car
    if (
      c.auto &&
      (Math.abs(input.steer || 0) > 0.055 ||
        input.gas > 0.03 ||
        input.brake > 0.03 ||
        input.handbrake ||
        c.park)
    ) {
      this._manual()
      this._nextPlan = 0
    }
    if (
      c.guide &&
      (Math.abs(input.steer || 0) > 0.035 || input.brake || input.gas || input.handbrake || c.park)
    )
      c.guide = false
    if (c.cruise && (input.brake > 0.03 || input.handbrake || c.park)) c.cruise = false
    if (c.s < this.end - 2) this.arrived = false
    const n = Math.ceil(dt * 50),
      h = dt / n
    for (let i = 0; i < n; i++) {
      this.time += h
      const r = this._at(c.s)
      if (c.free) {
        r.grade = this.road.city(c.free.m).grade(c.free, c.yaw)
        r.curve = 0
      }
      if (this.time >= this._nextPlan) {
        this._eventsNear()
        if (this.time >= this._nextSpawn) {
          this._spawn()
          this._nextSpawn = this.time + 0.68
        }
        this._plan(r)
        for (const t of this.traffic) if (!t.broken) this._npcPlan(t)
        this._nextPlan = this.time + 0.095
      }
      if (c.guide) {
        const pilot = this.road.city(c.free?.m ?? c.s)
        let target = pilot?.pilot ? clamp(13 + (pilot.start[1] - c.s) / 26, 13, 27) : 11
        if (c.free) {
          const line = this.road.city(c.free.m).spline
          const ahead = along(line, c.free.travel + 19)
          const bend = Math.abs(Math.sin(ahead.yaw - c.yaw))
          target = 13 - 8 * bend
          if (pilot?.pilot) {
            const f = c.free
            const e = pilot.edges[f.edge]
            target = Math.min(target, e.kind ? 13 : 10.7)
            if (e.kind === 2 && bend < 0.2) target = 15.25
            const stop = pilot.stopAt?.find((d) => d > (f.served ?? -1) && d >= f.travel - 2)
            if (stop !== undefined) {
              const left = stop - f.travel
              target = Math.min(target, Math.sqrt(Math.max(0, 4.9 * (left - 1.4))))
              if (left <= 2.9 && c.v < 0.26) {
                f.wait = (f.wait || 0) + h
                if (f.wait > 0.95) {
                  f.served = stop
                  f.wait = 0
                }
              }
            }
          }
        } else if (this._safety < 0) target = 0
        input = {
          gas: Math.min(0.4, Math.max(0, (target - c.v) * 0.24)),
          brake: Math.min(0.6, Math.max(0, (c.v - target) * 0.21)),
        }
        if (!c.free) {
          c.yaw = 0
          c.x = edge(r) - 1.85
        }
      }
      this._move(h, r, input)
      this._advanceTraffic(h)
      townTraffic(this, h)
      this._collide(r)
      if (!c.free && !this.arrived && (c.s >= this.end || (c.auto && this.end - c.s < 0.56 && c.v < 0.46))) {
        this.arrived = true
        this._manual()
        this.status = 'Arrived'
        if (this.settings.arrival !== 'Coast' || this.end === this.road.length) {
          c.park = true
          c.v = 0
        }
      }
    }
  }
}
