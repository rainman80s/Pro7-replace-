/** An editable list of actions (slide "when it goes live / when leaving", presentation start/end, service item cues). */
import type { ReactNode } from 'react'
import type { SlideAction } from '@shared/model'
import { uid } from '@shared/control'
import { Button } from '@ui/index'
import { ActionPicker, ActionSummary } from './ActionPicker'

export function ActionList({ actions, onChange, addLabel = '+ Add action', testId }: { actions: SlideAction[] | undefined; onChange: (a: SlideAction[] | undefined) => void; addLabel?: string; testId?: string }): ReactNode {
  const list = actions ?? []
  const set = (next: SlideAction[]): void => onChange(next.length ? next : undefined)
  return (
    <div className="ctl-actlist" data-testid={testId}>
      {list.map((a, i) => (
        <div key={a.id} className="ctl-act-card">
          <div className="ctl-act-head">
            <span className="ctl-act-sum truncate">{a.type ? <ActionSummary action={a} /> : <em>Choose an action…</em>}</span>
            <Button size="sm" variant="ghost" className="ctl-act-x" aria-label="Remove action" onClick={() => set(list.filter((_, j) => j !== i))}>×</Button>
          </div>
          <ActionPicker compact showDelay value={a} onChange={(n) => set(list.map((x, j) => (j === i ? { ...x, ...n } : x)))} />
        </div>
      ))}
      <Button size="sm" onClick={() => set([...list, { id: uid('a'), type: '', params: {} }])}>{addLabel}</Button>
    </div>
  )
}
