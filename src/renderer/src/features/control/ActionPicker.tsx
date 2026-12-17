/**
 * <ActionPicker/> — choose an action type and fill in its parameters. Forms are generated from the
 * parameter schemas the main process publishes (`actions.types`), so new action types appear automatically.
 * Used by the macro editor, triggers, MIDI map, shortcuts — and exported for the slide inspector.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { allStageLayouts } from '@shared/editor-stagelayouts'
import type { StageLayout } from '@shared/model'
import { describeAction, type ActionTypeInfo, type ParamSpec } from '@shared/control'
import type { MediaRef } from '@shared/model'
import { Button, Input, Modal, Select, TextArea } from '@ui/index'
import { api, useApp } from '../../app/store'
import { MediaThumb } from '../media/thumbs'
import { importFromDisk } from '../editor/media-pick'
import { useActionTypes } from './hooks'

export interface PickedAction { type: string; params?: Record<string, unknown>; delay?: number }

interface Option { value: string; label: string }
const optionCache = new Map<string, Promise<Option[]>>()

function listFor(kind: ParamSpec['kind']): Promise<Option[]> {
  const load = async (): Promise<Option[]> => {
    if (kind === 'timer') return (await api.invoke('timers.list')).timers.map((t) => ({ value: t.id, label: t.name }))
    if (kind === 'macro') return (await api.invoke('macros.list')).map((m) => ({ value: m.id, label: m.name }))
    if (kind === 'message') return (await api.invoke('messages.list')).messages.map((m) => ({ value: m.id, label: m.name }))
    if (kind === 'prop') return (await api.invoke('props.list')).props.map((p) => ({ value: p.id, label: p.name }))
    if (kind === 'clearGroup') return (await api.invoke('clearGroups.list')).map((g) => ({ value: g.id, label: g.name }))
    if (kind === 'obsScene') return (await api.invoke('obs.status')).scenes.map((n) => ({ value: n, label: n }))
    if (kind === 'audioPlaylist') return (await api.invoke('audio.list')).playlists.map((p) => ({ value: p.id, label: p.name }))
    if (kind === 'look') return (useApp.getState().workspace?.looks ?? []).map((l) => ({ value: l.id, label: l.name }))
    if (kind === 'stageScreen') return (useApp.getState().workspace?.canvases ?? []).filter((c) => c.kind === 'stage').map((c) => ({ value: c.id, label: c.name }))
    if (kind === 'stageLayout') return allStageLayouts((await api.invoke('workspace.readDoc', { name: 'stageLayouts' })) as StageLayout[] | null).map((l) => ({ value: l.id, label: l.name }))
    return []
  }
  if (!optionCache.has(kind)) {
    const p = load().catch(() => [])
    optionCache.set(kind, p)
    setTimeout(() => optionCache.delete(kind), 3000)
  }
  return optionCache.get(kind)!
}

/** A media chooser with a thumbnail, for "Play media" and anything else that takes a file. */
function MediaField({ value, onChange }: { value: MediaRef | undefined; onChange: (m: MediaRef | undefined) => void }): ReactNode {
  const [open, setOpen] = useState(false)
  const media = useApp((s) => s.media)
  const [q, setQ] = useState('')
  const known = value ? media.find((m) => (value.id && m.id === value.id) || m.src === value.src) : undefined
  const items = media.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()))
  const choose = (m: MediaRef): void => {
    onChange({ id: m.id, kind: m.kind, src: m.src, name: m.name, width: m.width, height: m.height, duration: m.duration, generator: m.generator })
    setOpen(false)
  }
  return (
    <div className="ctl-media" data-testid="action-media">
      <button type="button" className="ctl-media-pick" onClick={() => setOpen(true)} data-testid="action-media-choose">
        <span className="ctl-media-thumb">
          {value ? (known ? <MediaThumb item={known} /> : <span className="dim">{value.kind}</span>) : <span className="dim">＋</span>}
        </span>
        <span className="truncate">{value ? (value.name ?? value.src.split('/').pop()) : 'Choose media…'}</span>
      </button>
      {value && <Button size="sm" variant="ghost" onClick={() => onChange(undefined)} aria-label="Remove media">×</Button>}
      {open && (
        <Modal title="Choose media" onClose={() => setOpen(false)} width={760}
          footer={<><Button onClick={() => void importFromDisk(['image', 'video', 'audio']).then((l) => l[0] && choose(l[0]))}>Import from computer…</Button><div className="grow" /><Button onClick={() => setOpen(false)}>Cancel</Button></>}>
          <Input placeholder="Search media" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
          {!items.length && <div className="dim" style={{ padding: 20, textAlign: 'center' }}>Nothing in the media bin yet — import something.</div>}
          <div className="ed-pick-grid">
            {items.map((m) => (
              <button key={m.id} className="ed-pick-item" onClick={() => choose(m)}><MediaThumb item={m} /><span>{m.name}</span></button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}

function ParamField({ spec, value, onChange }: { spec: ParamSpec; value: unknown; onChange: (v: unknown) => void }): ReactNode {
  const [opts, setOpts] = useState<Option[]>([])
  const isList = ['timer', 'macro', 'message', 'prop', 'audioPlaylist', 'look', 'stageScreen', 'stageLayout', 'clearGroup', 'obsScene'].includes(spec.kind)
  useEffect(() => { if (isList) void listFor(spec.kind).then(setOpts) }, [spec.kind, isList])
  const v = value ?? ''
  let input: ReactNode
  if (spec.kind === 'media') {
    input = <MediaField value={value && typeof value === 'object' ? (value as MediaRef) : undefined} onChange={onChange} />
  } else if (spec.kind === 'obsScene' && !opts.length) {
    // Not connected to OBS: let them type the scene name.
    input = <Input value={String(v)} placeholder="Scene name (connect OBS in Integrations to pick from a list)" onChange={(e) => onChange(e.target.value || undefined)} />
  } else if (spec.kind === 'boolean') {
    input = <input type="checkbox" checked={value === undefined ? !!spec.default : !!value} onChange={(e) => onChange(e.target.checked)} />
  } else if (spec.kind === 'select' || isList) {
    const options = spec.kind === 'select' ? (spec.options ?? []).map((o) => ({ value: String(o.value), label: o.label })) : opts
    input = (
      <Select value={String(v === '' && spec.default !== undefined ? spec.default : v)} onChange={(e) => onChange(e.target.value)}>
        {(spec.optional || v === '') && <option value="">{spec.optional ? '—' : 'Choose…'}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
    )
  } else if (spec.kind === 'number' || spec.kind === 'duration') {
    input = <Input type="number" value={String(v)} min={spec.min} max={spec.max} placeholder={spec.default !== undefined ? String(spec.default) : spec.kind === 'duration' ? 'seconds' : ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
  } else if (spec.kind === 'json') {
    const [text, setText] = [typeof v === 'string' ? v : v === '' ? '' : JSON.stringify(v), (s: string) => { try { onChange(s.trim() ? JSON.parse(s) : undefined) } catch { onChange(s) } }]
    input = <Input value={text} placeholder={spec.hint ?? '{}'} onChange={(e) => setText(e.target.value)} />
  } else if (spec.kind === 'longtext') {
    input = <TextArea rows={3} value={String(v)} onChange={(e) => onChange(e.target.value)} />
  } else {
    input = <Input value={String(v)} placeholder={spec.hint} onChange={(e) => onChange(e.target.value || undefined)} />
  }
  return (
    <label className={`ctl-param ${spec.kind === 'boolean' ? 'inline' : ''}`}>
      <span>{spec.label}</span>
      {input}
    </label>
  )
}

export function ActionPicker({ value, onChange, showDelay, compact }: { value: PickedAction | null; onChange: (a: PickedAction) => void; showDelay?: boolean; compact?: boolean }): ReactNode {
  const types = useActionTypes()
  const info = types.find((t) => t.type === value?.type)
  const groups = useMemo(() => {
    const g = new Map<string, ActionTypeInfo[]>()
    for (const t of types) { if (!g.has(t.category)) g.set(t.category, []); g.get(t.category)!.push(t) }
    return [...g.entries()]
  }, [types])
  const params = value?.params ?? {}
  const visible = (info?.params ?? []).filter((p) => !p.when || p.when.in.includes(params[p.when.key] ?? (info?.params.find((x) => x.key === p.when!.key)?.default)))
  return (
    <div className={`ctl-action ${compact ? 'compact' : ''}`}>
      <label className="ctl-param">
        <span>Do this</span>
        <Select value={value?.type ?? ''} onChange={(e) => onChange({ ...value, type: e.target.value, params: {} })}>
          <option value="">Choose an action…</option>
          {groups.map(([cat, list]) => (
            <optgroup key={cat} label={cat}>
              {list.map((t) => <option key={t.type} value={t.type} disabled={t.available === false}>{t.label}</option>)}
            </optgroup>
          ))}
        </Select>
      </label>
      {info?.description && <div className="ctl-hint">{info.description}</div>}
      {visible.map((spec) => spec.key === '$json'
        ? <ParamField key="$json" spec={spec} value={value?.params} onChange={(v) => onChange({ ...value!, params: (v ?? {}) as Record<string, unknown> })} />
        : <ParamField key={spec.key} spec={spec} value={params[spec.key]} onChange={(v) => {
          const next: Record<string, unknown> = { ...params, [spec.key]: v }
          // Picking a file chooses the layer it belongs on (pictures → background, video → video, sound → audio).
          if (spec.kind === 'media' && v && info?.params.some((x) => x.key === 'layer')) next.layer = (v as MediaRef).kind === 'audio' ? 'audio' : (v as MediaRef).kind === 'video' ? 'video' : 'background'
          onChange({ ...value!, params: next })
        }} />)}
      {showDelay && value?.type && (
        <label className="ctl-param">
          <span>Wait before (seconds)</span>
          <Input type="number" min={0} step={0.5} value={value.delay ?? ''} onChange={(e) => onChange({ ...value, delay: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </label>
      )}
    </div>
  )
}

/** Short summary for lists, e.g. "Start timer · sermon". */
export function ActionSummary({ action }: { action: PickedAction }): ReactNode {
  const types = useActionTypes()
  return <span>{describeAction({ type: action.type, params: action.params }, types)}{action.delay ? ` (after ${action.delay}s)` : ''}</span>
}

export default ActionPicker
