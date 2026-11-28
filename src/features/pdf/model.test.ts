import { expect, it } from 'vitest'
import { EMPTY_CROP, moveItem, photoGeometry, rotatePhoto, setCrop } from './model'
import type { PhotoEdit, QuarterTurn } from './model'

const photo: PhotoEdit = { width: 4, height: 3, rotation: 0, crop: { ...EMPTY_CROP } }

// Project a labeled 4×3 raster through the canvas matrix to verify pixel placement.
function raster(edit: PhotoEdit) {
  const { width, height, transform: [a, b, c, d, e, f] } = photoGeometry(edit)
  const result = new Array<string>(width * height)
  Array.from('ABCDEFGHIJKL').forEach((pixel, index) => {
    const x = index % 4 + 0.5
    const y = Math.floor(index / 4) + 0.5
    const ox = Math.floor(a * x + c * y + e)
    const oy = Math.floor(b * x + d * y + f)
    if (ox >= 0 && ox < width && oy >= 0 && oy < height) result[oy * width + ox] = pixel
  })
  return result.join('')
}

it('moves pages in both directions without changing the original list or identities', () => {
  const pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const reordered = moveItem(pages, 2, 0)
  expect(reordered.map((v) => v.id)).toEqual(['c', 'a', 'b'])
  expect(reordered[0]).toBe(pages[2])
  expect(moveItem(reordered, 0, 2)).toEqual(pages)
  expect(pages.map((v) => v.id)).toEqual(['a', 'b', 'c'])
  for (const [from, to] of [[-1, 0], [0, 3], [0.5, 1], [1, NaN]]) expect(moveItem(pages, from, to)).toEqual(pages)
  expect(moveItem([], 0, 1)).toEqual([])
})

it.each([
  [0, 'EFGIJK', 3, 2],
  [1, 'JFKGLH', 2, 3],
  [2, 'HGFDCB', 3, 2],
  [3, 'CGBFAE', 2, 3],
] as const)('crops the displayed top/right edges with rotation %i', (rotation, expected, width, height) => {
  const edit = { ...photo, rotation, crop: { top: 1, right: 1, bottom: 0, left: 0 } }
  expect(raster(edit)).toBe(expected)
  expect(photoGeometry(edit)).toMatchObject({ width, height })
})

it('keeps the exact cropped content through clockwise and counterclockwise rotations', () => {
  const edit = { ...photo, crop: { top: 1, left: 1, right: 0, bottom: 0 } }
  expect(raster(edit)).toBe('FGHJKL')
  const turned = rotatePhoto(edit, 1)
  expect(raster(turned)).toBe('JFKGLH')
  expect(rotatePhoto(turned, -1)).toEqual(edit)
  let fullTurn = edit
  for (let i = 0; i < 4; i++) fullTurn = rotatePhoto(fullTurn, 1)
  expect(fullTurn).toEqual(edit)
  expect(rotatePhoto(photo, -1).rotation).toBe(3)
})

it('clamps all margins to leave at least one pixel and handles invalid slider input', () => {
  for (const rotation of [0, 1, 2, 3] as QuarterTurn[]) {
    let edit = { ...photo, rotation }
    for (const edge of ['top', 'right', 'bottom', 'left'] as const) edit = setCrop(edit, edge, 1000)
    expect(photoGeometry(edit)).toMatchObject({ width: 1, height: 1 })
  }
  expect(setCrop(photo, 'top', -1).crop.top).toBe(0)
  expect(setCrop(photo, 'left', NaN).crop.left).toBe(0)
  expect(setCrop(photo, 'left', 1.8).crop.left).toBe(2)
  expect(photo.crop).toEqual(EMPTY_CROP)
})

it('preserves dimensions by default and downsamples only to an explicit maximum without upscaling', () => {
  const large = { ...photo, width: 1800, height: 1200 }
  expect(photoGeometry(large)).toMatchObject({ width: 1800, height: 1200 })
  expect(photoGeometry(large, 1600)).toMatchObject({ width: 1600, height: 1067 })
  expect(photoGeometry(rotatePhoto(large, 1), 800)).toMatchObject({ width: 533, height: 800 })
  expect(photoGeometry(photo, 1600)).toMatchObject({ width: 4, height: 3 })
})

it('rejects invalid crop rectangles and non-finite or zero resize constraints', () => {
  expect(() => photoGeometry({ ...photo, crop: { ...EMPTY_CROP, left: 4 } })).toThrow('裁边')
  expect(() => photoGeometry({ ...photo, crop: { ...EMPTY_CROP, top: -1 } })).toThrow('裁边')
  for (const max of [0, NaN, Infinity, 1.5]) expect(() => photoGeometry(photo, max)).toThrow('尺寸')
})
