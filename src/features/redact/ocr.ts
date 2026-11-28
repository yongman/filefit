import { UserError } from '../../i18n/messages'
import { canvasBlob, context2d } from '../../lib/image'
import { clipRect } from './model'
import type { Candidate } from './matchers'

export async function recognizeLocal(source: HTMLCanvasElement, signal: AbortSignal, onProgress: (progress: number) => void): Promise<Candidate[]> {
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 2400 / Math.max(source.width, source.height))
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  let blob: Blob
  const { width, height } = canvas
  try {
    const context = context2d(canvas)
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(source, 0, 0, width, height)
    blob = await canvasBlob(canvas, 'image/png')
  } finally { canvas.width = canvas.height = 0 }
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    // An owned parent worker also owns Tesseract's nested worker. Terminating
    // it cancels initialization, stalled model loads, and recognition alike.
    const worker = new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); worker.terminate() }
    const fail = () => { cleanup(); reject(new UserError('本地识别暂不可用（离线、模型加载失败或超时）。请继续手动遮挡。')) }
    const abort = () => { cleanup(); reject(new DOMException('Cancelled', 'AbortError')) }
    const timer = setTimeout(fail, 90_000)
    worker.onerror = (event) => { event.preventDefault(); fail() }
    worker.onmessage = (event: MessageEvent<{ type: string; progress: number; candidates: Candidate[] }>) => {
      if (event.data.type === 'progress') onProgress(event.data.progress)
      if (event.data.type === 'error') fail()
      if (event.data.type === 'result') {
        const candidates = event.data.candidates.map((candidate) => ({
          kind: candidate.kind,
          ...clipRect({
            x: candidate.x * source.width / width, y: candidate.y * source.height / height,
            width: candidate.width * source.width / width, height: candidate.height * source.height / height,
          }, source.width, source.height),
        }))
        cleanup()
        resolve(candidates)
      }
    }
    signal.addEventListener('abort', abort, { once: true })
    worker.postMessage({ blob, width, height, assetRoot: new URL(`${import.meta.env.BASE_URL}ocr`, location.origin).href })
  })
}
