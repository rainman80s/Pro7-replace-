/** Settings → Lyrics: defaults for "Format song", auto-correct for imported songs, and "Format all songs…". */
import { useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_LYRIC_FORMAT_DOC, type LyricFormatDoc } from '@shared/lyric-format'
import { applyGroupColors } from '@shared/group-colors'
import { DEFAULT_ARRANGEMENT_NAME } from '@shared/model'
import { Button, Input, Toggle, toast } from '@ui/index'
import { defineFeature } from '../../app/feature'
import { api, useApp } from '../../app/store'
import { BulkFormat } from './BulkFormat'
import { FormatSettingsForm } from './FormatSettings'

function LyricsSettings(): ReactNode {
  const [doc, setDoc] = useState<LyricFormatDoc>(DEFAULT_LYRIC_FORMAT_DOC)
  const [bulk, setBulk] = useState(false)
  const workspace = useApp((s) => s.workspace)
  const [busy, setBusy] = useState(false)
  const matchAll = async (): Promise<void> => {
    setBusy(true)
    try {
      let n = 0
      for (const row of await api.invoke('library.list')) {
        const p = await api.invoke('library.get', { id: row.id })
        if (!p) continue
        const next = applyGroupColors(p, workspace?.groupColors, true)
        if (next !== p) { await api.invoke('library.save', { presentation: next }); n++ }
      }
      toast(n ? `Matched group colours in ${n} song${n === 1 ? '' : 's'}` : 'Every song already matches', 'success')
    } catch (e) { toast("Couldn't match colours", 'error', String(e)) }
    setBusy(false)
  }
  useEffect(() => { void api.invoke('lyrics.settings').then(setDoc).catch(() => {}) }, [])
  const save = (patch: Partial<LyricFormatDoc>): void => {
    const next = { ...doc, ...patch }
    setDoc(next)
    void api.invoke('lyrics.setSettings', patch).catch(() => {})
  }
  return (
    <div className="col" style={{ gap: 14 }} data-testid="settings-lyrics-body">
      <Toggle checked={doc.autoCorrectImported} onChange={(v) => save({ autoCorrectImported: v })} label="Auto-correct imported songs (ProPresenter, Planning Center, pasted lyrics)" data-testid="auto-correct" />
      <div>
        <div className="dim" style={{ marginBottom: 6 }}>Defaults for “Format song” (shared by every computer using this workspace)</div>
        <FormatSettingsForm value={doc.format} onChange={(format) => save({ format })} />
      </div>
      <div className="row" style={{ gap: 10 }}>
        <span>Default arrangement name</span>
        <Input key={workspace?.defaultArrangementName} defaultValue={workspace?.defaultArrangementName ?? DEFAULT_ARRANGEMENT_NAME} data-testid="default-arrangement" style={{ width: 160 }}
          onBlur={(e) => { const v = e.target.value.trim(); if (v !== (workspace?.defaultArrangementName ?? DEFAULT_ARRANGEMENT_NAME)) void api.invoke('workspace.update', { defaultArrangementName: v }) }} />
        <span className="dim">Songs with an arrangement of this name play it by default.</span>
      </div>
      <div className="row"><Button disabled={busy} onClick={() => void matchAll()} data-testid="match-colours-all">Match group colours in all songs</Button><span className="dim" style={{ marginLeft: 10 }}>Verse blue, Chorus red, Bridge purple… one palette for every song.</span></div>
      <div className="row"><Button onClick={() => setBulk(true)} data-testid="format-all">Format all songs…</Button><span className="dim" style={{ marginLeft: 10 }}>Shows what would change first.</span></div>
      {bulk && <BulkFormat settings={doc.format} onClose={() => setBulk(false)} />}
    </div>
  )
}

export default defineFeature({ id: 'lyrics', settings: [{ id: 'lyrics', title: 'Lyrics', order: 45, component: LyricsSettings }] })
