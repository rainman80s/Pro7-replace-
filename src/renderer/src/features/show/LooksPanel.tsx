/** Show screen, right column: one-click Look switching and a stage layout picker per stage screen. */
import { useEffect, useState, type ReactNode } from 'react'
import type { StageLayout } from '@shared/model'
import { allStageLayouts } from '@shared/editor-stagelayouts'
import { Panel, Select, toast } from '@ui/index'
import { api, readDoc, useApp } from '../../app/store'

export function LooksPanel(): ReactNode {
  const ws = useApp((s) => s.workspace)
  const looks = ws?.looks ?? []
  const activeId = ws?.activeLookId ?? null
  const stages = (ws?.canvases ?? []).filter((c) => c.kind === 'stage')
  const [layouts, setLayouts] = useState<StageLayout[]>([])
  useEffect(() => {
    let live = true
    const load = (): void => void readDoc<StageLayout[]>('stageLayouts', []).then((l) => { if (live) setLayouts(allStageLayouts(l)) })
    load()
    const off = api.on('workspace.docChanged', load)
    return () => { live = false; off() }
  }, [])
  if (!looks.length && !(stages.length && layouts.length)) return null
  const pick = (id: string | null): void => void api.invoke('looks.set', { id }).catch((e) => toast(String(e), 'error'))
  return (
    <Panel title="Looks & stage" collapsible id="show-looks" data-testid="looks-panel">
      <div className="lk-pick">
        {looks.length > 0 && (
          <div className="lk-chips" role="radiogroup" aria-label="Look">
            <button type="button" role="radio" aria-checked={!activeId} className={`lk-chip ${!activeId ? 'on' : ''}`} onClick={() => pick(null)} data-look-pick="none">Normal</button>
            {looks.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={activeId === l.id} className={`lk-chip ${activeId === l.id ? 'on' : ''}`} onClick={() => pick(l.id)} data-look-pick={l.id}>{l.name}</button>
            ))}
          </div>
        )}
        {stages.length > 0 && layouts.length > 0 && stages.map((c) => (
          <label key={c.id} className="lk-stage row">
            <span className="grow truncate">{stages.length > 1 ? c.name : 'Stage layout'}</span>
            <Select value={c.stageLayoutId && layouts.some((l) => l.id === c.stageLayoutId) ? c.stageLayoutId : layouts[0].id} aria-label={`${c.name} layout`} data-stage-layout={c.id}
              onChange={(e) => void api.invoke('stage.setLayout', { canvasId: c.id, layoutId: e.target.value })}>
              {layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>
          </label>
        ))}
      </div>
    </Panel>
  )
}
