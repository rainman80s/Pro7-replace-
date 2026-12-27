/** Moving through a service (playlist): which item comes next. Shared by the operator window and the live engine. */
import type { ID, LiveState, Playlist, PlaylistItem } from './model'

export type PlayableItem = Extract<PlaylistItem, { type: 'presentation' | 'media' }>

/** Items that can be put on screen (songs, slides, media) — not headers or placeholders. */
export const isPlayable = (item: PlaylistItem): item is PlayableItem => item.type === 'presentation' || item.type === 'media'

/** The next (dir=1) or previous (dir=-1) playable item after `itemId`, skipping headers and placeholders. */
export function adjacentPlayable(playlist: Pick<Playlist, 'items'> | undefined | null, itemId: ID | undefined | null, dir: 1 | -1): PlayableItem | null {
  if (!playlist || !itemId) return null
  const i = playlist.items.findIndex((x) => x.id === itemId)
  if (i < 0) return null
  for (let j = i + dir; j >= 0 && j < playlist.items.length; j += dir) {
    const it = playlist.items[j]
    if (isPlayable(it)) return it
  }
  return null
}

/**
 * Where Next should leave from when the current part of the service is finished, or null when there are still
 * slides/builds left (or what's live isn't part of a service). A video or picture item has no slides of its own:
 * the song before it is still the live slide, so the item that was started last (`serviceItem`) decides.
 */
export function finishedServiceItem(live: Pick<LiveState, 'slide' | 'serviceItem'>): { playlistId: ID; itemId: ID } | null {
  const cur = live.slide
  const at = live.serviceItem
  if (at && at.itemId !== cur?.playlistItemId) return at
  if (!cur?.playlistItemId || !cur.playlistId || cur.next) return null
  if ((cur.build ?? 0) < Math.max(0, ...cur.slide.elements.map((e) => e.buildIn ?? 0))) return null
  return { playlistId: cur.playlistId, itemId: cur.playlistItemId }
}
