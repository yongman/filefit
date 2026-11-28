import { afterEach, expect, it, vi } from 'vitest'
import { english } from './catalog'
import type { MessageKey } from './catalog'
import { errorMessage, message, translate, UserError } from './messages'
import { readLanguage } from './context'

afterEach(() => vi.unstubAllGlobals())

it('requires nonempty English translations with the same interpolation parameters', () => {
  const parameters = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
  for (const [key, translated] of Object.entries(english)) {
    expect(translated.trim(), key).not.toBe('')
    expect(translated, key).not.toMatch(/\p{Script=Han}/u)
    expect(parameters(translated), key).toEqual(parameters(key))
  }
})

it('formats nested error descriptors in the selected language without treating filenames as templates', () => {
  const failure = errorMessage(new UserError('这个文件是空的，请重新选择图片。'))
  const retained = message('{error} 当前仍保留「{name}」及其遮挡区域。', { error: failure, name: '私密-{error}.png' })
  expect(translate('en', retained.key, retained.values)).toBe('This file is empty. Choose another image. “私密-{error}.png” and its redaction regions are still open.')
  expect(translate('zh-CN', retained.key, retained.values)).toBe('这个文件是空的，请重新选择图片。 当前仍保留「私密-{error}.png」及其遮挡区域。')
  const fallback = errorMessage(new Error('An implementation detail in an unknown language'))
  expect(translate('en', fallback.key)).toBe('Processing failed. Try again or choose a smaller image.')
})

it('defaults to English regardless of browser locale and tolerates missing or blocked storage', () => {
  vi.stubGlobal('navigator', { language: 'zh-CN', languages: ['zh-CN'] })
  for (const saved of [null, '', 'invalid', 'zh', 'en', 'zh-CN']) {
    vi.stubGlobal('localStorage', { getItem: () => saved })
    expect(readLanguage()).toBe(saved === 'zh-CN' ? 'zh-CN' : 'en')
  }
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Storage blocked') } })
  expect(readLanguage()).toBe('en')
  vi.stubGlobal('localStorage', undefined)
  expect(readLanguage()).toBe('en')
})

it('renders progress, constraint reasons, and byte limits in both languages', () => {
  const samples: [MessageKey, Record<string, string | number>][] = [
    ['正在生成 {done} / {total} 页', { done: 1, total: 3 }],
    ['识别完成，发现 {count} 处疑似手机号或邮箱。请逐一核对、微调或取消。', { count: 2 }],
    ['成品超出上限 {size}。请降低图片质量、允许缩小像素尺寸或减少页数后重新生成。', { size: '1.00 KB · 1,024 B' }],
    ['第 {page} 页预览，{width} × {height} 像素', { page: 2, width: 600, height: 400 }],
  ]
  for (const [key, values] of samples) {
    expect(translate('en', key, values)).not.toMatch(/\p{Script=Han}/u)
    expect(translate('zh-CN', key, values)).toMatch(/\p{Script=Han}/u)
    expect(translate('en', key, values)).not.toMatch(/\{\w+\}/)
    expect(translate('zh-CN', key, values)).not.toMatch(/\{\w+\}/)
  }
})
