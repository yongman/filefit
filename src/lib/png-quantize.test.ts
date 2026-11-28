import UPNG from 'upng-js'
import { expect, it } from 'vitest'
import { quantizeColors } from './png-quantize'
import { completePng, encodePng } from './png-encode'

it.each([64, 32, 16, 8, 4])('preserves exact alpha values after %i-level quantization and PNG encoding', (levels) => {
  const alpha = [0, 1, 16, 64, 127, 200, 255]
  const source = new Uint8Array(alpha.flatMap((value, i) => [127 + i, 50 + i, 235 - i, value]))
  const reduced = quantizeColors(source, levels)
  expect(source[0]).toBe(127)
  const encoded = encodePng(reduced.buffer, alpha.length, 1)!
  const decoded = new Uint8Array(UPNG.toRGBA8(UPNG.decode(encoded))[0])
  expect(alpha.map((_, index) => decoded[index * 4 + 3])).toEqual(alpha)
})

it('rejects truncated upstream PNG output and encodes tiny images safely', () => {
  const pixels = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 128, 255, 0, 0, 255])
  expect(completePng(UPNG.encode([pixels.buffer], 3, 1, 0))).toBe(false)
  expect(completePng(encodePng(pixels.buffer, 3, 1)!)).toBe(true)
})
