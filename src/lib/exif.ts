export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
type Transform = [number, number, number, number, number, number]

function orientationField(bytes: Uint8Array): { offset: number; little: boolean; value: Orientation } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8) return null
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    if (marker === 0xda || marker === 0xd9) break
    const length = view.getUint16(offset + 2)
    const end = offset + 2 + length
    if (length < 2 || end > bytes.length) break
    if (marker === 0xe1 && length >= 16 &&
      view.getUint32(offset + 4) === 0x45786966 && view.getUint16(offset + 8) === 0) {
      const tiff = offset + 10
      const byteOrder = view.getUint16(tiff)
      if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return null
      const little = byteOrder === 0x4949
      if (view.getUint16(tiff + 2, little) !== 42) return null
      const ifd = tiff + view.getUint32(tiff + 4, little)
      if (ifd < tiff + 8 || ifd + 2 > end) return null
      const count = view.getUint16(ifd, little)
      for (let i = 0; i < count; i++) {
        const field = ifd + 2 + i * 12
        if (field + 12 > end) return null
        if (view.getUint16(field, little) === 0x0112 &&
          view.getUint16(field + 2, little) === 3 && view.getUint32(field + 4, little) === 1) {
          const value = view.getUint16(field + 8, little)
          return value >= 1 && value <= 8 ? { offset: field + 8, little, value: value as Orientation } : null
        }
      }
    }
    offset = end
  }
  return null
}

export function readOrientation(bytes: Uint8Array): Orientation {
  return orientationField(bytes)?.value ?? 1
}

// Decode with Orientation=1, then apply our own matrix once. This also works in
// browsers that automatically orient <img> and ignore imageOrientation: 'none'.
export function neutralizeOrientation(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes)
  const field = orientationField(copy)
  if (field) new DataView(copy.buffer).setUint16(field.offset, 1, field.little)
  return copy
}

export function orientedSize(width: number, height: number, orientation: Orientation) {
  return orientation >= 5 ? { width: height, height: width } : { width, height }
}

export function orientationTransform(width: number, height: number, orientation: Orientation): Transform {
  const transforms: Record<Orientation, Transform> = {
    1: [1, 0, 0, 1, 0, 0],
    2: [-1, 0, 0, 1, width, 0],
    3: [-1, 0, 0, -1, width, height],
    4: [1, 0, 0, -1, 0, height],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, height, 0],
    7: [0, -1, -1, 0, height, width],
    8: [0, -1, 1, 0, 0, width],
  }
  return transforms[orientation]
}
