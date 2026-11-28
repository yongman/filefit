import { expect, it } from 'vitest'
import { formatBytes, KB, MB, toBytes, withinLimit } from './bytes'

it('uses binary units, floors fractional byte limits and formats actual bytes', () => {
  expect(toBytes(200, 'KB')).toBe(204800)
  expect(toBytes(500, 'KB')).toBe(512000)
  expect(toBytes(1, 'MB')).toBe(1048576)
  expect(toBytes(0.001, 'KB')).toBe(1)
  expect(toBytes(0.1, 'KB')).toBe(102)
  expect(KB).toBe(1024)
  expect(MB).toBe(1048576)
  expect(formatBytes(204800)).toBe('200.00 KB · 204,800 B')
})
it.each([0, -1, NaN, Infinity, 102401])('rejects invalid size %s', (value) => {
  expect(() => toBytes(value, 'KB')).toThrow()
})
it('accepts the boundary byte but rejects even one byte over the target', () => {
  expect(withinLimit({ size: 204800 }, 204800)).toBe(true)
  expect(withinLimit({ size: 204801 }, 204800)).toBe(false)
})
