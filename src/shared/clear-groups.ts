/**
 * Clear groups: user-defined named "clear" buttons (CLEAR ALL, Clear to logo…). Pure logic — turns a group
 * into the ordered actions to run, and seeds the defaults without touching what the user already has.
 */
import type { ClearGroup, ID, Macro, SlideAction } from './model'

export interface ClearGroupsDoc {
  groups: ClearGroup[]
  /** Which built-in defaults have been added already (so deleting one keeps it deleted). */
  seeded?: string[]
}

export const CLEAR_GROUP_LAYERS: { value: ClearGroup['layers'][number]; label: string }[] = [
  { value: 'slide', label: 'Slide' }, { value: 'media', label: 'Background & video' }, { value: 'audio', label: 'Audio' },
  { value: 'props', label: 'Props' }, { value: 'message', label: 'Messages' }, { value: 'announcement', label: 'Announcements' }, { value: 'mask', label: 'Mask' }
]

export const CLEAR_GROUP_COLORS = ['#D8523F', '#E6A20F', '#3886CE', '#4FA88B', '#8E6BC9', '#C95B93', '#6F6E6A']

export const CLEAR_ALL_ID = 'clear-all'
export const CLEAR_TO_LOGO_ID = 'clear-to-logo'
const EVERYTHING: ClearGroup['layers'] = ['slide', 'media', 'props', 'message', 'announcement', 'audio']

export const defaultClearGroups = (): ClearGroup[] => [
  { id: CLEAR_ALL_ID, name: 'CLEAR ALL', icon: 'close', color: '#D8523F', layers: [...EVERYTHING], stopTimers: false },
  { id: CLEAR_TO_LOGO_ID, name: 'Clear to logo', icon: 'logo', color: '#3886CE', layers: ['slide', 'media', 'props', 'message'], then: 'logo' }
]

/** The default "Clear All" macro: the same steps as CLEAR ALL, runnable from MIDI / hot keys / Companion. */
export const defaultClearAllMacro = (): Macro => ({
  id: 'macro-clear-all', name: 'Clear All', color: '#D8523F', icon: 'close',
  actions: [
    { id: 'ca1', type: 'live.clear', params: { layer: 'slide' } },
    { id: 'ca2', type: 'live.clear', params: { layer: 'media' } },
    { id: 'ca3', type: 'live.clear', params: { layer: 'props' } },
    { id: 'ca4', type: 'live.clear', params: { layer: 'message' } },
    { id: 'ca5', type: 'live.clear', params: { layer: 'announcement' } },
    { id: 'ca6', type: 'live.clear', params: { layer: 'audio' } }
  ]
})

/** Add the built-in groups the doc hasn't been given yet. Never replaces or reorders what's there. */
export function seedClearGroups(doc: ClearGroupsDoc | null | undefined): { doc: ClearGroupsDoc; changed: boolean } {
  const cur: ClearGroupsDoc = { groups: Array.isArray(doc?.groups) ? doc!.groups : [], seeded: doc?.seeded ?? [] }
  let changed = !doc || !Array.isArray(doc.groups)
  for (const d of defaultClearGroups()) {
    if (cur.seeded!.includes(d.id)) continue
    cur.seeded = [...cur.seeded!, d.id]
    changed = true
    if (!cur.groups.some((g) => g.id === d.id || g.name.trim().toLowerCase() === d.name.toLowerCase())) cur.groups = [...cur.groups, d]
  }
  return { doc: cur, changed }
}

/** Add the default "Clear All" macro once, unless one with that name exists. */
export function seedClearMacro(macros: Macro[], seeded: string[] = []): { macros: Macro[]; seeded: string[]; changed: boolean } {
  if (seeded.includes('macro-clear-all')) return { macros, seeded, changed: false }
  const exists = macros.some((m) => m.id === 'macro-clear-all' || m.name.trim().toLowerCase() === 'clear all')
  return { macros: exists ? macros : [...macros, defaultClearAllMacro()], seeded: [...seeded, 'macro-clear-all'], changed: true }
}

/** The ordered actions a clear group performs. */
export function clearGroupActions(g: ClearGroup, timerIds: ID[] = []): SlideAction[] {
  const out: SlideAction[] = []
  const layers = g.layers.includes('all') ? (['all'] as const) : g.layers
  layers.forEach((layer, i) => out.push({ id: `cg-${g.id}-${i}`, type: 'live.clear', params: { layer } }))
  if (g.stopTimers) {
    const ids = g.stopTimers === true ? timerIds : g.stopTimers
    ids.forEach((id, i) => out.push({ id: `cg-${g.id}-t${i}`, type: 'timer.stop', params: { id } }))
  }
  if (g.then) out.push({ id: `cg-${g.id}-then`, type: 'live.flag', params: { flag: g.then, value: true } })
  out.push(...(g.actions ?? []))
  return out
}

/** Find a group by id, name (case-insensitive) or 1-based index. */
export function findClearGroup(list: ClearGroup[], params: { id?: unknown; index?: unknown }): ClearGroup | undefined {
  const k = params.id
  if (k !== undefined && k !== null && k !== '') return list.find((g) => g.id === String(k)) ?? list.find((g) => g.name.toLowerCase() === String(k).toLowerCase())
  const i = Number(params.index)
  return Number.isFinite(i) && i >= 1 ? list[Math.round(i) - 1] : undefined
}

declare module './api' {
  interface ApiMethods {
    'clearGroups.list': { req: void; res: ClearGroup[] }
    'clearGroups.save': { req: { group: Partial<ClearGroup> & { name: string } }; res: ClearGroup }
    'clearGroups.remove': { req: { id: ID }; res: void }
    'clearGroups.run': { req: { id: ID }; res: void }
  }
}
