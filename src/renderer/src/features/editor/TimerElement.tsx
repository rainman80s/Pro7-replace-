/** A slide text element that shows a live timer: {timer:ID|mm:ss}. Chosen from the saved timers. */
import type { ReactNode } from 'react'
import type { ID, Size, TextElement } from '@shared/model'
import { Select } from '@ui/index'
import { useRpc } from '../control/hooks'
import { textElement } from './elements'
import { addElement, patchElements } from './store'
import { Row } from './controls'

export type TimerFormat = 'mm:ss' | 'h:mm:ss'
const RE = /^\{timer:([^{}|]+)\|(mm:ss|h:mm:ss)\}$/

export const timerToken = (id: ID, format: TimerFormat): string => `{timer:${id}|${format}}`

/** The timer + format a text element shows, or null if it isn't a timer element. */
export function parseTimerElement(el: TextElement): { id: ID; format: TimerFormat } | null {
  if (!el.dynamic || el.paragraphs.length !== 1 || el.paragraphs[0].runs.length !== 1) return null
  const m = RE.exec(el.paragraphs[0].runs[0].text.trim())
  return m ? { id: m[1], format: m[2] as TimerFormat } : null
}

export function timerElement(size: Size, id: ID, name: string, format: TimerFormat = 'mm:ss'): TextElement {
  const w = Math.round(size.width * 0.4)
  const h = Math.round(size.height * 0.2)
  return textElement(size, {
    name: `Timer: ${name}`, role: undefined, dynamic: true, paragraphs: [{ runs: [{ text: timerToken(id, format) }] }], align: 'center',
    frame: { x: Math.round((size.width - w) / 2), y: Math.round((size.height - h) / 2), w, h },
    style: { fontFamily: 'Reach Sans', fontSize: Math.round(size.height * 0.14), fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }
  })
}

/** Toolbar dropdown: "+ Timer…" lists the saved timers. */
export function AddTimerSelect({ size, disabled }: { size: Size; disabled?: boolean }): ReactNode {
  const [doc] = useRpc('timers.list', 'timers')
  return (
    <Select value="" disabled={disabled || !doc?.timers.length} onChange={(e) => { const t = doc?.timers.find((x) => x.id === e.target.value); if (t) addElement(timerElement(size, t.id, t.name), 'Add timer') }} data-testid="add-timer" style={{ height: 24, padding: '0 6px' }}>
      <option value="">⏱ Timer</option>
      {doc?.timers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </Select>
  )
}

/** Inspector rows for a timer element: which timer, and how it is written. */
export function TimerRows({ el }: { el: TextElement }): ReactNode {
  const [doc] = useRpc('timers.list', 'timers')
  const cur = parseTimerElement(el)
  if (!cur) return null
  const set = (id: ID, format: TimerFormat): void => patchElements([el.id], (e) => ({ ...(e as TextElement), paragraphs: [{ runs: [{ ...(el.paragraphs[0].runs[0]), text: timerToken(id, format) }] }] }), 'Change timer')
  return (
    <>
      <Row label="Timer">
        <Select value={cur.id} onChange={(e) => set(e.target.value, cur.format)} data-testid="timer-choose">
          {!doc?.timers.some((t) => t.id === cur.id) && <option value={cur.id}>{cur.id}</option>}
          {doc?.timers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </Row>
      <Row label="Format">
        <Select value={cur.format} onChange={(e) => set(cur.id, e.target.value as TimerFormat)} data-testid="timer-format">
          <option value="mm:ss">mm:ss (04:09)</option><option value="h:mm:ss">h:mm:ss (0:04:09)</option>
        </Select>
      </Row>
    </>
  )
}
