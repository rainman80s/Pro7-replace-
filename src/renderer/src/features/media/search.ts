/** Matching for the quick-search media provider (name, tag or folder). Pure. */
import type { MediaItem } from '@shared/model'

/** Local bin items matching a query, best name matches first. Pure. */
export function matchMedia(media: MediaItem[], q: string, max = 6): MediaItem[] {
  const needle = q.trim().toLowerCase()
  if (needle.length < 2) return []
  const score = (m: MediaItem): number | null => {
    const name = m.name.toLowerCase()
    if (name.startsWith(needle)) return 0
    if (name.includes(needle)) return 1
    if (m.tags?.some((t) => t.toLowerCase().includes(needle))) return 2
    if (m.folder?.toLowerCase().includes(needle)) return 3
    return null
  }
  return media.map((m) => ({ m, s: score(m) })).filter((x): x is { m: MediaItem; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || a.m.name.localeCompare(b.m.name)).slice(0, max).map((x) => x.m)
}
