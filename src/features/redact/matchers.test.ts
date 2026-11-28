import { describe, expect, it } from 'vitest'
import { candidatesFromLines, matchSensitiveText } from './matchers'

describe('local sensitive text rules', () => {
  it.each(['13800138000', '+86 138 0013 8000', '139-1234-5678', '+1 (415) 555-0123', '415.555.0123', '+44 7700 900123'])('recognizes phone %s once', (text) => {
    expect(matchSensitiveText(text)).toEqual([{ kind: 'phone', start: 0, end: text.length }])
  })
  it.each(['Person.Name+tag@example.co.uk', 'a@b.cn', 'support_2@example.com'])('recognizes email %s', (text) => {
    expect(matchSensitiveText(text)).toEqual([{ kind: 'email', start: 0, end: text.length }])
  })
  it.each(['12345678901234567890', '订单号 ABC202611280009', 'test@localhost', '12800138000', '138001380000', 'hello world'])('does not invent matches for %s', (text) => {
    expect(matchSensitiveText(text)).toEqual([])
  })
  it('returns stable offsets for multiple matches and repeated calls', () => {
    const text = '电话：13800138000；邮箱 a@b.cn'
    const matches = [{ kind: 'phone', start: 3, end: 14 }, { kind: 'email', start: 18, end: 24 }]
    expect(matchSensitiveText(text)).toEqual(matches)
    expect(matchSensitiveText(text)).toEqual(matches)
  })
  it('unions split OCR words, pads outward, clips boundaries and never returns text', () => {
    const words = ['person', '@', 'example', '.', 'com'].map((text, i) => ({ text, bbox: { x0: i * 20, x1: i * 20 + 18, y0: 1, y1: 18 } }))
    expect(candidatesFromLines([{ words }], 100, 20)).toEqual([{ kind: 'email', x: 0, y: 0, width: 100, height: 20 }])
    expect(candidatesFromLines([{ words: [
      { text: '138', bbox: { x0: 10, x1: 40, y0: 20, y1: 40 } },
      { text: '0013', bbox: { x0: 45, x1: 85, y0: 20, y1: 40 } },
      { text: '8000', bbox: { x0: 90, x1: 130, y0: 20, y1: 40 } },
    ] }], 200, 100)).toEqual([{ kind: 'phone', x: 7, y: 17, width: 126, height: 26 }])
  })
  it('preserves geometry offsets after a non-BMP label', () => {
    expect(candidatesFromLines([{ words: [
      { text: '📧', bbox: { x0: 0, y0: 0, x1: 15, y1: 20 } },
      { text: 'a@b.cn', bbox: { x0: 30, y0: 0, x1: 90, y1: 20 } },
    ] }], 100, 30)).toEqual([{ kind: 'email', x: 27, y: 0, width: 66, height: 23 }])
  })
})
