import { describe, expect, it } from 'vitest'
import { clipRect, moveRect } from './model'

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
