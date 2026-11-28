export interface Rect { x: number; y: number; width: number; height: number }
export type RedactionStyle = 'solid' | 'pixelate'
export type CandidateKind = 'phone' | 'email'
export interface Region extends Rect {
  id: string
  enabled: boolean
  style: RedactionStyle
  kind: CandidateKind | 'manual'
}

// Always round outwards: a fractional edge must never expose a source pixel.
export function clipRect(rect: Rect, width: number, height: number): Rect {
  if (![rect.x, rect.y, rect.width, rect.height, width, height].every(Number.isFinite) || width < 0 || height < 0) {
    return { x: 0, y: 0, width: 0, height: 0 }
  }
  const x = Math.max(0, Math.min(width, Math.floor(Math.min(rect.x, rect.x + rect.width))))
  const y = Math.max(0, Math.min(height, Math.floor(Math.min(rect.y, rect.y + rect.height))))
  const right = Math.max(0, Math.min(width, Math.ceil(Math.max(rect.x, rect.x + rect.width))))
  const bottom = Math.max(0, Math.min(height, Math.ceil(Math.max(rect.y, rect.y + rect.height))))
  return { x, y, width: right - x, height: bottom - y }
}

export function moveRect(rect: Rect, dx: number, dy: number, width: number, height: number): Rect {
  return clipRect({
    ...rect,
    x: Math.max(0, Math.min(width - rect.width, rect.x + dx)),
    y: Math.max(0, Math.min(height - rect.height, rect.y + dy)),
  }, width, height)
}

export const regionLabel = (kind: Region['kind']) => ({ manual: '手动遮挡', phone: '疑似手机号', email: '疑似邮箱' })[kind]
