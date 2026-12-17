/**
 * One consistent colour per kind of song section, workspace-wide.
 * Matching is by name prefix, case-insensitive, ignoring numbers ("Verse 2", "verse2b" → verse).
 */
import type { Presentation } from './model'

export const DEFAULT_GROUP_COLORS: Record<string, string> = {
  'pre-chorus': '#E07B2F',
  verse: '#2F7FD6',
  chorus: '#D6453A',
  bridge: '#8E5BD6',
  tag: '#C0392B',
  intro: '#6B7280',
  outro: '#6B7280',
  blank: '#111111',
  interlude: '#3BAA8F',
  ending: '#6B7280'
}

const norm = (name: string): string => name.toLowerCase().replace(/[\d_]+/g, ' ').replace(/[-\s]+/g, ' ').trim()
const keyOf = (k: string): string => norm(k).replace(/ /g, '')

/** Colour for a section name from the scheme (overrides merged over the defaults), or undefined if no rule matches. */
export function matchGroupColor(name: string, overrides?: Record<string, string>): string | undefined {
  const n = keyOf(name)
  if (!n) return undefined
  const table: Record<string, string> = {}
  for (const [k, v] of Object.entries(DEFAULT_GROUP_COLORS)) table[keyOf(k)] = v
  for (const [k, v] of Object.entries(overrides ?? {})) if (v) table[keyOf(k)] = v
  // Longest key first so "prechorus" beats "pre", and any prefix rule wins over none.
  const keys = Object.keys(table).sort((a, b) => b.length - a.length)
  const hit = keys.find((k) => n.startsWith(k))
  return hit ? table[hit] : undefined
}

/**
 * Give every group the scheme colour. `overwrite: false` only fills groups that have no colour
 * (imports); `true` re-colours every group the scheme knows (the "Match group colours" actions).
 * Returns the same object when nothing changed.
 */
export function applyGroupColors<T extends Pick<Presentation, 'groups'>>(p: T, overrides?: Record<string, string>, overwrite = false): T {
  let changed = false
  const groups = p.groups.map((g) => {
    if (g.color && !overwrite) return g
    const c = matchGroupColor(g.name, overrides)
    if (!c || c.toLowerCase() === g.color?.toLowerCase()) return g
    changed = true
    return { ...g, color: c }
  })
  return changed ? { ...p, groups } : p
}
