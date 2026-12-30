import assert from 'node:assert/strict'
import { Sim, VEHICLES, DEFAULTS } from '../sim.js'
const straight = {
  length: 30000,
  at(s) {
    return { grade: 0, curve: 0, lanes: 2, median: 1.85, urban: 0, limit: 70 }
  },
  stops: [
    { s: 550, type: 'service' },
    { s: 1200, type: 'stop' },
    { s: 1800, type: 'light' },
  ],
}
const get = (model = 0, settings = {}) => new Sim(straight, { density: 0, events: false, ...settings }, model)
const sim = get()
const c = sim.car
sim.step(1, { gas: 1 })
assert(c.v > 0 && c.s > 0)
sim.step(3, { brake: 1 })
assert(c.v === 0)
assert(sim.shift(-1) === -1)
let s = c.s
sim.step(0.5, { gas: 1 })
assert(c.s < s && c.v < 0)
sim.step(0.5, { brake: 1 })
assert(sim.shift(1) === 1)
assert(sim.requestStop() && sim.stopTarget === 550 && c.auto)
sim.step(58)
console.log('park', c.s, c.x, c.v, c.park)
assert(c.park && c.s > 548 && c.s < 552 && c.x > straight.at(c.s).median + 2 * 3.7 && sim.canService())
assert(sim.setVehicle(5) && c.model === 5)
assert(sim.toggleAuto())
sim.step(5)
assert(c.v > 0)
sim.step(0.1, { steer: 0.9 })
assert(!c.auto)
assert(sim.toggleCruise())
sim.step(0.1, { brake: 0.6 })
assert(!c.cruise)
sim.recover()
assert(c.v === 0 && c.yaw === 0)
assert(sim.refuel())
c.fuel = 0.2
c.s = 0
sim.toggleAuto()
sim.step(110)
assert(c.fuel > 0.95 && c.s > 550 && c.auto)
console.log('after fuel', c.s, c.fuel, sim.status)
const distances = []
for (let i = 0; i < 9; i++) {
  const t = get(i)
  t.step(12, { gas: 1 })
  const fast = t.car.v
  t.car.v = 26.82
  const s = t.car.s
  t.step(8, { brake: 1 })
  assert.equal(t.car.v, 0)
  const d = t.car.s - s
  distances.push(d)
  console.log(
    VEHICLES[i].name,
    'mph in 12 seconds',
    (fast / 0.44704).toFixed(1),
    '60mph braking distance',
    d.toFixed(1),
    'm',
  )
}
assert(distances[0] < distances[1] && distances[1] < distances[7] && distances[7] < distances[5])
const slippery = get(0, { grip: 0.3 })
slippery.car.v = 26.82
slippery.step(10, { brake: 1 })
assert(slippery.car.s > distances[0] * 2)
const trip = get(3, { end: 2500 })
trip.toggleAuto()
trip.step(240)
assert(trip.arrived && trip.car.park)
const manual = get(1, { manual: true })
manual.step(30, { gas: 1 })
assert.equal(manual.car.gear, 1)
assert.equal(manual.shift(1), 2)
// Accelerate first, then verify an hour at 60 mph covers 60 statute miles.
const hour = new Sim({ ...straight, length: 500000, stops: [] }, { target: 60, density: 0, events: false }, 1)
hour.toggleAuto()
hour.step(120)
const begin = hour.car.s
hour.step(3600)
const distance = (hour.car.s - begin) / 1609.344
assert(Math.abs(distance - 60) < 0.001)
console.log('Distance in 3600 seconds at 60 mph', distance, 'mi')
console.log('OK')
