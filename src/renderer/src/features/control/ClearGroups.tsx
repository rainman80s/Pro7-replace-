/** Clear groups: manage them in Settings, and the buttons shown in the Show right panel. */
import { useEffect, useState, type ReactNode } from 'react'
import { CLEAR_GROUP_COLORS, CLEAR_GROUP_LAYERS } from '@shared/clear-groups'
import { keyName } from '@shared/control'
import type { ClearGroup } from '@shared/model'
import { Button, Field, Icon, Input, Modal, Select, Tooltip, iconNames, toast, type IconName } from '@ui/index'
import { api } from '../../app/store'
import { ActionList } from './ActionList'
import { attempt, useRpc } from './hooks'

const ICONS: IconName[] = (['close', 'clearSlide', 'logo', 'blackout', 'video'] as IconName[]).filter((n) => (iconNames as readonly string[]).includes(n))
const iconOf = (g: ClearGroup): IconName => (g.icon && (iconNames as readonly string[]).includes(g.icon) ? (g.icon as IconName) : 'close')

export function ClearGroupButtons(): ReactNode {
  const [groups] = useRpc('clearGroups.list', 'clearGroups')
  if (!groups?.length) return null
  return (
    <div className="clears-groups" data-testid="clear-groups" aria-label="Clear groups">
      {groups.map((g) => (
        <Tooltip key={g.id} label={`${g.name}${g.hotKey ? ` (${g.hotKey})` : ''}`} side="top">
          <button type="button" className="clear-btn group has" data-testid={`clear-group-${g.id}`} style={{ ['--c' as string]: g.color ?? CLEAR_GROUP_COLORS[0] }}
            onClick={() => void attempt(api.invoke('clearGroups.run', { id: g.id }), toast)}>
            <Icon name={iconOf(g)} size={18} />
            <span className="clear-label">{g.name}</span>
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

function GroupEditor({ group, onClose }: { group: Partial<ClearGroup>; onClose: () => void }): ReactNode {
  const [g, setG] = useState<Partial<ClearGroup>>({ color: CLEAR_GROUP_COLORS[0], icon: 'close', layers: ['slide', 'media'], ...group })
  const [capturing, setCapturing] = useState(false)
  useEffect(() => {
    if (!capturing) return
    const h = (e: KeyboardEvent): void => { const k = keyName(e); if (!k) return; e.preventDefault(); e.stopPropagation(); setG((x) => ({ ...x, hotKey: k === 'Escape' ? undefined : k })); setCapturing(false) }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [capturing])
  const layers = g.layers ?? []
  const toggle = (l: ClearGroup['layers'][number]): void => setG({ ...g, layers: layers.includes(l) ? layers.filter((x) => x !== l) : [...layers, l] })
  const save = async (): Promise<void> => {
    if (!g.name?.trim()) return toast('Give the clear group a name', 'warning')
    await attempt(api.invoke('clearGroups.save', { group: { ...g, name: g.name.trim(), actions: (g.actions ?? []).filter((a) => a.type) } as ClearGroup }), toast)
    onClose()
  }
  return (
    <Modal title={group.id ? 'Edit clear group' : 'New clear group'} onClose={onClose} width={560} data-testid="clear-group-editor"
      footer={<>
        {group.id && <Button variant="danger" onClick={async () => { await api.invoke('clearGroups.remove', { id: group.id! }); onClose() }}>Delete</Button>}
        <div className="grow" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" data-testid="clear-group-save" onClick={() => void save()}>Save</Button>
      </>}>
      <div className="col">
        <Field label="Name"><Input autoFocus data-testid="clear-group-name" value={g.name ?? ''} onChange={(e) => setG({ ...g, name: e.target.value })} placeholder="e.g. CLEAR ALL" /></Field>
        <div className="row">
          <Field label="Icon"><Select value={g.icon ?? 'close'} onChange={(e) => setG({ ...g, icon: e.target.value })}>{ICONS.map((i) => <option key={i} value={i}>{i}</option>)}</Select></Field>
          <div className="ctl-colors">{CLEAR_GROUP_COLORS.map((c) => <button key={c} type="button" className={`ctl-color ${g.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setG({ ...g, color: c })} aria-label={c} />)}</div>
        </div>
        <div className="ctl-sub">What it clears</div>
        <div className="ctl-chips">
          {CLEAR_GROUP_LAYERS.map((l) => <button key={l.value} type="button" data-testid={`clear-layer-${l.value}`} className={`ctl-chip ${layers.includes(l.value) ? 'on' : ''}`} onClick={() => toggle(l.value)}>{l.label}</button>)}
        </div>
        <label className="row"><input type="checkbox" checked={!!g.stopTimers} onChange={(e) => setG({ ...g, stopTimers: e.target.checked || undefined })} /> Stop all timers</label>
        <Field label="Afterwards">
          <Select value={g.then ?? ''} onChange={(e) => setG({ ...g, then: (e.target.value || undefined) as ClearGroup['then'] })}>
            <option value="">Leave the logo / black screen as it is</option><option value="logo">Show the logo</option><option value="blackout">Black screen</option>
          </Select>
        </Field>
        <div className="ctl-sub">Then also…</div>
        <ActionList actions={g.actions} onChange={(actions) => setG({ ...g, actions })} addLabel="+ Add an action" />
        <div className="row">
          <Button active={capturing} onClick={() => setCapturing(true)}>{capturing ? 'Press a key… (Esc = none)' : g.hotKey ? `Key: ${g.hotKey}` : 'Assign a key (e.g. F8)'}</Button>
          {g.hotKey && <Button size="sm" variant="ghost" onClick={() => setG({ ...g, hotKey: undefined })}>Remove key</Button>}
        </div>
      </div>
    </Modal>
  )
}

export function ClearGroupsSettings(): ReactNode {
  const [list] = useRpc('clearGroups.list', 'clearGroups')
  const [edit, setEdit] = useState<Partial<ClearGroup> | null>(null)
  return (
    <div className="ctl-settings col" data-testid="clear-groups-settings">
      <p className="dim">Clear groups are buttons in the Show screen that take a chosen set of things off the screens in one tap.</p>
      <div className="ctl-table">
        {list?.map((g) => (
          <div key={g.id} className="ctl-tr">
            <span className="ctl-color on" style={{ background: g.color ?? CLEAR_GROUP_COLORS[0], width: 14, height: 14 }} />
            <b>{g.name}</b>
            <span className="dim grow">{g.layers.map((l) => CLEAR_GROUP_LAYERS.find((x) => x.value === l)?.label ?? l).join(', ')}{g.then ? ` → ${g.then}` : ''}{g.hotKey ? ` · ${g.hotKey}` : ''}</span>
            <Button size="sm" onClick={() => void attempt(api.invoke('clearGroups.run', { id: g.id }), toast)}>Test</Button>
            <Button size="sm" variant="ghost" onClick={() => setEdit(g)}>Edit</Button>
          </div>
        ))}
      </div>
      <div><Button data-testid="new-clear-group" onClick={() => setEdit({})}>+ New clear group</Button></div>
      {edit && <GroupEditor group={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
