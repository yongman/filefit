import { UserError } from '../../i18n/messages'
import type { ImageFormat } from '../../lib/files'

// Encoding from a fresh Canvas already discards the input container. Also
// allowlist the output container, removing optional browser encoder metadata.
export function stripMetadata(bytes: Uint8Array<ArrayBuffer>, format: ImageFormat): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array<ArrayBuffer>[] = []
  if (format === 'image/png') {
    parts.push(bytes.slice(0, 8))
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let position = 8
    let ended = false
    while (position + 12 <= bytes.length) {
      const length = view.getUint32(position)
      const end = position + 12 + length
      if (end > bytes.length) throw new UserError('PNG 编码不完整，请重试。')
      const type = String.fromCharCode(...bytes.subarray(position + 4, position + 8))
      if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(type)) parts.push(bytes.slice(position, end))
      position = end
      if (type === 'IEND') { ended = true; break }
    }
    if (!ended) throw new UserError('PNG 编码不完整，请重试。')
  } else {
    parts.push(bytes.slice(0, 2))
    let position = 2
    let ended = false
    while (position < bytes.length) {
      if (bytes[position] !== 0xff) throw new UserError('JPG 编码不完整，请重试。')
      const start = position
      while (bytes[position] === 0xff) position++
      const marker = bytes[position++]
      if (marker === 0xd9) { parts.push(bytes.slice(start, position)); ended = true; break }
      const length = (bytes[position] << 8) | bytes[position + 1]
      if (length < 2 || position + length > bytes.length) throw new UserError('JPG 编码不完整，请重试。')
      const end = position + length
      // Drop application headers and comments: EXIF, XMP, ICC, COM, etc.
      if (!(marker >= 0xe1 && marker <= 0xef) && marker !== 0xfe && marker !== 0xe0) parts.push(bytes.slice(start, end))
      position = end
      if (marker === 0xda) {
        const scanStart = position
        while (position < bytes.length) {
          if (bytes[position] === 0xff) {
            const next = bytes[position + 1]
            if (next === 0 || (next >= 0xd0 && next <= 0xd7)) { position += 2; continue }
            break
          }
          position++
        }
        parts.push(bytes.slice(scanStart, position))
      }
    }
    if (!ended) throw new UserError('JPG 编码不完整，请重试。')
  }
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) { output.set(part, offset); offset += part.length }
  return output
}
