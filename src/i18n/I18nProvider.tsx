import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { I18nContext, LANGUAGE_KEY, readLanguage } from './context'
import { translate } from './messages'
import type { Language, Message, Values } from './messages'
import type { MessageKey } from './catalog'

export default function I18nProvider({ children }: { children: ReactNode }) {
  // Deliberately ignore navigator.language: a clean visit always uses English.
  const [language, updateLanguage] = useState<Language>(readLanguage)
  const setLanguage = useCallback((next: Language) => {
    updateLanguage(next)
    try { localStorage.setItem(LANGUAGE_KEY, next) } catch { /* In-memory switching still works. */ }
  }, [])
  useEffect(() => { document.documentElement.lang = language }, [language])
  const context = useMemo(() => ({
    language,
    setLanguage,
    t: (key: MessageKey, values?: Values) => translate(language, key, values),
    text: (value: Message | null) => value ? translate(language, value.key, value.values) : '',
  }), [language, setLanguage])
  return <I18nContext.Provider value={context}>{children}</I18nContext.Provider>
}
