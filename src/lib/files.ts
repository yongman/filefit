import { UserError } from '../i18n/messages'
export type ImageFormat = 'image/jpeg' | 'image/png'

export function detectImageType(bytes: Uint8Array): ImageFormat {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  const png = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length >= 8 && png.every((value, index) => bytes[index] === value)) return 'image/png'
  throw new UserError('文件不是有效的 JPG 或 PNG。请选择这两种格式的图片；请勿只修改文件后缀。')
}

export function containsTransparency(pixels: Uint8ClampedArray | Uint8Array) {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 255) return true
  return false
}

export function needsBackground(hasAlpha: boolean, format: ImageFormat) {
  return hasAlpha && format === 'image/jpeg'
}

export function downloadName(name: string, format: ImageFormat) {
  const stem = name.replace(/\.[^.]*$/, '') || 'image'
  return `${stem}-filefit.${format === 'image/jpeg' ? 'jpg' : 'png'}`
}
