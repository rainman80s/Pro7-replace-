/** "Choose an image/video" dialog backed by the media bin (with import from disk). */
import { useMemo, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import type { MediaItem, MediaRef } from '@shared/model'
import { Button, Icon, Input, Modal } from '@ui/index'
import { api, useApp } from '../../app/store'
import { MediaThumb } from '../media/thumbs'
import { MEDIA_EXTENSIONS } from '@shared/media'

const usePick = create<{ kinds: MediaRef['kind'][] | null; resolve: ((m: MediaRef | null) => void) | null }>(() => ({ kinds: null, resolve: null }))

export function pickMedia(kinds: MediaRef['kind'][]): Promise<MediaRef | null> {
  return new Promise((resolve) => {
    usePick.getState().resolve?.(null)
    usePick.setState({ kinds, resolve })
  })
}

export async function importFromDisk(kinds: MediaRef['kind'][]): Promise<MediaItem[]> {
  const ext = kinds.flatMap((k) => (k === 'image' ? MEDIA_EXTENSIONS.IMAGE : k === 'video' ? MEDIA_EXTENSIONS.VIDEO : MEDIA_EXTENSIONS.AUDIO))
  const paths = await api.invoke('system.pickFiles', { title: 'Import media', multi: true, filters: [{ name: 'Media', extensions: ext }] })
  if (!paths.length) return []
  return api.invoke('media.import', { paths })
}

const fmtDur = (n?: number): string => (n ? `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}` : '')

export function MediaPicker(): ReactNode {
  const { kinds, resolve } = usePick()
  const media = useApp((s) => s.media)
  const [q, setQ] = useState('')
  const [bin, setBin] = useState('*')
  const pool = useMemo(() => (kinds ? media.filter((m) => kinds.includes(m.kind)) : []), [media, kinds])
  const bins = useMemo(() => {
    const c = new Map<string, number>()
    for (const m of pool) if (m.folder) c.set(m.folder, (c.get(m.folder) ?? 0) + 1)
    return [...c].sort((a, b) => a[0].localeCompare(b[0]))
  }, [pool])
  if (!kinds || !resolve) return null
  const done = (m: MediaRef | null): void => { usePick.setState({ kinds: null, resolve: null }); resolve(m) }
  const motion = pool.filter((m) => m.kind === 'video').length
  const needle = q.trim().toLowerCase()
  const items = pool.filter((m) => (bin === '*' || (bin === '~motion' ? m.kind === 'video' : m.folder === bin)) && (!needle || m.name.toLowerCase().includes(needle)))
  const Row = ({ id, name, n, icon }: { id: string; name: string; n: number; icon: 'image' | 'video' | 'folder' }): ReactNode => (
    <button type="button" className={`bin-row ${bin === id ? 'on' : ''}`} onClick={() => setBin(id)} data-testid="pick-bin"><Icon name={icon} size={13} /><span className="truncate grow">{name}</span><span className="bin-row-n">{n}</span></button>
  )
  return (
    <Modal title="Choose media" onClose={() => done(null)} width={820}
      footer={<><Button onClick={() => void importFromDisk(kinds).then((list) => list[0] && done(list[0]))}>Import from computer…</Button><div className="grow" /><Button onClick={() => done(null)}>Cancel</Button></>}>
      <Input placeholder="Search media" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
      <div className="ed-pick-wrap">
        <nav className="ed-pick-bins" aria-label="Media bins">
          <Row id="*" name="All media" n={pool.length} icon="image" />
          {motion > 0 && <Row id="~motion" name="Motion backgrounds" n={motion} icon="video" />}
          {bins.map(([name, n]) => <Row key={name} id={name} name={name} n={n} icon="folder" />)}
        </nav>
        <div style={{ minWidth: 0, flex: 1 }}>
          {!items.length && <div className="dim" style={{ padding: 20, textAlign: 'center' }}>{pool.length ? 'Nothing matches.' : 'Nothing in the media bin yet — import something.'}</div>}
          <div className="ed-pick-grid">
            {items.map((m) => (
              <button key={m.id} className="ed-pick-item" onClick={() => done(m)}>
                <span className="bin-frame" style={{ position: 'relative', display: 'block' }}>
                  <MediaThumb item={m} />
                  {m.kind === 'video' && <span className="bin-badge"><Icon name="video" size={10} />{fmtDur(m.duration)}</span>}
                </span>
                <span>{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}
