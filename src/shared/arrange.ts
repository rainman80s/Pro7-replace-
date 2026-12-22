/**
 * Screen arrangement — PURE logic for the Displays "Arrangement" view (unit-tested in tests/arrange.test.ts).
 *
 * A multi-screen canvas is a set of regions, one per physical screen, laid out the way the screens hang in the
 * room (e.g. a 1920×320 lyric strip above a 1920×880 LED wall). The operator drags the screens around like
 * macOS display arrangement; the canvas is always the tight box around them, starting at 0,0.
 */
import type { ID, Rect, Region, Size } from './model'

export interface Arrangement { width: number; height: number; regions: Region[] }

export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Shift the screens so the top-left one starts at 0,0 and size the canvas to fit them exactly. */
export function normalizeArrangement(regions: Region[]): Arrangement {
  if (!regions.length) return { width: 0, height: 0, regions }
  const minX = Math.min(...regions.map((r) => r.rect.x))
  const minY = Math.min(...regions.map((r) => r.rect.y))
  const out = regions.map((r) => (minX || minY ? { ...r, rect: { ...r.rect, x: Math.round(r.rect.x - minX), y: Math.round(r.rect.y - minY) } } : r))
  return {
    width: Math.max(...out.map((r) => r.rect.x + r.rect.w)),
    height: Math.max(...out.map((r) => r.rect.y + r.rect.h)),
    regions: out
  }
}

/** Best offset on one axis: the smallest move (within tol) that lines one of `mine` up with one of `theirs`. */
function nearest(mine: number[], theirs: number[], tol: number): number {
  let best = 0
  let bestD = tol + 1
  for (const m of mine) for (const t of theirs) {
    const d = Math.abs(t - m)
    if (d <= tol && d < bestD) { best = t - m; bestD = d }
  }
  return bestD <= tol ? best : 0
}

/**
 * Snap a screen being dragged to the others: edges meet edges (above / below / beside) and sides or centres line up.
 * `tol` is in canvas pixels; 0 = free movement.
 */
export function snapScreen(rect: Rect, others: Rect[], tol: number): Rect {
  if (!tol || !others.length) return { ...rect, x: Math.round(rect.x), y: Math.round(rect.y) }
  const xs = (r: Rect): number[] => [r.x, r.x + r.w, r.x + r.w / 2]
  const ys = (r: Rect): number[] => [r.y, r.y + r.h, r.y + r.h / 2]
  const dx = nearest(xs(rect), others.flatMap(xs), tol)
  const dy = nearest(ys(rect), others.flatMap(ys), tol)
  return { ...rect, x: Math.round(rect.x + dx), y: Math.round(rect.y + dy) }
}

/** Move one screen; refused (returns null) if it would cover another screen. The result is normalized. */
export function moveScreen(regions: Region[], id: ID, to: { x: number; y: number }): Arrangement | null {
  const me = regions.find((r) => r.id === id)
  if (!me) return null
  const rect = { ...me.rect, x: Math.round(to.x), y: Math.round(to.y) }
  if (regions.some((r) => r.id !== id && overlaps(rect, r.rect))) return null
  return normalizeArrangement(regions.map((r) => (r.id === id ? { ...r, rect } : r)))
}

/** Change one screen's pixel size, keeping its top-left corner; screens below / to the right move along so nothing overlaps. */
export function resizeScreen(regions: Region[], id: ID, size: Size): Arrangement {
  const me = regions.find((r) => r.id === id)
  if (!me) return normalizeArrangement(regions)
  const dw = size.width - me.rect.w
  const dh = size.height - me.rect.h
  const old = me.rect
  const out = regions.map((r) => {
    if (r.id === id) return { ...r, rect: { ...r.rect, w: size.width, h: size.height } }
    const rect = { ...r.rect }
    if (r.rect.y >= old.y + old.h && dh) rect.y += dh
    else if (r.rect.x >= old.x + old.w && dw) rect.x += dw
    return { ...r, rect }
  })
  return normalizeArrangement(out)
}

