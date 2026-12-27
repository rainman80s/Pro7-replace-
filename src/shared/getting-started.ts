/**
 * Getting-started checklist: what counts as done, what is remembered, and the next-day "Ready check". Pure.
 * The record is kept on this computer only (`local` key `ui.gettingStarted.record`); nothing is sent anywhere.
 */
import type { PresentationSummary } from './api'
import type { LiveState, Output, Playlist } from './model'
import type { OutputHealth } from './outputs'

export type StepId = 'home' | 'song' | 'screen' | 'onscreen' | 'ready'
export const STEP_IDS: StepId[] = ['home', 'song', 'screen', 'onscreen', 'ready']

export interface GettingStarted {
  /** Local calendar day the checklist first appeared, YYYY-MM-DD. */
  firstDay: string
  /** Days the app was used since (newest 60), so a day-2 return can be read from it. */
  days: string[]
  /** When each step was completed (ISO time). */
  done: Partial<Record<StepId, string>>
  /** Last day the card opened by itself: it does that at most once a day. */
  openedOn?: string
  dismissedAt?: string
}

/** The songs every new library starts with (src/main/core/seed.ts). They aren't the church's own. */
export const SAMPLE_TITLES = ['Amazing Grace', 'Doxology', 'Welcome']

const pad = (n: number): string => String(n).padStart(2, '0')
/** Calendar day where the computer is, not in UTC: "tomorrow" has to mean tomorrow to the person using it. */
export const localDay = (d = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + 1, 12))
}

/** Reads whatever was saved, tolerating a missing or damaged record. */
export function loadRecord(raw: unknown, today = localDay()): GettingStarted {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<GettingStarted>
  const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)
  return {
    ...r,
    firstDay: isDay(r.firstDay) ? r.firstDay : today,
    days: Array.isArray(r.days) ? r.days.filter(isDay) : [],
    done: r.done && typeof r.done === 'object' ? { ...r.done } : {}
  }
}

/** Notes that the app was used today. Returns the same object when that's already known. */
export const seenOn = (r: GettingStarted, day: string): GettingStarted => (r.days.includes(day) ? r : { ...r, days: [...r.days, day].slice(-60) })

export const cameBackNextDay = (r: GettingStarted): boolean => r.days.includes(nextDay(r.firstDay))
/** The Ready check opens on any later day, not only the very next one. */
export const readyUnlocked = (r: GettingStarted, today: string): boolean => today > r.firstDay

const realScreens = (outputs: Output[]): Output[] => outputs.filter((o) => o.enabled && o.target.type !== 'group' && o.target.type !== 'placeholder')

/** Steps that are true right now. 'ready' isn't here: it's done by running the check. */
export function stepsMet(s: { library: PresentationSummary[]; outputs: Output[]; live: LiveState }): StepId[] {
  const own = s.library.filter((p) => !SAMPLE_TITLES.includes(p.title))
  const met: StepId[] = ['home']
  if (own.length) met.push('song')
  const screens = realScreens(s.outputs)
  if (screens.length) met.push('screen')
  const live = s.live.slide
  if (screens.length && live && !s.live.blackout && !s.live.logo && own.some((p) => p.id === live.presentationId)) met.push('onscreen')
  return met
}

/** Marks steps done. A finished step stays finished, and nothing changes if there's nothing new. */
export function complete(r: GettingStarted, ids: StepId[], now = new Date()): GettingStarted {
  const fresh = ids.filter((id) => !r.done[id])
  return fresh.length ? { ...r, done: { ...r.done, ...Object.fromEntries(fresh.map((id) => [id, now.toISOString()])) } } : r
}

export interface ReadyLine { ok: boolean; text: string; fix?: 'displays' | 'show' }

/** What a person would walk round and check before a service, from what the app already knows. */
export function readyCheck(s: { outputs: Output[]; health: OutputHealth[]; playlists: Playlist[]; library: PresentationSummary[]; today: string }): ReadyLine[] {
  const lines: ReadyLine[] = []
  const screens = realScreens(s.outputs)
  const bad = screens.map((o) => s.health.find((h) => h.outputId === o.id)).filter((h): h is OutputHealth => !!h && !h.ok)
  if (!screens.length) lines.push({ ok: false, text: 'No screen is set up yet.', fix: 'displays' })
  else if (!bad.length) lines.push({ ok: true, text: screens.length === 1 ? `${screens[0].name} is ready.` : `${screens.length} screens are ready.` })
  for (const h of bad) lines.push({ ok: false, text: `${h.name}: ${h.message}`, fix: 'displays' })

  const dated = s.playlists.filter((p) => p.date && p.date.slice(0, 10) >= s.today).sort((a, b) => a.date!.localeCompare(b.date!))
  const plan = dated[0] ?? s.playlists.find((p) => !p.date)
  if (!plan) return [...lines, { ok: false, text: 'There’s no upcoming service yet.', fix: 'show' }]
  const have = new Set(s.library.map((p) => p.id))
  const items = plan.items.filter((i) => i.type !== 'header')
  const empty = items.filter((i) => i.type === 'placeholder' || (i.type === 'presentation' && !have.has(i.presentationId)))
  if (!items.length) lines.push({ ok: false, text: `“${plan.name}” has nothing in it yet.`, fix: 'show' })
  else if (empty.length) lines.push({ ok: false, text: `“${plan.name}”: ${empty.length} of ${items.length} items still need slides (${empty.slice(0, 2).map((i) => i.title || 'missing song').join(', ')}${empty.length > 2 ? '…' : ''}).`, fix: 'show' })
  else lines.push({ ok: true, text: `“${plan.name}”: everything has slides.` })
  return lines
}
