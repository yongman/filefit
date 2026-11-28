import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const destination = 'public/ocr'
await mkdir(`${destination}/core`, { recursive: true })
await mkdir(`${destination}/lang`, { recursive: true })
const root = dirname(require.resolve('tesseract.js/package.json'))
const core = dirname(require.resolve('tesseract.js-core/package.json'))
await copyFile(join(root, 'dist/worker.min.js'), `${destination}/worker.min.js`)
// v7 can choose plain, SIMD, or relaxed SIMD. Ship every LSTM variant.
await Promise.all((await readdir(core)).filter((name) => /-lstm\.wasm(?:\.js)?$/.test(name))
  .map((name) => copyFile(join(core, name), `${destination}/core/${name}`)))
await Promise.all(['eng', 'chi_sim'].map((language) => copyFile(
  join(dirname(require.resolve(`@tesseract.js-data/${language}/package.json`)), `4.0.0_best_int/${language}.traineddata.gz`),
  `${destination}/lang/${language}.traineddata.gz`,
)))
await copyFile(join(root, 'LICENSE.md'), `${destination}/LICENSE-tesseract.txt`)
await copyFile(join(core, 'LICENSE'), `${destination}/LICENSE-core.txt`)
