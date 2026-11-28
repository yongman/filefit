import { UserError } from '../i18n/messages'
export type SizeUnit = 'KB' | 'MB'
export const KB = 1024
export const MB = KB * 1024

export function toBytes(value: number, unit: SizeUnit): number {
  const bytes = Math.floor(value * (unit === 'MB' ? MB : KB))
  if (!Number.isFinite(bytes) || bytes < 1 || bytes > 100 * MB) {
    throw new UserError('请输入大于 0、且不超过 100 MB 的有效大小。')
  }
  return bytes
}

export function formatBytes(bytes: number): string {
  const label = bytes >= MB ? `${(bytes / MB).toFixed(2)} MB` : `${(bytes / KB).toFixed(2)} KB`
  return `${label} · ${bytes.toLocaleString('en-US')} B`
}

export function withinLimit(blob: Pick<Blob, 'size'>, targetBytes: number) {
  return blob.size <= targetBytes
}
