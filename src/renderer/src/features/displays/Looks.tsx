/**
 * Looks (audience presets) in Screen Configuration: a list on the left (create, rename, duplicate, delete, set active)
 * and, for the selected look, a grid of which screens are on and which layers each shows.
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { ID, Look, Theme } from '@shared/model'
import { allThemes } from '@shared/themes'
import { duplicateLook, isLayerOn, isScreenOn, LOOK_LAYERS, setLookLayer, setLookScreen, setLookTheme, snapshotLook, uniqueLookName } from '@shared/looks'
import { Badge, Button, Empty, Input, Select, Toggle, confirm, openContextMenu, toast } from '@ui/index'
import { api, readDoc, useApp } from '../../app/store'
import { newLocalId, useCanvases } from './state'

export const useLooks = (): { looks: Look[]; activeId: ID | null } => {
  const ws = useApp((s) => s.workspace)
  return { looks: ws?.looks ?? [], activeId: ws?.activeLookId ?? null }
}

const saveLooks = (looks: Look[], activeLookId?: ID | null): Promise<unknown> =>
  api.invoke('workspace.update', activeLookId === undefined ? { looks } : { looks, activeLookId })

export const activateLook = (id: ID | null): Promise<unknown> => api.invoke('looks.set', { id })

/** Left-column section listing the looks. `selected` = the look being edited. */
export function LooksSection({ selected, onSelect }: { selected: ID | null; onSelect: (id: ID | null) => void }): ReactNode {
  const canvases = useCanvases()
  const { looks, activeId } = useLooks()
  const [renaming, setRenaming] = useState<ID | null>(null)

  const create = (): void => {
    const look = snapshotLook(newLocalId(), uniqueLookName(looks, 'New look'), canvases)
    void saveLooks([...looks, look]).then(() => onSelect(look.id))
  }
  const duplicate = (l: Look): void => {
    const copy = duplicateLook(l, newLocalId(), uniqueLookName(looks, `${l.name} copy`))
    void saveLooks([...looks, copy]).then(() => onSelect(copy.id))
  }
  const remove = async (l: Look): Promise<void> => {
    if (!(await confirm({ title: `Delete the look “${l.name}”?`, message: 'The screens keep their own settings.', confirmLabel: 'Delete', danger: true }))) return
    await saveLooks(looks.filter((x) => x.id !== l.id), activeId === l.id ? null : undefined)
    if (selected === l.id) onSelect(null)
  }
  const rename = (l: Look, v: string): void => {
    setRenaming(null)
    const n = v.trim()
    if (n && n !== l.name) void saveLooks(looks.map((x) => (x.id === l.id ? { ...x, name: n } : x)))
  }

  return (
    <section className="scr-section" data-section="looks">
      <header className="scr-section-h">
        <span className="scr-section-title">Looks</span>
        <button type="button" className="scr-plus" onClick={create} aria-label="Add look" data-add-look>+</button>
      </header>
      {looks.map((l) => (
        <div key={l.id} className={`scr-row ${selected === l.id ? 'on' : ''}`} data-look={l.id} onClick={() => onSelect(l.id)} onDoubleClick={() => setRenaming(l.id)}
          onContextMenu={(e) => { onSelect(l.id); openContextMenu(e, [
            { label: 'Make active', onSelect: () => void activateLook(l.id) },
            { label: 'Rename', onSelect: () => setRenaming(l.id) },
            { label: 'Duplicate', onSelect: () => duplicate(l) },
            { type: 'separator' },
            { label: 'Delete', danger: true, onSelect: () => void remove(l) }
          ]) }}>
          <span className={`dsp-dot ${activeId === l.id ? 'live' : 'idle'}`} />
          {renaming === l.id
            ? <Input autoFocus defaultValue={l.name} aria-label="Look name" onClick={(e) => e.stopPropagation()} onBlur={(e) => rename(l, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') rename(l, (e.target as HTMLInputElement).value); if (e.key === 'Escape') setRenaming(null) }} />
            : <span className="scr-row-name">{l.name}</span>}
          {activeId === l.id && <span className="scr-row-size">Active</span>}
        </div>
      ))}
      {!looks.length && <div className="scr-empty">No looks yet. A look remembers which screens are on and what each shows — click + to make one.</div>}
    </section>
  )
}

/** Editor for one look: per-screen on/off, layers and theme. */
export function LookEditor({ lookId }: { lookId: ID }): ReactNode {
  const canvases = useCanvases().filter((c) => c.kind === 'audience')
  const [themes, setThemes] = useState<Theme[]>([])
  useEffect(() => { void readDoc<Theme[] | null>('themes', null).then((d) => setThemes(allThemes(d))) }, [])
  const { looks, activeId } = useLooks()
  const look = looks.find((l) => l.id === lookId)
  if (!look) return <div className="scr-detail-empty">Select a look on the left.</div>
  const update = (next: Look): void => void saveLooks(looks.map((l) => (l.id === next.id ? next : l)))
  const active = activeId === look.id
  return (
    <div className="scr-detail lk-editor" data-testid="look-editor">
      <div className="scr-head">
        <div className="grow col" style={{ gap: 4 }}>
          <div className="scr-title">{look.name}</div>
          <span className="dsp-help">Choose which screens are on and what each one shows. Anything you leave alone follows the screen’s own settings.</span>
        </div>
        {active
          ? <Badge tone="live">Active now</Badge>
          : <Button variant="primary" onClick={() => void activateLook(look.id).then(() => toast(`Look “${look.name}” is on`, 'success'))} data-look-activate>Make active</Button>}
        {active && <Button onClick={() => void activateLook(null)}>Turn look off</Button>}
      </div>
      <table className="lk-grid">
        <thead>
          <tr><th>Screen</th><th>On</th>{LOOK_LAYERS.map((l) => <th key={l.id}>{l.label}</th>)}{themes.length > 0 && <th>Theme</th>}</tr>
        </thead>
        <tbody>
          {canvases.map((c) => {
            const on = isScreenOn(look, c)
            return (
              <tr key={c.id} className={on ? '' : 'off'} data-look-screen={c.id}>
                <td><b>{c.name}</b> <span className="dim">{c.width}×{c.height}</span></td>
                <td><Toggle checked={on} onChange={(v) => update(setLookScreen(look, c.id, v))} aria-label={`${c.name} on`} /></td>
                {LOOK_LAYERS.map((l) => (
                  <td key={l.id}><input type="checkbox" disabled={!on} checked={isLayerOn(look, c, l.id)} onChange={(e) => update(setLookLayer(look, c.id, l.id, e.target.checked))} aria-label={`${c.name}: ${l.label}`} /></td>
                ))}
                {themes.length > 0 && (
                  <td>
                    <Select value={look.themes && c.id in look.themes ? (look.themes[c.id] ?? '__none') : ''} disabled={!on} aria-label={`${c.name} theme`}
                      onChange={(e) => update(setLookTheme(look, c.id, e.target.value === '' ? undefined : e.target.value === '__none' ? null : e.target.value))}>
                      <option value="">Screen’s own</option>
                      <option value="__none">No theme</option>
                      {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </Select>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      {!canvases.length && <Empty title="No audience screens">Add a screen first.</Empty>}
    </div>
  )
}
