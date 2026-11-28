import { canvasBlob, context2d } from '../../lib/image'
import type { ImageFormat } from '../../lib/files'
import { clipRect } from './model'
import type { Region } from './model'
import { stripMetadata } from './metadata'

export function drawRedacted(canvas: HTMLCanvasElement, source: HTMLCanvasElement, regions: Region[], maxEdge?: number, jpeg = false) {
  const scale = Math.min(1, (maxEdge ?? Infinity) / Math.max(source.width, source.height))
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const context = context2d(canvas)
  if (jpeg) { context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height) }
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  for (const region of regions) {
    if (!region.enabled) continue
    const original = clipRect(region, source.width, source.height)
    const rect = clipRect({ x: original.x * scale, y: original.y * scale, width: original.width * scale, height: original.height * scale }, canvas.width, canvas.height)
    if (!rect.width || !rect.height) continue
    const { x, y, width, height } = rect
    let tile: HTMLCanvasElement | undefined
    try {
      if (region.style === 'pixelate') {
        tile = document.createElement('canvas')
        // Coarse blocks; never fall back to retaining the original pixels.
        tile.width = Math.max(1, Math.floor(width / Math.max(1, 24 * scale)))
        tile.height = Math.max(1, Math.floor(height / Math.max(1, 24 * scale)))
        const tileContext = context2d(tile)
        tileContext.fillStyle = '#202939'
        tileContext.fillRect(0, 0, tile.width, tile.height)
        tileContext.drawImage(canvas, x, y, width, height, 0, 0, tile.width, tile.height)
      }
      context.fillStyle = '#202939'
      context.fillRect(x, y, width, height)
      if (tile) {
        context.imageSmoothingEnabled = false
        context.drawImage(tile, x, y, width, height)
        context.imageSmoothingEnabled = true
      }
    } finally {
      if (tile) tile.width = tile.height = 0
    }
  }
}

export async function exportRedacted(source: HTMLCanvasElement, regions: Region[], format: ImageFormat) {
  const canvas = document.createElement('canvas')
  try {
    drawRedacted(canvas, source, regions, undefined, format === 'image/jpeg')
    const encoded = await canvasBlob(canvas, format, 0.95)
    return new Blob([stripMetadata(new Uint8Array(await encoded.arrayBuffer()), format)], { type: format })
  } finally {
    canvas.width = canvas.height = 0
  }
}
