/**
 * Cue sequencing: which actions fire, and in what order, when the live slide changes.
 *   leaving slide's "when leaving" actions
 *   → (presentation / service item changed) old item's end actions, old presentation's end actions
 *   → (presentation / service item changed) new item's start actions, new presentation's start actions
 *   → entering slide's "when it goes live" actions
 */
import type { ID, Playlist, Presentation, Slide, SlideAction } from './model'

export interface CueSide {
  presentation?: Pick<Presentation, 'id' | 'startActions' | 'endActions'> | null
  slide?: Pick<Slide, 'id' | 'actions' | 'exitActions'> | null
  item?: { id: ID; startActions?: SlideAction[]; endActions?: SlideAction[] } | null
}

export function cueSequence(prev: CueSide | null, next: CueSide | null): SlideAction[] {
  const out: SlideAction[] = []
  const samePres = !!prev?.presentation && !!next?.presentation && prev.presentation.id === next.presentation.id
  const sameItem = (prev?.item?.id ?? null) === (next?.item?.id ?? null)
  const sameSlide = samePres && prev?.slide?.id === next?.slide?.id
  if (prev?.slide && !sameSlide) out.push(...(prev.slide.exitActions ?? []))
  const switching = !samePres || !sameItem
  if (switching) {
    if (prev) out.push(...(prev.item?.endActions ?? []), ...(prev.presentation?.endActions ?? []))
    if (next) out.push(...(next.item?.startActions ?? []), ...(next.presentation?.startActions ?? []))
  }
  if (next?.slide) out.push(...(next.slide.actions ?? []))
  return out
}

/** Look up a playlist item's cue actions. */
export function playlistItemOf(pl: Playlist | null | undefined, itemId: ID | undefined): CueSide['item'] {
  const it = pl?.items.find((x) => x.id === itemId)
  return it && (it.type === 'presentation' || it.type === 'media') ? { id: it.id, startActions: it.startActions, endActions: it.endActions } : null
}
