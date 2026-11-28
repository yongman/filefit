export function exifSegment(orientation: number, little = true): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(36)
  const view = new DataView(bytes.buffer)
  bytes.set([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0])
  view.setUint16(10, little ? 0x4949 : 0x4d4d)
  view.setUint16(12, 42, little)
  view.setUint32(14, 8, little)
  view.setUint16(18, 1, little)
  view.setUint16(20, 0x0112, little)
  view.setUint16(22, 3, little)
  view.setUint32(24, 1, little)
  view.setUint16(28, orientation, little)
  return bytes
}

export const orientationLayouts = [
  ['A', 'B', 'C', 'D', 'E', 'F'],
  ['C', 'B', 'A', 'F', 'E', 'D'],
  ['F', 'E', 'D', 'C', 'B', 'A'],
  ['D', 'E', 'F', 'A', 'B', 'C'],
  ['A', 'D', 'B', 'E', 'C', 'F'],
  ['D', 'A', 'E', 'B', 'F', 'C'],
  ['F', 'C', 'E', 'B', 'D', 'A'],
  ['C', 'F', 'B', 'E', 'A', 'D'],
]
