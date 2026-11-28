import { formatBytes, withinLimit } from '../../lib/bytes'
import { MAX_PAGES } from './model'
import { message, UserError } from '../../i18n/messages'

export interface EncodedPage {
  bytes: Uint8Array
  width: number
  height: number
}
export interface PdfResult { blob: Blob; pageCount: number }

export function checkPdfSize(blob: Pick<Blob, 'size'>, targetBytes?: number) {
  if (targetBytes === undefined) return { status: 'unlimited' as const, message: message('未启用总大小上限，可以下载。') }
  if (!Number.isSafeInteger(targetBytes) || targetBytes < 1) throw new UserError('请输入有效的总大小上限。')
  return withinLimit(blob, targetBytes)
    ? { status: 'within-limit' as const, message: message('已达标，可以下载。') }
    : {
      status: 'over-limit' as const,
      message: message('成品超出上限 {size}。请降低图片质量、允许缩小像素尺寸或减少页数后重新生成。', { size: formatBytes(blob.size - targetBytes) }),
    }
}

export async function assemblePdf(
  pageCount: number,
  encodePage: (index: number) => Promise<EncodedPage>,
  options: { signal?: AbortSignal; onProgress?: (completed: number) => void } = {},
): Promise<PdfResult> {
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > MAX_PAGES) throw new UserError('请选择 1–{max} 张照片。', { max: MAX_PAGES })
  options.signal?.throwIfAborted()
  // This sizeable dependency is fetched only after the user requests a PDF.
  const { PDFDocument } = await import('pdf-lib')
  options.signal?.throwIfAborted()
  const document = await PDFDocument.create()
  document.setCreator('FileFit')
  document.setProducer('FileFit')
  for (let i = 0; i < pageCount; i++) {
    options.signal?.throwIfAborted()
    const encoded = await encodePage(i)
    options.signal?.throwIfAborted()
    if (!encoded.bytes.length || ![encoded.width, encoded.height].every((v) => Number.isSafeInteger(v) && v > 0 && v <= 16384)) {
      throw new UserError('页面编码失败，请检查图片或允许缩小尺寸后重试。')
    }
    const image = await document.embedJpg(encoded.bytes)
    // 96 dpi, image-sized pages; mixed orientations never acquire extra margins.
    const page = document.addPage([encoded.width * 0.75, encoded.height * 0.75])
    page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
    options.onProgress?.(i + 1)
    // Yield between pages to paint progress and let cancellation take effect.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  options.signal?.throwIfAborted()
  const bytes = await document.save()
  options.signal?.throwIfAborted()
  return { blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), pageCount: document.getPageCount() }
}
