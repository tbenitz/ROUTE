// Local streets stay routable in the small map graph. Their actual pavement
// streams separately, so I-55 never has to download the entire town.
const base = 'data/pontiac/'
async function get(name) {
  const r = await fetch(base + name + '?v=2')
  if (!r.ok) throw Error('Missing road file ' + name)
  return r
}
export async function roadPacks(interstate) {
  const doc = await (await get('manifest.json')).json()
  const grid = new Map(),
    index = new Map(),
    jobs = new Map()
  let closed = false
  for (const pack of doc.packs) for (const id of pack.cells) index.set(id, pack)
  async function load(pack) {
    const r = await get(pack.file)
    const stream = r.body.pipeThrough(new DecompressionStream('gzip'))
    const a = new Int16Array(await new Response(stream).arrayBuffer())
    if (closed) return
    let count = 0
    const list = new Map()
    for (let i = 0; i < a.length;) {
      const x = a[i++],
        z = a[i++],
        size = a[i++] + 65536 * a[i++],
        id = x * 1000 + z
      if (size < 1 || i + 10 * size > a.length || index.get(id) !== pack)
        throw Error('Invalid Pontiac pavement')
      list.set(id, { x: x * 360 + 180, z: z * 360 + 180, a: a.subarray(i, i + 10 * size) })
      count += size
      i += 10 * size
    }
    if (count !== pack.faces || list.size !== pack.cells.length) throw Error('Incomplete Pontiac road pack')
    for (const [id, cell] of list) grid.set(id, cell)
  }
  function request(pack) {
    if (!jobs.has(pack)) jobs.set(pack, load(pack))
    return jobs.get(pack)
  }
  await Promise.all(doc.packs.filter((p) => p.tier === 0 || (!interstate && p.tier === 1)).map(request))
  return {
    grid,
    stops: doc.stops,
    controls: doc.controls,
    approach(x, z) {
      const X = Math.floor(x / 360),
        Z = Math.floor(z / 360)
      for (let i = X - 2; i <= X + 2; i++)
        for (let j = Z - 2; j <= Z + 2; j++) {
          const pack = index.get(i * 1000 + j)
          if (!pack || jobs.has(pack) || Math.hypot(i * 360 + 180 - x, j * 360 + 180 - z) > 565) continue
          request(pack).catch((e) => {
            console.warn(e)
            setTimeout(() => jobs.delete(pack), 4000)
          })
        }
    },
    dispose() {
      closed = true
      grid.clear()
      jobs.clear()
      index.clear()
    },
  }
}
