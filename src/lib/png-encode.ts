import UPNG from 'upng-js'

export function completePng(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const end = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]
  return bytes.length >= 45 && end.every((value, index) => bytes[bytes.length - 12 + index] === value)
}

export function encodePng(pixels: ArrayBuffer, width: number, height: number) {
  // UPNG 2.1 allocates raw bytes + 100 for output. Tiny indexed images can
  // overflow that allocation due to palette overhead; use truecolor for them.
  const encoded = UPNG.encode([pixels], width, height, 0, undefined, width * height < 1024)
  // Never accept a truncated result; callers retain the native Canvas encoding.
  return completePng(encoded) ? encoded : undefined
}
