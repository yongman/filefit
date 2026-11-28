import { quantizeColors } from '../lib/png-quantize'
import { encodePng } from '../lib/png-encode'

self.onmessage = (event: MessageEvent<{ pixels: ArrayBuffer; width: number; height: number; target: number }>) => {
  try {
    const { pixels, width, height, target } = event.data
    let best: ArrayBuffer | undefined
    // Start lossless. RGB quantization is disclosed in the output settings.
    for (const levels of [0, 64, 32, 16, 8, 4]) {
      const data = levels ? quantizeColors(new Uint8Array(pixels), levels).buffer : pixels
      const candidate = encodePng(data, width, height)
      if (!candidate) continue
      if (!best || candidate.byteLength < best.byteLength) best = candidate
      if (best.byteLength <= target) break
    }
    self.postMessage({ buffer: best }, { transfer: best ? [best] : [] })
  } catch {
    self.postMessage({ error: 'PNG 优化失败，请尝试 JPG 或使用更小的图片。' })
  }
}
