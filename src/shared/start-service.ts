/** Which service to have open when nobody has picked one: today's, else the next one coming up, else the latest past one. */
import type { Playlist } from './model'

const localDate = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function startService<P extends Pick<Playlist, 'date' | 'items'>>(playlists: P[], now = new Date()): P | undefined {
  const today = localDate(now)
  // Two services on one date is common after pulling a plan that was first started by hand: the one with something in it wins.
  const filled = (a: P, b: P): number => Number(b.items.length > 0) - Number(a.items.length > 0)
  const day = (p: P): string => p.date?.slice(0, 10) ?? ''
  const coming = playlists.filter((p) => day(p) >= today && p.date).sort((a, b) => day(a).localeCompare(day(b)) || filled(a, b))
  if (coming.length) return coming[0]
  const past = playlists.filter((p) => p.date).sort((a, b) => day(b).localeCompare(day(a)) || filled(a, b))
  return past[0] ?? playlists[0]
}
