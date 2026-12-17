/** Sections (groups) and arrangements: rename/recolour sections, build the order the band plays them in. */
import { useState, type ReactNode } from 'react'
import type { Arrangement, ID, SlideGroup } from '@shared/model'
import { GROUP_PALETTE, groupColor } from '@shared/editor-reflow'
import { uid } from '@shared/editor-util'
import { insertBlankBetweenSections, duplicateArrangement } from '@shared/arrangements'
import { applyGroupColors, matchGroupColor } from '@shared/group-colors'
import { DEFAULT_ARRANGEMENT_NAME, pickArrangement } from '@shared/model'
import { Button, Input, Select, toast } from '@ui/index'
import { useApp } from '../../app/store'
import { commit, useDoc, useEditor } from './store'

export function ArrangeMode(): ReactNode {
  const doc = useDoc()
  const slideIds = useEditor((s) => s.slideIds)
  const workspace = useApp((s) => s.workspace)
  const [arrId, setArrId] = useState<ID | null>(null)
  const [copyName, setCopyName] = useState<string | null>(null)
  if (!doc) return null
  const arr = doc.arrangements.find((a) => a.id === (arrId ?? doc.activeArrangementId)) ?? doc.arrangements[0]
  const upGroup = (id: ID, p: Partial<SlideGroup>, label: string): void => commit((d) => ({ ...d, groups: d.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) }), label, `group:${id}:${Object.keys(p).join()}`)
  const upArr = (a: Arrangement, label: string): void => commit((d) => ({ ...d, arrangements: d.arrangements.map((x) => (x.id === a.id ? a : x)) }), label)
  const newGroupFromSelection = (): void => {
    const name = `Section ${doc.groups.length + 1}`
    const g: SlideGroup = { id: uid(), name, color: GROUP_PALETTE[doc.groups.length % GROUP_PALETTE.length], slideIds: doc.slides.filter((s) => slideIds.includes(s.id)).map((s) => s.id) }
    commit((d) => ({ ...d, groups: [...d.groups.map((x) => ({ ...x, slideIds: x.slideIds.filter((i) => !g.slideIds.includes(i)) })), g] }), 'New section')
  }
  const newArrangement = (): void => {
    const a: Arrangement = { id: uid(), name: doc.arrangements.length ? `Arrangement ${doc.arrangements.length + 1}` : 'Default', groupIds: doc.groups.map((g) => g.id) }
    commit((d) => ({ ...d, arrangements: [...d.arrangements, a], activeArrangementId: d.activeArrangementId ?? a.id }), 'New arrangement')
    setArrId(a.id)
  }
  const inUseId = pickArrangement(doc, undefined, workspace?.defaultArrangementName ?? DEFAULT_ARRANGEMENT_NAME)?.id
  const addBlanks = (): void => {
    if (!arr) return
    const next = insertBlankBetweenSections(doc, arr.id, uid, matchGroupColor('Blank', workspace?.groupColors))
    if (next === doc) return void toast('Blank groups are already between the sections', 'info')
    commit(() => next, 'Insert blank between sections')
  }
  const copyArrangement = (): void => {
    if (!arr || copyName === null) return
    const r = duplicateArrangement(doc, arr.id, copyName, uid)
    setCopyName(null)
    if (!r) return
    commit(() => r.doc, 'New arrangement from…')
    setArrId(r.arrangement.id)
  }
  const matchColours = (): void => {
    const next = applyGroupColors(doc, workspace?.groupColors, true)
    if (next === doc) return void toast('Group colours already match', 'info')
    commit(() => next, 'Match group colours')
  }
  return (
    <div className="ed-arrange scroll" data-testid="arrange">
      <section>
        <h3>Sections</h3>
        <p className="dim">Sections group slides (Verse 1, Chorus…). Select slides on the left and press “New section from selected”.</p>
        <div className="col" style={{ gap: 6 }}>
          {doc.groups.map((g) => (
            <div key={g.id} className="ed-arr-group" style={{ ['--group' as string]: g.color ?? '#555' }}>
              <input type="color" value={g.color ?? '#7a7a7a'} onChange={(e) => upGroup(g.id, { color: e.target.value }, 'Section colour')} />
              <Input defaultValue={g.name} key={g.name} aria-label="Section name" onBlur={(e) => e.target.value && e.target.value !== g.name && upGroup(g.id, { name: e.target.value, color: g.color ?? groupColor(e.target.value) }, 'Rename section')} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
              <span className="dim">{g.slideIds.length} slide{g.slideIds.length === 1 ? '' : 's'}</span>
              <div className="grow" />
              {arr && <Button size="sm" onClick={() => upArr({ ...arr, groupIds: [...arr.groupIds, g.id] }, 'Add to arrangement')}>Add to order →</Button>}
              <Button size="sm" variant="ghost" title="Delete section (slides are kept)" onClick={() => commit((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== g.id), arrangements: d.arrangements.map((a) => ({ ...a, groupIds: a.groupIds.filter((i) => i !== g.id) })) }), 'Delete section')}>×</Button>
            </div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 8, gap: 6 }}>
          <Button onClick={newGroupFromSelection} disabled={!slideIds.length}>New section from selected slides</Button>
          <Button onClick={matchColours} data-testid="match-colours">Match group colours</Button>
        </div>
      </section>
      <section>
        <h3>Arrangement <span className="dim" style={{ fontSize: 13 }}>— the order sections are played</span></h3>
        <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
          {doc.arrangements.length > 0 && (
            <Select value={arr?.id ?? ''} onChange={(e) => setArrId(e.target.value)}>
              {doc.arrangements.map((a) => <option key={a.id} value={a.id}>{a.name}{a.id === inUseId ? ' (in use)' : ''}</option>)}
            </Select>
          )}
          <Button onClick={newArrangement}>+ New arrangement</Button>
          {arr && copyName === null && <Button onClick={() => setCopyName(`${workspace?.defaultArrangementName ?? DEFAULT_ARRANGEMENT_NAME}`)} data-testid="arr-copy">New arrangement from…</Button>}
          {arr && copyName !== null && (
            <>
              <Input autoFocus value={copyName} onChange={(e) => setCopyName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') copyArrangement(); if (e.key === 'Escape') setCopyName(null) }} data-testid="arr-copy-name" style={{ width: 150 }} />
              <Button variant="primary" onClick={copyArrangement}>Copy “{arr.name}”</Button>
              <Button variant="ghost" onClick={() => setCopyName(null)}>Cancel</Button>
            </>
          )}
          {arr && <Button onClick={addBlanks} data-testid="arr-blanks">Insert blank between sections</Button>}
          {arr && arr.id !== inUseId && <Button variant="primary" onClick={() => commit((d) => ({ ...d, activeArrangementId: arr.id }), 'Use arrangement')}>Use this one</Button>}
          {doc.activeArrangementId && <Button variant="ghost" onClick={() => commit((d) => ({ ...d, activeArrangementId: undefined }), 'Play slides in order')}>Play slides in document order</Button>}
        </div>
        {!arr && <p className="dim">No arrangement: slides play top to bottom. Create one to repeat choruses or reorder sections.</p>}
        {arr && (
          <>
            <label className="ed-arr-name">
              <span className="dim">Arrangement name</span>
              <Input defaultValue={arr.name} key={arr.id + arr.name} aria-label="Arrangement name" data-testid="arr-name" onBlur={(e) => e.target.value && e.target.value !== arr.name && upArr({ ...arr, name: e.target.value }, 'Rename arrangement')} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            </label>
            <ArrangementChips arr={arr} groups={doc.groups} onChange={(a) => upArr(a, 'Edit arrangement')} />
            <div className="row" style={{ marginTop: 10 }}>
              <Button size="sm" variant="ghost" onClick={() => upArr({ ...arr, groupIds: [] }, 'Clear arrangement')}>Clear</Button>
              <Button size="sm" variant="ghost" onClick={() => commit((d) => ({ ...d, arrangements: d.arrangements.filter((x) => x.id !== arr.id), activeArrangementId: d.activeArrangementId === arr.id ? undefined : d.activeArrangementId }), 'Delete arrangement')}>Delete arrangement</Button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

function ArrangementChips({ arr, groups, onChange }: { arr: Arrangement; groups: SlideGroup[]; onChange: (a: Arrangement) => void }): ReactNode {
  const [drag, setDrag] = useState<number | null>(null)
  return (
    <div className="ed-chips" data-testid="arrangement">
      {arr.groupIds.map((gid, i) => {
        const g = groups.find((x) => x.id === gid)
        if (!g) return null
        return (
          <span key={i} className="ed-chip" style={{ ['--group' as string]: g.color ?? '#555' }} draggable
            onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (drag === null || drag === i) return; const ids = [...arr.groupIds]; const [m] = ids.splice(drag, 1); ids.splice(i, 0, m); onChange({ ...arr, groupIds: ids }); setDrag(null) }}>
            {g.name}
            <button onClick={() => onChange({ ...arr, groupIds: arr.groupIds.filter((_, j) => j !== i) })} title="Remove">×</button>
          </span>
        )
      })}
      {!arr.groupIds.length && <span className="dim">Empty — add sections with “Add to order →”.</span>}
    </div>
  )
}
