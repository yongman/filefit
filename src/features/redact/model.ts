export interface Rect { x: number; y: number; width: number; height: number }
export type Point = Pick<Rect, 'x' | 'y'>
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

export function resizeRect(rect: Rect, corner: string | undefined, start: Point, current: Point, width: number, height: number): Rect {
  // Preserve the grab offset: move the original corner by the pointer delta.
  const dx = current.x - start.x
  const dy = current.y - start.y
  const left = rect.x + (corner?.includes('w') ? dx : 0)
  const right = rect.x + rect.width + (corner?.includes('e') ? dx : 0)
  const top = rect.y + (corner?.includes('n') ? dy : 0)
  const bottom = rect.y + rect.height + (corner?.includes('s') ? dy : 0)
  return clipRect({ x: left, y: top, width: right - left, height: bottom - top }, width, height)
}

export const regionLabel = (kind: Region['kind']) => ({ manual: '手动遮挡', phone: '疑似手机号', email: '疑似邮箱' } as const)[kind]
