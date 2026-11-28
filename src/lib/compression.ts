import { message, UserError } from '../i18n/messages'
import { withinLimit } from './bytes'
import type { ImageFormat } from './files'
import type { Message } from '../i18n/messages'

export interface Dimensions { width: number; height: number }
export interface EncodedImage extends Dimensions { blob: Blob; quality?: number }
export type EncodeImage = (size: Dimensions, quality?: number) => Promise<Blob>
export type CompressionResult =
  | { status: 'success'; output: EncodedImage; resized: boolean }
  | { status: 'over-limit'; output: EncodedImage; suggestion?: EncodedImage; reason: Message }

export const MIN_JPEG_QUALITY = 0.35
const MAX_JPEG_QUALITY = 0.96

export function assertActive(signal?: AbortSignal) {
  signal?.throwIfAborted()
}

export async function searchJpeg(
  encode: (quality: number) => Promise<Blob>,
  target: number,
  signal?: AbortSignal,
): Promise<{ blob: Blob; quality: number }> {
  const sample = async (quality: number) => {
    assertActive(signal)
    const blob = await encode(quality)
    assertActive(signal)
    if (blob.size === 0 || blob.type !== 'image/jpeg') throw new UserError('JPG 编码失败，请尝试其他图片。')
    return { blob, quality }
  }
  const high = await sample(MAX_JPEG_QUALITY)
  if (withinLimit(high.blob, target)) return high
  const low = await sample(MIN_JPEG_QUALITY)
  if (!withinLimit(low.blob, target)) return low
  let best = low
  let left = MIN_JPEG_QUALITY
  let right = MAX_JPEG_QUALITY
  for (let i = 0; i < 9; i++) {
    const quality = (left + right) / 2
    const candidate = await sample(quality)
    // Only a measured, valid Blob can become the successful output.
    if (withinLimit(candidate.blob, target)) {
      best = candidate
      left = quality
    } else right = quality
  }
  return best
}

export function smallerSize(size: Dimensions, measuredBytes: number, target: number): Dimensions {
  const scale = Math.min(0.8, Math.max(0.1, Math.sqrt(target / measuredBytes) * 0.9))
  return {
    width: Math.max(1, Math.floor(size.width * scale)),
    height: Math.max(1, Math.floor(size.height * scale)),
  }
}

// Smaller candidates are proposals only. The UI must obtain explicit consent
// before turning a suggestion into a downloadable result.
export async function planCompression(
  original: Dimensions,
  format: ImageFormat,
  target: number,
  encode: EncodeImage,
  signal?: AbortSignal,
): Promise<CompressionResult> {
  if (!Number.isSafeInteger(target) || target < 1) throw new UserError('目标大小无效。')
  const atSize = async (size: Dimensions): Promise<EncodedImage> => {
    assertActive(signal)
    const result = format === 'image/jpeg'
      ? await searchJpeg((quality) => encode(size, quality), target, signal)
      : { blob: await encode(size) }
    assertActive(signal)
    if (!result.blob.size || result.blob.type !== format) throw new UserError('图片编码失败，请重试或更换格式。')
    return { ...result, width: size.width, height: size.height }
  }
  const output = await atSize({ width: original.width, height: original.height })
  if (withinLimit(output.blob, target)) return { status: 'success', output, resized: false }
  let previous = output
  // 0.8^64 is below one pixel even for the largest supported source.
  for (let i = 0; i < 64 && (previous.width > 1 || previous.height > 1); i++) {
    const next = smallerSize(previous, previous.blob.size, target)
    const candidate = await atSize(next)
    if (withinLimit(candidate.blob, target)) {
      return { status: 'over-limit', output, suggestion: candidate, reason: failureReason(format) }
    }
    previous = candidate
  }
  return { status: 'over-limit', output, reason: message('{reason} 即使缩至 1 × 1 像素，文件的基本编码开销仍超过上限。', { reason: failureReason(format) }) }
}

function failureReason(format: ImageFormat) {
  return format === 'image/jpeg'
    ? message('保持原像素尺寸、且质量不低于 35% 时，无法达到这个上限。')
    : message('保留透明度、完成无损优化与颜色量化后，原像素尺寸仍无法达到这个上限。')
}
