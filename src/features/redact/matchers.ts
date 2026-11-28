import { clipRect } from './model'
import type { CandidateKind, Rect } from './model'

// Extend this table for new verified patterns (e.g. order numbers).
// Orders intentionally have no automatic rule: they must be marked manually.
export const sensitiveRules: { kind: CandidateKind; pattern: RegExp }[] = [
  { kind: 'email', pattern: /(?<![a-z0-9._%+-])[a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(?![a-z0-9-])/gi },
  { kind: 'phone', pattern: /(?<![\da-z])(?:\+?86[ .-]?)?1[3-9](?:[ .-]?\d){9}(?!\d)/gi },
  { kind: 'phone', pattern: /(?<![\da-z])(?:\+?1[ .-]?)?(?:\([2-9]\d{2}\)|[2-9]\d{2})[ .-]\d{3}[ .-]\d{4}(?!\d)/gi },
  { kind: 'phone', pattern: /(?<![\da-z])\+[1-9]\d{0,2}[ .-]?(?:\d[ .-]?){7,13}\d(?!\d)/gi },
]

export function matchSensitiveText(text: string) {
  const matches: { kind: CandidateKind; start: number; end: number }[] = []
  for (const { kind, pattern } of sensitiveRules) {
    for (const match of text.matchAll(new RegExp(pattern))) {
      const start = match.index
      const end = start + match[0].length
      if (!matches.some((item) => start < item.end && end > item.start)) matches.push({ kind, start, end })
    }
  }
  return matches.sort((a, b) => a.start - b.start)
}

export interface OcrWord { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }
export interface OcrLine { words: OcrWord[] }
export interface Candidate extends Rect { kind: CandidateKind }

export function candidatesFromLines(lines: OcrLine[], width: number, height: number): Candidate[] {
  return lines.flatMap(({ words }) => {
    const chars: { char: string; word: OcrWord }[] = []
    words.forEach((word, i) => {
      if (i) chars.push({ char: ' ', word })
      // Regex offsets use UTF-16 code units, including any non-BMP label text.
      for (let i = 0; i < word.text.length; i++) chars.push({ char: word.text[i], word })
    })
    // OCR often inserts spaces around @ and dots. Preserve the word mapping
    // while joining these punctuation boundaries for the matching pass.
    const normalized = chars.filter((item, i) => item.char !== ' ' ||
      !(/[@.]/.test(chars[i - 1]?.char ?? '') || /[@.]/.test(chars[i + 1]?.char ?? '')))
    return matchSensitiveText(normalized.map(({ char }) => char).join('')).map(({ kind, start, end }) => {
      const boxes = normalized.slice(start, end).filter(({ char }) => char !== ' ').map(({ word }) => word.bbox)
      const x = Math.min(...boxes.map((box) => box.x0)) - 3
      const y = Math.min(...boxes.map((box) => box.y0)) - 3
      const right = Math.max(...boxes.map((box) => box.x1)) + 3
      const bottom = Math.max(...boxes.map((box) => box.y1)) + 3
      return { ...clipRect({ x, y, width: right - x, height: bottom - y }, width, height), kind }
    }).filter((candidate) => candidate.width > 0 && candidate.height > 0)
  })
}
