/**
 * Pure line-level helpers for lyrics: direction detection, natural line splitting and slide grouping.
 * No imports, so the importers, Text mode and "Format song" all share the same rules.
 */

const WRAPPED = /^[(\[]([^()[\]]*)[)\]]$/
const DIRECTION_WORD = /^(?:repeat\b|tag\b|instrumental\b|turnaround\b|x\s?\d+$|\d+\s?x$)/i
const DIRECTION_LABEL = /(repeat|\bx\s?\d|\d\s?x\b|\btag\b|instrumental|turnaround)/i

/** "(blank)" is the Text-mode marker for an empty slide, never a direction. */
const isBlankMarker = (t: string): boolean => /^\(blank\)$/i.test(t)

/**
 * A line that is only a performance direction — "(Repeat Chorus x2)", "[Instrumental]", "Tag", "x2", "Turnaround" —
 * and must never be shown on screen. Section headings ("Chorus", "[Verse 1]") are NOT directions; check those first.
 */
export function isDirectionLine(line: string): boolean {
  const t = line.trim()
  if (!t || isBlankMarker(t)) return false
  if (WRAPPED.test(t)) return true
  return t.length <= 40 && DIRECTION_WORD.test(t)
}

/** "(Repeat Chorus x2)" → "Repeat Chorus x2". */
export function directionText(line: string): string {
  const t = line.trim()
  const m = WRAPPED.exec(t)
  return (m ? m[1] : t).trim()
}

/** True when a slide label looks like one of our direction labels (so Text mode shows / clears it). */
export const isDirectionLabel = (label: string | undefined): boolean => !!label && DIRECTION_LABEL.test(label)

const PUNCT_BREAK = /[,;:.!?–—-]["'”’)]*$/

/**
 * Break a line only if it is longer than `max`. Breaks at the most natural point: after punctuation, otherwise near
 * the middle at a word boundary, avoiding 1–2 word orphans. Never touches capitalisation.
 */
export function splitLongLine(line: string, max: number): string[] {
  const text = line.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return [text]
  const words = text.split(' ')
  if (words.length < 2) return [text]
  let best = -1
  let bestScore = Infinity
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ')
    const right = words.slice(i).join(' ')
    let score = Math.abs(left.length - right.length) / text.length
    if (PUNCT_BREAK.test(left)) score -= 0.2
    if (i < 3 || words.length - i < 3) score += 2 // 1–2 word orphan
    if (left.length > max) score += 1 + (left.length - max) / text.length
    if (right.length > max) score += 0.25 // may still be split again
    if (score < bestScore) { bestScore = score; best = i }
  }
  const left = words.slice(0, best).join(' ')
  const right = words.slice(best).join(' ')
  return [...splitLongLine(left, max), ...splitLongLine(right, max)]
}

/**
 * How many lines go on each slide: `per` per slide, balanced, and never a 1-line leftover when avoidable
 * (a leftover joins its neighbours, so a slide can hold `per + 1`).
 */
export function slideLineCounts(n: number, per: number): number[] {
  if (n <= 0) return []
  per = Math.max(1, Math.round(per))
  let k = Math.ceil(n / per)
  if (per >= 2) while (k > 1 && Math.floor(n / k) < 2) k--
  const base = Math.floor(n / k)
  const extra = n % k
  // the longer slides go first
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0))
}
