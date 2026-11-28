import { UserError } from '../../i18n/messages'
import { orientedSize, orientationTransform } from '../../lib/exif'

export type QuarterTurn = 0 | 1 | 2 | 3
export interface Crop { top: number; right: number; bottom: number; left: number }
export interface PhotoEdit {
  width: number
  height: number
  rotation: QuarterTurn
  // Integer pixels in the displayed (rotated, EXIF-normalized) coordinate space.
  crop: Crop
}
export interface PdfPhoto extends PhotoEdit {
  id: string
  name: string
  canvas: HTMLCanvasElement
}
export const EMPTY_CROP: Crop = { top: 0, right: 0, bottom: 0, left: 0 }
export const MAX_PAGES = 50
export const MAX_TOTAL_PIXELS = 64_000_000
const orientations = [1, 6, 3, 8] as const

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= items.length || to >= items.length) return next
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function rotatedSize(photo: PhotoEdit) {
  return orientedSize(photo.width, photo.height, orientations[photo.rotation])
}

// Move the crop with the pixels so a rotation preserves the selected content.
export function rotatePhoto<T extends PhotoEdit>(photo: T, direction: 1 | -1): T {
  const { top, right, bottom, left } = photo.crop
  return {
    ...photo,
    rotation: ((photo.rotation + direction + 4) % 4) as QuarterTurn,
    crop: direction === 1
      ? { top: left, right: top, bottom: right, left: bottom }
      : { top: right, right: bottom, bottom: left, left: top },
  }
}

export function cropMaximum(photo: PhotoEdit, edge: keyof Crop) {
  const size = rotatedSize(photo)
  const opposite = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' } as const
  return (edge === 'top' || edge === 'bottom' ? size.height : size.width) - photo.crop[opposite[edge]] - 1
}

export function setCrop<T extends PhotoEdit>(photo: T, edge: keyof Crop, value: number): T {
  const pixels = Number.isFinite(value) ? Math.round(value) : 0
  return { ...photo, crop: { ...photo.crop, [edge]: Math.max(0, Math.min(cropMaximum(photo, edge), pixels)) } }
}

export function photoGeometry(photo: PhotoEdit, maxEdge?: number) {
  const size = rotatedSize(photo)
  const { top, right, bottom, left } = photo.crop
  const width = size.width - left - right
  const height = size.height - top - bottom
  if (![photo.width, photo.height, width, height].every((v) => Number.isSafeInteger(v) && v > 0) ||
    !Object.values(photo.crop).every((v) => Number.isSafeInteger(v) && v >= 0) ||
    (maxEdge !== undefined && (!Number.isSafeInteger(maxEdge) || maxEdge < 1))) {
    throw new UserError('裁边或图片尺寸无效，请重置裁边后再试。')
  }
  const scale = maxEdge === undefined ? 1 : Math.min(1, maxEdge / Math.max(width, height))
  const outputWidth = Math.max(1, Math.round(width * scale))
  const outputHeight = Math.max(1, Math.round(height * scale))
  const sx = outputWidth / width
  const sy = outputHeight / height
  const [a, b, c, d, e, f] = orientationTransform(photo.width, photo.height, orientations[photo.rotation])
  return {
    width: outputWidth,
    height: outputHeight,
    transform: [a * sx, b * sy, c * sx, d * sy, (e - left) * sx, (f - top) * sy] as [number, number, number, number, number, number],
  }
}
