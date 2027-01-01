import { routes } from '../data/index.js'
import { Road } from '../road.js'
import { readFile } from 'node:fs/promises'
import { configurePontiac } from '../pontiac-course.js'
globalThis.self = {}
globalThis.fetch = async (u) => new Response(await readFile(u))
await import('../path-worker.js')
self.postMessage = (data) => {
  if (data.error) throw Error(data.error)
  const road = new Road(
    routes.find((r) => r.id === '66modern'),
    data,
  )
  const c = configurePontiac(road),
    main = []
  for (let s = c.lo - 300; s <= c.hi + 300; s += 3) {
    const a = road.point(s)
    main.push([s, a.x - c.x, a.z - c.z, a.a, road.at(s).edge + 2])
  }
  console.log(
    JSON.stringify({
      main,
      points: c.points,
      ways: c.ways,
      off: c.off,
      on: c.on,
      buildings: c.buildings,
      path: c.path,
    }),
  )
}
await self.onmessage({ data: '66modern' })
