import { readFile } from 'node:fs/promises'
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { expect, it, vi } from 'vitest'
import { KB } from '../../lib/bytes'
import { assemblePdf, checkPdfSize } from './pdf'
import { translate } from '../../i18n/messages'

const jpeg = new Uint8Array(await readFile(new URL('../../../tests/fixtures/pdf-grid.jpg', import.meta.url)))
const encode = async () => ({ bytes: jpeg, width: 3, height: 2 })

it('writes a readable mixed-orientation PDF in input order and measures the final serialized bytes', async () => {
  const sizes = [[600, 400], [400, 600], [200, 300]]
  const order: number[] = []
  const onProgress = vi.fn()
  const result = await assemblePdf(3, async (index) => {
    order.push(index)
    return { bytes: jpeg, width: sizes[index][0], height: sizes[index][1] }
  }, { onProgress })
  const bytes = new Uint8Array(await result.blob.arrayBuffer())
  const parsed = await PDFDocument.load(bytes)
  expect(parsed.getPageCount()).toBe(3)
  expect(result.pageCount).toBe(3)
  expect(parsed.getPages().map((page) => page.getSize())).toEqual([
    { width: 450, height: 300 }, { width: 300, height: 450 }, { width: 150, height: 225 },
  ])
  const objects = parsed.getPages()[0].node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
  const image = objects.lookup(objects.keys()[0])
  if (!(image instanceof PDFRawStream)) throw new Error('Expected an embedded image stream')
  expect(image.getContents()).toEqual(jpeg)
  expect(result.blob.type).toBe('application/pdf')
  expect(result.blob.size).toBe(bytes.byteLength)
  expect(new TextDecoder().decode(bytes.subarray(0, 8))).toMatch(/^%PDF-/)
  expect(order).toEqual([0, 1, 2])
  expect(onProgress.mock.calls).toEqual([[1], [2], [3]])
  expect(checkPdfSize(result.blob, bytes.length).status).toBe('within-limit')
  expect(checkPdfSize(result.blob, bytes.length - 1).status).toBe('over-limit')
})

it('includes PDF overhead in size validation even when all JPEG bytes fit the target', async () => {
  const { blob } = await assemblePdf(2, encode)
  expect(blob.size).toBeGreaterThan(jpeg.length * 2)
  const check = checkPdfSize(blob, jpeg.length * 2)
  expect(check.status).toBe('over-limit')
  const chinese = translate('zh-CN', check.message.key, check.message.values)
  const english = translate('en', check.message.key, check.message.values)
  expect(chinese).toContain('降低图片质量')
  expect(chinese).toContain('缩小像素尺寸')
  expect(chinese).toContain('减少页数')
  expect(english).toContain('Lower image quality')
  expect(english).toContain('allow smaller dimensions')
  expect(english).toContain('use fewer pages')
})

it('allows an unlimited PDF or an exact boundary but blocks even one excess byte', () => {
  const blob = new Blob([new Uint8Array(500 * KB)])
  expect(checkPdfSize(blob).status).toBe('unlimited')
  expect(checkPdfSize(blob, 500 * KB).status).toBe('within-limit')
  expect(checkPdfSize(blob, 500 * KB - 1).status).toBe('over-limit')
  for (const target of [0, -1, NaN, Infinity, 2.5]) expect(() => checkPdfSize(blob, target)).toThrow('上限')
})

it('rejects empty/oversized page sets, empty encodings, and invalid page dimensions', async () => {
  for (const count of [0, -1, 51, 1.5]) await expect(assemblePdf(count, encode)).rejects.toThrow('照片')
  await expect(assemblePdf(1, async () => ({ bytes: new Uint8Array(), width: 3, height: 2 }))).rejects.toThrow('编码')
  await expect(assemblePdf(1, async () => ({ bytes: jpeg, width: 0, height: 2 }))).rejects.toThrow('编码')
  await expect(assemblePdf(1, async () => ({ bytes: new Uint8Array([1, 2, 3]), width: 3, height: 2 }))).rejects.toThrow()
})

it('propagates a page failure instead of returning an incomplete PDF', async () => {
  const encoder = vi.fn(async (index) => {
    if (index === 1) throw new Error('broken page')
    return encode()
  })
  await expect(assemblePdf(3, encoder)).rejects.toThrow('broken page')
  expect(encoder).toHaveBeenCalledTimes(2)
})

it('cancels both before work and after an asynchronous page encoder without returning a stale document', async () => {
  const before = new AbortController()
  before.abort()
  const encoder = vi.fn(encode)
  await expect(assemblePdf(1, encoder, { signal: before.signal })).rejects.toThrow()
  expect(encoder).not.toHaveBeenCalled()
  const during = new AbortController()
  const interrupted = vi.fn(async () => { during.abort(); return encode() })
  await expect(assemblePdf(2, interrupted, { signal: during.signal })).rejects.toThrow()
  expect(interrupted).toHaveBeenCalledTimes(1)
})
