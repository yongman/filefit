import { createWorker, OEM, PSM } from 'tesseract.js'
import { candidatesFromLines } from './matchers'

self.onmessage = async (event: MessageEvent<{ blob: Blob; width: number; height: number; assetRoot: string }>) => {
  const { blob, width, height, assetRoot } = event.data
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined
  try {
    worker = await createWorker(['eng', 'chi_sim'], OEM.LSTM_ONLY, {
      workerPath: `${assetRoot}/worker.min.js`,
      corePath: `${assetRoot}/core`,
      langPath: `${assetRoot}/lang`,
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: ({ status, progress }) => self.postMessage({ type: 'progress', progress: status === 'recognizing text' ? Math.round(progress * 100) : 0 }),
      errorHandler: () => self.postMessage({ type: 'error' }),
    })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: '150' })
    const { data } = await worker.recognize(blob, {}, { blocks: true, text: false })
    const lines = data.blocks?.flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines)) ?? []
    // Only geometry and category leave this worker; never log or persist text.
    self.postMessage({ type: 'result', candidates: candidatesFromLines(lines, width, height) })
  } catch {
    self.postMessage({ type: 'error' })
  } finally {
    await worker?.terminate()
  }
}
