import { createContext, useContext } from 'react'
import type { Language, Message, Values } from './messages'
import type { MessageKey } from './catalog'

export const LANGUAGE_KEY = 'filefit.language.v1'
export interface I18n {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: MessageKey, values?: Values) => string
  text: (value: Message | null) => string
}
export const I18nContext = createContext<I18n | null>(null)

export function useI18n() {
  const context = useContext(I18nContext)
  if (!context) throw new Error('I18nProvider is required')
  return context
}

export function readLanguage(): Language {
  try { return localStorage.getItem(LANGUAGE_KEY) === 'zh-CN' ? 'zh-CN' : 'en' }
  catch { return 'en' }
}
