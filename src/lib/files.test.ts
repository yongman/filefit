import { expect, it } from 'vitest'
import { containsTransparency, detectImageType, downloadName, needsBackground } from './files'

it('detects image contents rather than trusting filenames or declared MIME', () => {
  expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff]))).toBe('image/jpeg')
  expect(detectImageType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe('image/png')
  expect(() => detectImageType(new TextEncoder().encode('not really a JPEG'))).toThrow('JPG 或 PNG')
  expect(() => detectImageType(new TextEncoder().encode('GIF89a'))).toThrow()
})
it('requires background disclosure for transparent pixels converted to JPG only', () => {
  const alpha = containsTransparency(new Uint8Array([200, 30, 10, 128, 30, 10, 50, 255]))
  expect(alpha).toBe(true)
  expect(needsBackground(alpha, 'image/jpeg')).toBe(true)
  expect(needsBackground(alpha, 'image/png')).toBe(false)
  expect(needsBackground(false, 'image/jpeg')).toBe(false)
  expect(containsTransparency(new Uint8Array([1, 2, 3, 255]))).toBe(false)
})
it('downloads a newly named file with the selected extension', () => {
  expect(downloadName('My photo.PNG', 'image/jpeg')).toBe('My photo-filefit.jpg')
  expect(downloadName('image.jpg', 'image/png')).toBe('image-filefit.png')
})
