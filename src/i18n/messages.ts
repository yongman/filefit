import { english } from './catalog'
import type { MessageKey } from './catalog'

export type Language = 'en' | 'zh-CN'
export type Values = Record<string, string | number | Message>
export interface Message { key: MessageKey; values?: Values }

export const message = (key: MessageKey, values?: Values): Message => ({ key, values })

export function translate(language: Language, key: MessageKey, values: Values = {}): string {
  const template = language === 'zh-CN' ? key : english[key]
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name]
    if (value === undefined) return placeholder
    return typeof value === 'object' ? translate(language, value.key, value.values) : String(value)
  })
}

// Store descriptors rather than rendered text so asynchronous errors and results
// always follow the current language, even when it changes during processing.
export class UserError extends Error {
  readonly description: Message
  constructor(key: MessageKey, values?: Values) {
    super(key)
    this.description = message(key, values)
  }
}

export function errorMessage(error: unknown): Message {
  return error instanceof UserError ? error.description : message('处理失败，请重试或选择更小的图片。')
}