/** Lay the screens out one after another in `order` (top to bottom, or left to right), centred on the other axis. */
export function restack(regions: Region[], order: ID[], direction: 'vertical' | 'horizontal' = 'vertical'): Arrangement {
  const list = [...order.map((id) => regions.find((r) => r.id === id)).filter((r): r is Region => !!r), ...regions.filter((r) => !order.includes(r.id))]
  const across = Math.max(0, ...list.map((r) => (direction === 'vertical' ? r.rect.w : r.rect.h)))
  let at = 0
  const out = list.map((r) => {
    const rect = direction === 'vertical'
      ? { ...r.rect, x: Math.round((across - r.rect.w) / 2), y: at }
      : { ...r.rect, x: at, y: Math.round((across - r.rect.h) / 2) }
    at += direction === 'vertical' ? r.rect.h : r.rect.w
    return { ...r, rect }
  })
  return normalizeArrangement(out)
}

/** Which way a set of screens is laid out (for the swap / reverse buttons). */
export function stackDirection(regions: Region[]): 'vertical' | 'horizontal' {
  if (regions.length < 2) return 'vertical'
  const ys = new Set(regions.map((r) => r.rect.y))
  const xs = new Set(regions.map((r) => r.rect.x))
  return ys.size >= xs.size ? 'vertical' : 'horizontal'
}

/** The screens in reading order (top to bottom, then left to right). */
export const readingOrder = (regions: Region[]): Region[] =>
  [...regions].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)

/** Reverse the order of a stack (for two screens: swap top and bottom). */
export function reverseStack(regions: Region[]): Arrangement {
  const dir = stackDirection(regions)
  const sorted = [...regions].sort((a, b) => (dir === 'vertical' ? a.rect.y - b.rect.y : a.rect.x - b.rect.x))
  return restack(regions, sorted.reverse().map((r) => r.id), dir)
}

/** Where a newly added screen of `size` goes: under the others, lined up with their left edge. */
export function placeNewScreen(regions: Region[], size: Size): Rect {
  if (!regions.length) return { x: 0, y: 0, w: size.width, h: size.height }
  const left = Math.min(...regions.map((r) => r.rect.x))
  const bottom = Math.max(...regions.map((r) => r.rect.y + r.rect.h))
  return { x: left, y: bottom, w: size.width, h: size.height }
}

/**
 * Where elements anchored to a screen (`regionId`) should move when the screens are rearranged:
 * same place relative to their screen, scaled if the screen changed size. Others stay put.
 */
export function followScreens<T extends { frame: Rect; regionId?: ID }>(elements: T[], before: Region[], after: Region[]): T[] {
  return elements.map((e) => {
    const a = e.regionId ? before.find((r) => r.id === e.regionId) : undefined
    const b = e.regionId ? after.find((r) => r.id === e.regionId) : undefined
    if (!a || !b || (a.rect.x === b.rect.x && a.rect.y === b.rect.y && a.rect.w === b.rect.w && a.rect.h === b.rect.h)) return e
    const kx = a.rect.w ? b.rect.w / a.rect.w : 1
    const ky = a.rect.h ? b.rect.h / a.rect.h : 1
    const f = e.frame
    return { ...e, frame: { x: Math.round(b.rect.x + (f.x - a.rect.x) * kx), y: Math.round(b.rect.y + (f.y - a.rect.y) * ky), w: Math.round(f.w * kx), h: Math.round(f.h * ky) } }
  })
}

/** A slide's own layout for `canvasId`, with screen-anchored elements moved along (same object when nothing moves). */
export function followScreensInSlide<S extends { variants?: Record<ID, { elements: { frame: Rect; regionId?: ID }[] }> }>(slide: S, canvasId: ID, before: Region[], after: Region[]): S {
  const v = slide.variants?.[canvasId]
  if (!v) return slide
  const elements = followScreens(v.elements, before, after)
  if (elements.every((e, i) => e === v.elements[i])) return slide
  return { ...slide, variants: { ...slide.variants, [canvasId]: { ...v, elements } } }
}
