import { expect, it, vi } from 'vitest'
import { MIN_JPEG_QUALITY, planCompression, searchJpeg } from './compression'

const blob = (size: number, type = 'image/jpeg') => new Blob([new Uint8Array(size)], { type })

it('finds the highest sampled JPEG quality while enforcing measured Blob size', async () => {
  const sizes: number[] = []
  const result = await searchJpeg(async (quality) => {
    sizes.push(quality)
    return blob(Math.ceil(quality * 10000))
  }, 6000)
  expect(result.blob.size).toBeLessThanOrEqual(6000)
  expect(result.quality).toBeGreaterThan(0.598)
  expect(result.quality).toBeLessThanOrEqual(0.6)
  expect(sizes).toHaveLength(11)
})
it('keeps original dimensions when full quality fits exactly', async () => {
  const encode = vi.fn(async () => blob(200))
  const result = await planCompression({ width: 800, height: 600 }, 'image/jpeg', 200, encode)
  expect(result.status).toBe('success')
  expect(result.output).toMatchObject({ width: 800, height: 600 })
  expect(encode).toHaveBeenCalledTimes(1)
})
it('passes only serializable dimensions to the encoder even when the source has other fields', async () => {
  const source = { width: 10, height: 10, canvas: { opaque: true } }
  const encode = vi.fn(async () => blob(100, 'image/png'))
  await planCompression(source, 'image/png', 200, encode)
  expect(encode).toHaveBeenCalledWith({ width: 10, height: 10 })
})
it('returns over-limit and a measured suggestion without silently replacing the original', async () => {
  const result = await planCompression({ width: 1000, height: 500 }, 'image/jpeg', 10000,
    async (size, quality = 1) => blob(Math.ceil(size.width * size.height * quality)))
  expect(result.status).toBe('over-limit')
  expect(result.output.width).toBe(1000)
  expect(result.output.height).toBe(500)
  expect(result.output.quality).toBe(MIN_JPEG_QUALITY)
  expect(result.output.blob.size).toBeGreaterThan(10000)
  if (result.status !== 'over-limit') throw new Error('Expected proposal')
  expect(result.suggestion?.width).toBeLessThan(1000)
  expect(result.suggestion?.blob.size).toBeLessThanOrEqual(10000)
  expect(result.reason.key).toContain('原像素尺寸')
})
it('provides an actionable constraint reason even when 1x1 cannot fit', async () => {
  const result = await planCompression({ width: 4, height: 2 }, 'image/png', 1, async () => blob(70, 'image/png'))
  expect(result.status).toBe('over-limit')
  if (result.status !== 'over-limit') throw new Error('Expected failure')
  expect(result.suggestion).toBeUndefined()
  expect(result.reason.key).toContain('1 × 1')
})
it('never returns an oversized successful candidate for discontinuous encoders', async () => {
  const result = await searchJpeg(async (quality) => blob(quality > 0.5 ? 1001 : 1000), 1000)
  expect(result.blob.size).toBe(1000)
  expect(result.quality).toBeLessThanOrEqual(0.5)
})
it('rejects empty or unexpected-format encoder output', async () => {
  await expect(searchJpeg(async () => blob(0), 1000)).rejects.toThrow('编码失败')
  await expect(searchJpeg(async () => blob(50, 'image/png'), 1000)).rejects.toThrow('编码失败')
  await expect(planCompression({ width: 2, height: 2 }, 'image/png', 1000, async () => blob(50))).rejects.toThrow('编码失败')
})
it('stops stale work after cancellation', async () => {
  const controller = new AbortController()
  const encode = vi.fn(async () => { controller.abort(); return blob(1000) })
  await expect(searchJpeg(encode, 200, controller.signal)).rejects.toThrow()
  expect(encode).toHaveBeenCalledTimes(1)
})
