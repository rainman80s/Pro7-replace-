/** "New ASCII background…": a live generator for looping text-art motion backgrounds (no video file). */
import { useState, type ReactNode } from 'react'
import type { MediaItem } from '@shared/model'
import { ASCII_DEFAULTS, ASCII_PRESETS, CHARSETS, generatedSrc, normalizeAscii, type AsciiParams, type AsciiPattern } from '@shared/ascii'
import { AsciiBackground } from '@shared/render/AsciiBackground'
import { Button, Input, Modal, Select, Slider, toast } from '@ui/index'
import { api } from '../../app/store'

export const GENERATED_FOLDER = 'Generated'
const PATTERNS: [AsciiPattern, string][] = [['waves', 'Waves'], ['rain', 'Rain'], ['noise', 'Drifting clouds'], ['tunnel', 'Tunnel'], ['text', 'Big word']]

/** Save (new or edited) generated background into the media bin. */
export async function saveGenerated(params: AsciiParams, name: string, existing?: MediaItem): Promise<MediaItem> {
  const p = normalizeAscii(params)
  const item: MediaItem = {
    ...existing,
    id: existing?.id ?? crypto.randomUUID().slice(0, 12), kind: 'video', src: generatedSrc(p), name: name.trim() || 'ASCII background',
    generator: { type: 'ascii', params: p }, folder: existing?.folder ?? GENERATED_FOLDER, behavior: existing?.behavior ?? 'background',
    loop: true, fit: 'cover', addedAt: existing?.addedAt ?? new Date().toISOString(), thumbnail: undefined
  }
  return api.invoke('media.update', { item })
}

export function AsciiStudio({ existing, onClose, onSaved }: { existing?: MediaItem; onClose: () => void; onSaved?: (m: MediaItem) => void }): ReactNode {
  const [p, setP] = useState<AsciiParams>(() => normalizeAscii(existing?.generator?.params ?? ASCII_PRESETS[0].params))
  const [name, setName] = useState(existing?.name ?? '')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<AsciiParams>): void => setP((q) => ({ ...q, ...patch }))
  const preset = CHARSETS.find((c) => c.chars === p.charset)?.id ?? 'custom'
  const slider = (label: string, k: 'speed' | 'cellSize' | 'density' | 'contrast' | 'vignette', min: number, max: number, step: number): ReactNode => (
    <label className="field"><span>{label}</span><Slider min={min} max={max} step={step} value={p[k]} onChange={(n) => set({ [k]: n })} aria-label={label} showValue format={(n) => (step >= 1 ? String(Math.round(n)) : n.toFixed(step < 0.1 ? 2 : 2))} /></label>
  )
  const save = async (): Promise<void> => {
    setBusy(true)
    try { const m = await saveGenerated(p, name || (existing ? existing.name : ASCII_PRESETS.find((x) => JSON.stringify(x.params) === JSON.stringify(p))?.name ?? 'ASCII background'), existing); toast(existing ? 'Background updated' : 'Added to the media bin (Generated)', 'success'); onSaved?.(m); onClose() }
    catch (e) { toast(String((e as Error).message ?? e), 'error') } finally { setBusy(false) }
  }
  return (
    <Modal title={existing ? 'Edit ASCII background' : 'New ASCII background'} onClose={onClose} width={860} data-testid="ascii-studio"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={() => void save()} data-testid="ascii-save">{existing ? 'Save changes' : 'Add to media bin'}</Button></>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)', gap: 16 }}>
        <div className="col" style={{ gap: 10 }}>
          <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 8, overflow: 'hidden', background: p.background }} data-testid="ascii-preview"><AsciiBackground params={p} /></div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {ASCII_PRESETS.map((pr) => <Button key={pr.id} size="sm" onClick={() => { setP(pr.params); if (!existing && !name) setName('') }}>{pr.name}</Button>)}
          </div>
          <label className="field"><span>Name</span><Input value={name} placeholder="ASCII background" onChange={(e) => setName(e.target.value)} /></label>
        </div>
        <div className="col" style={{ gap: 10 }}>
          <label className="field"><span>Pattern</span><Select value={p.pattern} onChange={(e) => set({ pattern: e.target.value as AsciiPattern })}>{PATTERNS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select></label>
          {p.pattern === 'text' && <label className="field"><span>Word</span><Input value={p.text} maxLength={24} onChange={(e) => set({ text: e.target.value })} /></label>}
          <label className="field"><span>Characters</span>
            <Select value={preset} onChange={(e) => { const c = CHARSETS.find((x) => x.id === e.target.value); if (c) set({ charset: c.chars }); else set({ charset: p.charset }) }}>
              {CHARSETS.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.chars.trim()})</option>)}<option value="custom">Custom…</option>
            </Select>
          </label>
          {preset === 'custom' && <label className="field"><span>Custom (dark → bright)</span><Input value={p.charset} onChange={(e) => set({ charset: e.target.value })} /></label>}
          <div className="row" style={{ gap: 12 }}>
            <label className="field"><span>Dim</span><input type="color" value={p.colors[0]} onChange={(e) => set({ colors: [e.target.value, p.colors[1]] })} aria-label="Dim color" /></label>
            <label className="field"><span>Bright</span><input type="color" value={p.colors[1]} onChange={(e) => set({ colors: [p.colors[0], e.target.value] })} aria-label="Bright color" /></label>
            <label className="field"><span>Backdrop</span><input type="color" value={p.background} onChange={(e) => set({ background: e.target.value })} aria-label="Backdrop color" /></label>
          </div>
          {slider('Speed', 'speed', 0.1, 3, 0.05)}
          {slider('Character size', 'cellSize', 8, 60, 1)}
          {slider('Amount', 'density', 0, 1, 0.01)}
          {slider('Contrast', 'contrast', 0.5, 3, 0.05)}
          {slider('Dark edges', 'vignette', 0, 1, 0.01)}
          <div><Button size="sm" icon="refresh" onClick={() => setP(ASCII_DEFAULTS)} data-testid="ascii-reset">Reset to defaults</Button></div>
        </div>
      </div>
    </Modal>
  )
}
