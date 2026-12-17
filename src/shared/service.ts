import type { ServiceTag } from './model'

/** "(1st Service) CLICK AT - 15sec" → '1st'; "2nd service ONLY" → '2nd'; otherwise undefined. */
export function serviceTagFromName(name: string | undefined | null): ServiceTag | undefined {
  if (!name) return undefined
  const m = /\b(1st|first|2nd|second)\s+service\b/i.exec(name)
  if (!m) return undefined
  return /^(1st|first)$/i.test(m[1]) ? '1st' : '2nd'
}
