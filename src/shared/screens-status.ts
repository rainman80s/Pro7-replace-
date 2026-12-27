/** One plain sentence for the status bar: are the screens really getting a picture? */
import type { ID } from './model'
import type { OutputHealth } from './outputs'

export interface ScreensStatus { tone: 'ok' | 'warn' | 'danger'; label: string; detail: string }

const s = (n: number): string => (n === 1 ? '' : 's')

/** `enabledIds`: the outputs that are switched on (groups left out — they only fan out to other outputs). */
export function screensStatus(health: OutputHealth[], enabledIds: ID[]): ScreensStatus {
  const on = health.filter((h) => enabledIds.includes(h.outputId) && h.status !== 'off')
  const lines = (list: OutputHealth[]): string => list.map((h) => `${h.name}: ${h.message}`).join(' ')
  const unplugged = on.filter((h) => h.status === 'missing')
  const broken = on.filter((h) => ['offline', 'blocked', 'unavailable', 'recovering'].includes(h.status))
  if (unplugged.length && !broken.length) return { tone: 'danger', label: `${unplugged.length} screen${s(unplugged.length)} unplugged`, detail: lines(unplugged) }
  if (broken.length) { const n = broken.length + unplugged.length; return { tone: 'danger', label: `${n} screen${s(n)} need${n === 1 ? 's' : ''} attention`, detail: lines([...broken, ...unplugged]) } }
  if (on.some((h) => h.status === 'safe-mode')) return { tone: 'warn', label: 'Screens are hidden', detail: 'Safe mode is on, so nothing is showing. Bring the outputs back in Displays.' }
  const live = on.filter((h) => h.status === 'live')
  if (live.length < on.length) return { tone: 'warn', label: `${live.length} of ${on.length} screens connected`, detail: lines(on.filter((h) => h.status !== 'live')) }
  return { tone: 'ok', label: `${live.length} screen${s(live.length)} connected`, detail: live.map((h) => h.name).join(', ') }
}
