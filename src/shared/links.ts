/** Is this quick-search text a web address ("https://…", "reach.church/give", "www.x.org")? Pure; used for QR codes. */
const TLD = /^(com|org|net|church|edu|gov|io|co|us|app|me|info|tv|live|life|give|online|site|xyz|ca|uk|au|nz|ly|to|fm|be|link|page|dev)$/i

export function looksLikeUrl(input: string): boolean {
  const s = input.trim()
  if (!s || /\s/.test(s) || s.length > 2000) return false
  if (/^https?:\/\/[^\s/.]+\.[^\s]{2,}/i.test(s) || /^https?:\/\/localhost(:\d+)?(\/|$)/i.test(s)) return true
  const host = s.replace(/^www\./i, '').split(/[/?#]/)[0]
  const labels = host.split('.')
  if (labels.length < 2 || labels.some((l) => !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(l))) return false
  return TLD.test(labels[labels.length - 1])
}

/** "reach.church/give" → "https://reach.church/give". */
export const normalizeUrl = (input: string): string => (/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`)

/** The text shown under the code: no scheme, no trailing slash. */
export const displayUrl = (input: string): string => input.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')

/** First words of a passage for the result subtitle. */
export const snippet = (text: string, words = 14): string => {
  const w = text.replace(/\s+/g, ' ').trim().split(' ')
  return w.length > words ? w.slice(0, words).join(' ') + '…' : w.join(' ')
}

