import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { drawRedacted, exportRedacted } from './render'
import { stripMetadata } from './metadata'
import type { Region } from './model'
import type { ImageFormat } from '../../lib/files'

const canvas = (width = 100, height = 80) => createCanvas(width, height) as unknown as HTMLCanvasElement
const region = (edit: Partial<Region> = {}): Region => ({ id: 'mask', kind: 'manual', style: 'solid', enabled: true, x: 20, y: 10, width: 40, height: 30, ...edit })
function source() {
  const value = canvas()
  const context = value.getContext('2d')!
  context.fillStyle = '#ff0000'
  context.fillRect(0, 0, 100, 80)
  context.fillStyle = '#00ff00'
  for (let x = 0; x < 100; x += 2) context.fillRect(x, 0, 1, 80)
  return value
}
const pixel = (value: HTMLCanvasElement, x: number, y: number) => Array.from(value.getContext('2d')!.getImageData(x, y, 1, 1).data)
function pngChunks(bytes: Uint8Array) {
  const chunks: string[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = 8; i + 12 <= bytes.length;) {
    chunks.push(String.fromCharCode(...bytes.subarray(i + 4, i + 8)))
    i += 12 + view.getUint32(i)
  }
  return chunks
}

beforeEach(() => { vi.stubGlobal('document', { createElement: () => canvas(1, 1) }) })
afterEach(() => vi.unstubAllGlobals())

describe('redaction pixels and export', () => {
  it('overwrites every selected pixel opaquely, leaves outside untouched and preserves the source', () => {
    const input = source()
    const output = canvas()
    drawRedacted(output, input, [region({ x: 20.2, y: 10.2, width: 39.4, height: 29.4 })])
    for (let y = 10; y < 40; y++) {
      for (let x = 20; x < 60; x++) expect(pixel(output, x, y)).toEqual([32, 41, 57, 255])
    }
    expect(pixel(output, 19, 10)).toEqual(pixel(input, 19, 10))
    expect(pixel(output, 60, 40)).toEqual(pixel(input, 60, 40))
    expect(pixel(input, 20, 10)).toEqual([0, 255, 0, 255])
  })
  it('pixelation destroys fine detail and disabled regions retain original pixels', () => {
    const input = source()
    const output = canvas()
    drawRedacted(output, input, [region({ style: 'pixelate' })])
    expect(pixel(output, 20, 10)).toEqual(pixel(output, 21, 10))
    expect(pixel(output, 20, 10)).not.toEqual(pixel(input, 20, 10))
    drawRedacted(output, input, [region({ enabled: false })])
    expect(pixel(output, 20, 10)).toEqual(pixel(input, 20, 10))
  })
  it('solid masks cover transparent pixels and clipped boundary regions', () => {
    const input = canvas()
    const output = canvas()
    drawRedacted(output, input, [region({ x: -2, y: -3, width: 8, height: 9 })])
    expect(pixel(output, 0, 0)).toEqual([32, 41, 57, 255])
    expect(pixel(output, 5, 5)).toEqual([32, 41, 57, 255])
    expect(pixel(output, 6, 6)).toEqual([0, 0, 0, 0])
  })
  it.each<ImageFormat>(['image/png', 'image/jpeg'])('reopens %s with flattened masks and no source metadata', async (format) => {
    const input = source()
    const blob = await exportRedacted(input, [region()], format)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const image = await loadImage(Buffer.from(bytes))
    const decoded = canvas()
    decoded.getContext('2d')!.drawImage(image as unknown as CanvasImageSource, 0, 0)
    expect([image.width, image.height]).toEqual([100, 80])
    const color = pixel(decoded, 30, 20)
    expect(color[3]).toBe(255)
    expect(color.slice(0, 3).every((value, i) => Math.abs(value - [32, 41, 57][i]) <= 3)).toBe(true)
    if (format === 'image/png') expect(pngChunks(bytes).every((chunk) => ['IHDR', 'IDAT', 'IEND', 'PLTE', 'tRNS'].includes(chunk))).toBe(true)
    for (const secret of ['Exif', 'tEXt', 'iTXt', 'zTXt', 'source-secret', 'http://ns.adobe.com']) expect(Buffer.from(bytes).includes(secret)).toBe(false)
  })
})

describe('output metadata allowlist', () => {
  it('removes PNG text, EXIF, unknown chunks and trailing embedded data', async () => {
    const png = await exportRedacted(source(), [], 'image/png')
    const bytes = new Uint8Array(await png.arrayBuffer())
    const metadata = ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'zzZZ'].flatMap((type) => {
      const payload = Buffer.from('source-secret')
      const chunk = Buffer.alloc(12 + payload.length)
      chunk.writeUInt32BE(payload.length)
      chunk.write(type, 4)
      chunk.set(payload, 8)
      return Array.from(chunk)
    })
    const injected = new Uint8Array([...bytes.slice(0, 33), ...metadata, ...bytes.slice(33), ...Buffer.from('source-secret')])
    const cleaned = stripMetadata(injected, 'image/png')
    expect(cleaned).toEqual(bytes)
  })
  it('removes JPEG APP/COM headers and trailers without changing image scan data', async () => {
    const jpeg = new Uint8Array(await (await exportRedacted(source(), [], 'image/jpeg')).arrayBuffer())
    const extra = [0xe0, 0xe1, 0xe2, 0xed, 0xfe].flatMap((marker) => {
      const payload = Buffer.from('Exif source-secret')
      return [255, marker, 0, payload.length + 2, ...payload]
    })
    const injected = new Uint8Array([...jpeg.slice(0, 2), ...extra, ...jpeg.slice(2), ...Buffer.from('source-secret')])
    expect(stripMetadata(injected, 'image/jpeg')).toEqual(jpeg)
  })
  it('fails closed on truncated encoder output', () => {
    expect(() => stripMetadata(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), 'image/png')).toThrow('不完整')
    expect(() => stripMetadata(new Uint8Array([255, 216, 255, 225, 255, 255]), 'image/jpeg')).toThrow('不完整')
  })
})
