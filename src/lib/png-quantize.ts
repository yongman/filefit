// Quantize RGB only, keeping every source alpha value exactly. UPNG can then
// choose indexed palettes where possible without flattening transparency.
export function quantizeColors(source: Uint8Array, levels: number) {
  const pixels = new Uint8Array(source)
  const step = 255 / (levels - 1)
  for (let i = 0; i < pixels.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      pixels[i + channel] = Math.round(Math.round(pixels[i + channel] / step) * step)
    }
  }
  return pixels
}
