// Before encoding, remove long splits that would repeat every three metres.
// Run from the repo root with Node and ImageMagick installed:
//   node tools/asphalt.mjs /path/to/original-2k-jpgs /path/to/temporary-pngs
// Use only with the Poly Haven Asphalt 02 scans listed in assets/SOURCES.md.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [, , src, dst] = process.argv
const n = 2048
mkdirSync(dst, { recursive: true })
const convert = (args, input) => execFileSync('convert', args, { input, maxBuffer: 4 * n * n })
for (const ch of ['Diffuse', 'nor_gl', 'arm']) {
  const stem = 'asphalt_02_' + ch
  const source = convert([join(src, stem + '.jpg'), '-depth', '8', 'rgb:-'])
  if (source.length !== n * n * 3) throw Error('Expected the original 2K RGB scan')
  const data = Buffer.from(source)
  // Replace the damaged strips with staggered, unscaled sections of the same
  // scan. Wrap in Y so each tile still meets its neighbours. Identical sampling
  // for albedo, normals and ARM keeps each pebble and its shading together.
  for (const [left, right, donor, offset] of [
    [147, 355, 721, 817],
    [963, 1414, 420, 1346],
    [1348, 1761, 1789, 473],
  ]) {
    for (let y = 0; y < n; y++) {
      const w = (y * Math.PI * 2) / n
      const jitter = Math.sin(w * 9) * 5 + Math.sin(w * 27) * 3
      for (let x = left; x < right; x++) {
        const f = Math.min(1, Math.max(0, (Math.min(x - left, right - x) + jitter) / 23))
        const alpha = f * f * (3 - 2 * f)
        const a = (n * y + x) * 3
        const b = (n * ((y + offset) % n) + ((x - left + donor) % n)) * 3
        for (let i = 0; i < 3; i++) {
          data[a + i] = Math.round(data[a + i] + (source[b + i] - data[a + i]) * alpha)
        }
      }
    }
  }
  convert(['-size', n + 'x' + n, '-depth', '8', 'rgb:-', 'PNG24:' + join(dst, stem + '.png')], data)
}
