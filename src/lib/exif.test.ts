import { describe, expect, it } from 'vitest'
import { neutralizeOrientation, orientedSize, orientationTransform, readOrientation } from './exif'
import type { Orientation } from './exif'
import { exifSegment, orientationLayouts } from '../../tests/fixtures'

function jpeg(orientation: number, little = true) {
  return new Uint8Array([0xff, 0xd8, ...exifSegment(orientation, little), 0xff, 0xd9])
}

describe('EXIF orientation', () => {
  for (const little of [true, false]) {
    it.each([1, 2, 3, 4, 5, 6, 7, 8])(`reads and neutralizes orientation %i (${little ? 'II' : 'MM'})`, (orientation) => {
      const original = jpeg(orientation, little)
      expect(readOrientation(original)).toBe(orientation)
      expect(readOrientation(neutralizeOrientation(original))).toBe(1)
      expect(readOrientation(original)).toBe(orientation)
    })
  }
  it.each([0, 9, 65535])('ignores invalid value %i', (orientation) => {
    expect(readOrientation(jpeg(orientation))).toBe(1)
  })
  it('handles truncated, out-of-bounds and malformed data without reading outside APP1', () => {
    for (let end = 0; end < 36; end++) expect(readOrientation(jpeg(6).slice(0, end))).toBe(1)
    const badOffset = jpeg(6)
    new DataView(badOffset.buffer).setUint32(16, 0xffffffff, true)
    expect(readOrientation(badOffset)).toBe(1)
    const badLength = jpeg(6)
    badLength[5] = 2
    expect(readOrientation(badLength)).toBe(1)
    expect(readOrientation(new Uint8Array([137, 80, 78, 71]))).toBe(1)
  })
  it('does not confuse another APP1 payload with EXIF', () => {
    const bytes = jpeg(6)
    bytes[6] = 0
    expect(readOrientation(bytes)).toBe(1)
  })
  it.each([1, 2, 3, 4, 5, 6, 7, 8] as Orientation[])('places all six test pixels correctly for orientation %i', (orientation) => {
    const { width, height } = orientedSize(3, 2, orientation)
    const [a, b, c, d, e, f] = orientationTransform(3, 2, orientation)
    const grid: string[] = new Array(width * height)
    'ABCDEF'.split('').forEach((letter, index) => {
      const x = index % 3 + 0.5
      const y = Math.floor(index / 3) + 0.5
      grid[Math.floor(b * x + d * y + f) * width + Math.floor(a * x + c * y + e)] = letter
    })
    expect(grid).toEqual(orientationLayouts[orientation - 1])
  })
})
