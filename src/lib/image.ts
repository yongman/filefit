import { UserError } from '../i18n/messages'
import { detectImageType, containsTransparency } from './files'
import type { ImageFormat } from './files'
import { neutralizeOrientation, orientedSize, orientationTransform, readOrientation } from './exif'
import { MB } from './bytes'

export interface LocalImage {
  name: string
  bytes: number
  format: ImageFormat
  canvas: HTMLCanvasElement
  preview: Blob
  width: number
  height: number
  hasAlpha: boolean
}

export function canvasBlob(canvas: HTMLCanvasElement, format: ImageFormat, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob || blob.size === 0 || blob.type !== format) reject(new UserError('浏览器未能编码图片，请尝试更小的图片或另一种输出格式。'))
      else resolve(blob)
    }, format, quality)
  })
}

export function context2d(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new UserError('浏览器无法分配图片画布，请关闭其他页面后重试。')
  return context
}

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const image = await createImageBitmap(blob)
      return { source: image, width: image.width, height: image.height, close: () => image.close() }
    } catch { /* Fall back to <img>, including older Safari implementations. */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => { image.src = '' } }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function loadLocalImage(file: File): Promise<LocalImage> {
  if (file.size === 0) throw new UserError('这个文件是空的，请重新选择图片。')
  if (file.size > 100 * MB) throw new UserError('这张图片超过 100 MB，请选择更小的文件。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const format = detectImageType(bytes)
  const orientation = format === 'image/jpeg' ? readOrientation(bytes) : 1
  let image: Awaited<ReturnType<typeof decode>>
  try {
    image = await decode(new Blob([format === 'image/jpeg' ? neutralizeOrientation(bytes) : bytes], { type: format }))
  } catch {
    throw new UserError('图片已损坏或无法解码，请重新导出为 JPG / PNG 后再试。')
  }
  const canvas = document.createElement('canvas')
  try {
    if (image.width * image.height > 64_000_000 || Math.max(image.width, image.height) > 16384) {
      throw new UserError('图片像素过大（最多 6400 万像素，单边 16384），请先用设备相册缩小后重试。')
    }
    const size = orientedSize(image.width, image.height, orientation)
    Object.assign(canvas, size)
    const context = context2d(canvas)
    context.setTransform(...orientationTransform(image.width, image.height, orientation))
    context.drawImage(image.source, 0, 0)
    context.resetTransform()
    const hasAlpha = format === 'image/png' && containsTransparency(context.getImageData(0, 0, size.width, size.height).data)
    const preview = await canvasBlob(canvas, 'image/png')
    return { name: file.name, bytes: file.size, format, canvas, preview, ...size, hasAlpha }
  } catch (error) {
    canvas.width = canvas.height = 0
    throw error
  } finally {
    image.close()
  }
}
