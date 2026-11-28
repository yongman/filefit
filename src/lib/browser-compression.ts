import { UserError } from '../i18n/messages'
import { canvasBlob, context2d } from './image'
import type { LocalImage } from './image'
import type { ImageFormat } from './files'
import { assertActive, planCompression } from './compression'

export async function compressLocalImage(
  image: LocalImage,
  format: ImageFormat,
  target: number,
  background: string,
  signal: AbortSignal,
) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 0
  let worker: Worker | undefined
  const stop = () => worker?.terminate()
  signal.addEventListener('abort', stop, { once: true })
  try {
    return await planCompression({ width: image.width, height: image.height }, format, target, async (size, quality) => {
      assertActive(signal)
      if (canvas.width !== size.width || canvas.height !== size.height) {
        Object.assign(canvas, size)
        const context = context2d(canvas)
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
        if (format === 'image/jpeg') {
          context.fillStyle = background
          context.fillRect(0, 0, size.width, size.height)
        }
        context.drawImage(image.canvas, 0, 0, size.width, size.height)
      }
      const native = await canvasBlob(canvas, format, quality)
      assertActive(signal)
      if (format === 'image/jpeg' || native.size <= target) return native
      worker ??= new Worker(new URL('../workers/png.worker.ts', import.meta.url), { type: 'module' })
      const pngWorker = worker
      const pixels = context2d(canvas).getImageData(0, 0, size.width, size.height).data
      const buffer = await new Promise<ArrayBuffer | undefined>((resolve, reject) => {
        const abort = () => reject(signal.reason ?? new DOMException('Cancelled', 'AbortError'))
        const cleanup = () => {
          signal.removeEventListener('abort', abort)
          pngWorker.onmessage = null
          pngWorker.onerror = null
        }
        pngWorker.onmessage = (event: MessageEvent<{ buffer?: ArrayBuffer; error?: string }>) => {
          cleanup()
          if (event.data.error) reject(new UserError('PNG 优化失败，请尝试 JPG 或使用更小的图片。'))
          else resolve(event.data.buffer)
        }
        pngWorker.onerror = () => {
          cleanup()
          reject(new UserError('PNG 优化模块无法加载，请刷新页面或改用 JPG。'))
        }
        signal.addEventListener('abort', abort, { once: true })
        pngWorker.postMessage({ pixels: pixels.buffer, width: size.width, height: size.height, target }, [pixels.buffer])
      })
      if (!buffer) return native
      const optimized = new Blob([buffer], { type: 'image/png' })
      return optimized.size < native.size ? optimized : native
    }, signal)
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
    canvas.width = canvas.height = 0
  }
}
