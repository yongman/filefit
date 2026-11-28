declare module 'upng-js' {
  const UPNG: {
    encode(buffers: ArrayBuffer[], width: number, height: number, colors: number, delays?: number[], forbidPalette?: boolean): ArrayBuffer
    decode(buffer: ArrayBuffer): { width: number; height: number }
    toRGBA8(image: { width: number; height: number }): ArrayBuffer[]
  }
  export default UPNG
}
