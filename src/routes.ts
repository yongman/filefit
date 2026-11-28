import { lazy } from 'react'

// Future tools only need to replace their own module, without touching the shell.
export const toolModules = {
  compress: lazy(() => import('./features/compress/CompressPage')),
  pdf: lazy(() => import('./features/pdf/PdfPage')),
  redact: lazy(() => import('./features/redact/RedactPage')),
}

export function routeFor(pathname: string) {
  const path = pathname.replace(import.meta.env.BASE_URL.replace(/\/$/, ''), '').replace(/\/+$/, '') || '/'
  switch (path) {
    case '/': return { tool: 'compress', mode: 'default' } as const
    case '/compress-200kb': return { tool: 'compress', mode: '200kb' } as const
    case '/png-to-jpg': return { tool: 'compress', mode: 'png' } as const
    case '/images-to-pdf': return { tool: 'pdf' } as const
    case '/privacy-redact': return { tool: 'redact' } as const
    default: return null
  }
}

export const href = (path = '') => `${import.meta.env.BASE_URL}${path}`
