/**
 * Looks (audience presets) and slide destinations — PURE logic (no Electron, no DOM), unit-tested.
 *
 * A Look says which screens are on and what each screen shows (layers + optional theme). Anything a look does
 * not mention is left exactly as the screen itself is configured, so a look never needs updating when a screen
 * is added. A slide's destination says which screens the slide layer goes to (default: every audience screen).
 */
import type { Canvas, ID, LayerId, Look, SlideDestination, WorkspaceConfig } from './model'
import { LAYER_ORDER } from './model'

export const LOOK_LAYERS: { id: LayerId; label: string }[] = [
  { id: 'slide', label: 'Slide' }, { id: 'background', label: 'Background' }, { id: 'video', label: 'Video' }, { id: 'announcement', label: 'Announcements' },
  { id: 'props', label: 'Props' }, { id: 'message', label: 'Messages' }, { id: 'mask', label: 'Mask' }
]

export const lookById = (looks: Look[] | undefined, id: ID | null | undefined): Look | undefined => (id ? looks?.find((l) => l.id === id) : undefined)

export function activeLook(ws: Pick<WorkspaceConfig, 'looks' | 'activeLookId'> | null | undefined): Look | undefined {
  return lookById(ws?.looks, ws?.activeLookId)
}

/** The canvas as the audience sees it under `look`. Returns the same object when nothing changes. */
export function applyLook(canvas: Canvas, look: Look | undefined | null): Canvas {
  if (!look) return canvas
  const on = look.screens?.[canvas.id]
  const layers = look.layers?.[canvas.id]
  const theme = look.themes && canvas.id in look.themes ? look.themes[canvas.id] : undefined
  if (on === undefined && !layers && theme === undefined) return canvas
  const next: Canvas = { ...canvas }
  if (on !== undefined) next.enabled = on
  if (layers) next.layers = { ...(canvas.layers ?? {}), ...layers }
  if (theme !== undefined) next.themeId = theme ?? undefined
  return next
}

export function applyActiveLook(canvas: Canvas, ws: Pick<WorkspaceConfig, 'looks' | 'activeLookId'> | null | undefined): Canvas {
  return applyLook(canvas, activeLook(ws))
}

/** Every canvas of the workspace as the audience sees it right now. */
export function effectiveCanvases(ws: Pick<WorkspaceConfig, 'canvases' | 'looks' | 'activeLookId'>): Canvas[] {
  const look = activeLook(ws)
  return look ? ws.canvases.map((c) => applyLook(c, look)) : ws.canvases
}

/** A look that captures how the screens are set up right now (a good starting point for a new look). */
export function snapshotLook(id: ID, name: string, canvases: Canvas[]): Look {
  const screens: Record<ID, boolean> = {}
  const layers: Record<ID, Partial<Record<LayerId, boolean>>> = {}
  for (const c of canvases) {
    if (c.kind === 'stage') continue
    screens[c.id] = c.enabled !== false
    layers[c.id] = Object.fromEntries(LAYER_ORDER.map((l) => [l, c.layers?.[l] !== false])) as Partial<Record<LayerId, boolean>>
  }
  return { id, name, screens, layers }
}

export function duplicateLook(src: Look, id: ID, name?: string): Look {
  return { ...structuredClone(src), id, name: name ?? `${src.name} copy` }
}

export function isLayerOn(look: Look, canvas: Canvas, layer: LayerId): boolean {
  return (look.layers?.[canvas.id]?.[layer] ?? canvas.layers?.[layer]) !== false
}
export function isScreenOn(look: Look, canvas: Canvas): boolean {
  return (look.screens?.[canvas.id] ?? canvas.enabled) !== false
}

export function setLookScreen(look: Look, canvasId: ID, on: boolean): Look {
  return { ...look, screens: { ...(look.screens ?? {}), [canvasId]: on } }
}
export function setLookLayer(look: Look, canvasId: ID, layer: LayerId, on: boolean): Look {
  return { ...look, layers: { ...(look.layers ?? {}), [canvasId]: { ...(look.layers?.[canvasId] ?? {}), [layer]: on } } }
}
export function setLookTheme(look: Look, canvasId: ID, themeId: ID | null | undefined): Look {
  const themes = { ...(look.themes ?? {}) }
  if (themeId === undefined) delete themes[canvasId]
  else themes[canvasId] = themeId
  return { ...look, themes }
}

/** A name that doesn't clash with another look ("Look 2", "Look 3"…). */
export function uniqueLookName(looks: Look[], base: string): string {
  const names = new Set(looks.map((l) => l.name.toLowerCase()))
  if (!names.has(base.toLowerCase())) return base
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`
}

/* ───────────────────────── slide destination ───────────────────────── */

/** The destination that applies to a slide: the slide's own, else the presentation's default. */
export function effectiveDestination(slide: { destination?: SlideDestination } | undefined, presentation?: { destination?: SlideDestination }): SlideDestination | undefined {
  return normalizeDestination(slide?.destination) ?? normalizeDestination(presentation?.destination)
}

/** Empty / missing screens means "all audience screens", so it is stored as undefined. */
export function normalizeDestination(d: SlideDestination | undefined | null): SlideDestination | undefined {
  const ids = d?.canvasIds?.filter(Boolean)
  return ids && ids.length ? { canvasIds: [...new Set(ids)] } : undefined
}

/** Does a slide with this destination go to `canvas`? Stage screens always follow the live slide (they show it as current/next). */
export function destinationIncludes(dest: SlideDestination | undefined, canvas: Pick<Canvas, 'id' | 'kind'>): boolean {
  if (canvas.kind === 'stage') return true
  const d = normalizeDestination(dest)
  return !d || d.canvasIds.includes(canvas.id)
}

export function toggleDestinationScreen(dest: SlideDestination | undefined, canvasId: ID, on: boolean): SlideDestination | undefined {
  const cur = normalizeDestination(dest)?.canvasIds ?? []
  return normalizeDestination({ canvasIds: on ? [...cur, canvasId] : cur.filter((x) => x !== canvasId) })
}

export function describeDestination(dest: SlideDestination | undefined, canvases: Pick<Canvas, 'id' | 'name' | 'kind'>[]): string {
  const d = normalizeDestination(dest)
  if (!d) return 'All audience screens'
  const names = d.canvasIds.map((id) => canvases.find((c) => c.id === id)?.name).filter(Boolean)
  return names.length ? names.join(', ') : 'All audience screens'
}

/** Destination ids that no longer exist are dropped (a deleted screen must not leave a slide going nowhere). */
export function cleanDestination(dest: SlideDestination | undefined, canvases: Pick<Canvas, 'id'>[]): SlideDestination | undefined {
  const ids = normalizeDestination(dest)?.canvasIds.filter((id) => canvases.some((c) => c.id === id))
  return ids ? normalizeDestination({ canvasIds: ids }) : undefined
}
