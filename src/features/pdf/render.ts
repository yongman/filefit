import { canvasBlob, context2d } from '../../lib/image'
import { photoGeometry } from './model'
import type { PdfPhoto } from './model'

// Preview and export share the exact crop/rotation transform and white backing.
export function drawPhoto(canvas: HTMLCanvasElement, photo: PdfPhoto, maxEdge?: number) {
  const geometry = photoGeometry(photo, maxEdge)
  Object.assign(canvas, { width: geometry.width, height: geometry.height })
  const context = context2d(canvas)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.setTransform(...geometry.transform)
  context.drawImage(photo.canvas, 0, 0)
  context.resetTransform()
  return geometry
}

export async function encodePhoto(photo: PdfPhoto, quality: number, maxEdge?: number) {
  const canvas = document.createElement('canvas')
  try {
    const { width, height } = drawPhoto(canvas, photo, maxEdge)
    const blob = await canvasBlob(canvas, 'image/jpeg', quality)
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
  } finally {
    canvas.width = canvas.height = 0
  }
}
