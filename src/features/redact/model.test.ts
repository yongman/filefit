import { describe, expect, it } from 'vitest'
import { clipRect, moveRect, resizeRect } from './model'

describe('redaction geometry', () => {
  it('clips all edges, normalizes reverse drags, and includes fractional edge pixels', () => {
    expect(clipRect({ x: -20, y: -10, width: 150, height: 80 }, 100, 50)).toEqual({ x: 0, y: 0, width: 100, height: 50 })
    expect(clipRect({ x: 70.8, y: 40.1, width: -30.2, height: -20.8 }, 100, 50)).toEqual({ x: 40, y: 19, width: 31, height: 22 })
    expect(clipRect({ x: 101, y: 60, width: 10, height: 10 }, 100, 50)).toEqual({ x: 100, y: 50, width: 0, height: 0 })
  })
  it('rejects non-finite values and handles degenerate rectangles', () => {
    expect(clipRect({ x: NaN, y: 0, width: 1, height: 1 }, 20, 20)).toEqual({ x: 0, y: 0, width: 0, height: 0 })
    expect(clipRect({ x: 5, y: 4, width: 0, height: 0 }, 20, 20)).toEqual({ x: 5, y: 4, width: 0, height: 0 })
  })
  it('moves within image bounds without shrinking the region', () => {
    const rect = { x: 20, y: 10, width: 30, height: 20 }
    expect(moveRect(rect, 100, -100, 100, 50)).toEqual({ x: 70, y: 0, width: 30, height: 20 })
    expect(moveRect(rect, -100, 100, 100, 50)).toEqual({ x: 0, y: 30, width: 30, height: 20 })
  })
})

describe.each(['nw', 'ne', 'sw', 'se'])('%s off-center corner resize', (corner) => {
  const original = { x: 100, y: 100, width: 200, height: 100 }
  const west = corner.includes('w')
  const north = corner.includes('n')
  // Grab inside the handle rather than at the true corner, with fractional
  // image coordinates as produced by a scaled preview.
  const start = { x: west ? 107.25 : 292.75, y: north ? 111.5 : 188.5 }

  it('does not snap either edge when the pointer has not moved', () => {
    expect(resizeRect(original, corner, start, start, 1000, 600)).toEqual(original)
  })
  it('preserves the entire vertical span during a horizontal drag and rounds outwards', () => {
    const current = { ...start, x: start.x + (west ? -30.25 : 30.25) }
    expect(resizeRect(original, corner, start, current, 1000, 600)).toEqual({
      x: west ? 69 : 100, y: 100, width: 231, height: 100,
    })
  })
  it('preserves the entire horizontal span during a vertical drag and rounds outwards', () => {
    const current = { ...start, y: start.y + (north ? -30.25 : 30.25) }
    expect(resizeRect(original, corner, start, current, 1000, 600)).toEqual({
      x: 100, y: north ? 69 : 100, width: 200, height: 131,
    })
  })
  it('clips outward drags to the image edges while keeping the opposite corner anchored', () => {
    const current = { x: start.x + (west ? -2000 : 2000), y: start.y + (north ? -2000 : 2000) }
    expect(resizeRect(original, corner, start, current, 1000, 600)).toEqual({
      x: west ? 0 : 100, y: north ? 0 : 100, width: west ? 300 : 900, height: north ? 200 : 500,
    })
  })
  it('normalizes a drag across the opposite corner and includes fractional edge pixels', () => {
    const current = { x: start.x + (west ? 250.25 : -250.25), y: start.y + (north ? 150.25 : -150.25) }
    expect(resizeRect(original, corner, start, current, 1000, 600)).toEqual({
      x: west ? 300 : 49, y: north ? 200 : 49, width: 51, height: 51,
    })
  })
})
