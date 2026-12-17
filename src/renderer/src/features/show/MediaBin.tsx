import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { MediaItem } from '@shared/model'
import { mediaUrl } from '@shared/media'
import { Icon, SearchInput, Tooltip } from '@ui/index'
import { useApp } from '../../app/store'
import { playMedia } from '../media'
import { MediaThumb } from '../media/thumbs'
import { VirtualGrid } from '../../ui/virtual'

export const MEDIA_MIME = 'application/x-reach-media'
const num = (k: string, d: number): number => { try { return Number(localStorage.getItem(k)) || d } catch { return d } }
const flag = (k: string, d: boolean): boolean => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1' } catch { return d } }
const store = (k: string, v: string): void => { try { localStorage.setItem(k, v) } catch { /* private window */ } }
const MIN_H = 120
const MAX_H = 640

/** Persisted open/closed + height of the media bin docked under the slides (ProPresenter's layout). */
export function useBinState(): { open: boolean; height: number; setOpen(o: boolean): void; setHeight(h: number): void } {
  const [open, o] = useState(() => flag('reach.bin.open', true))
  const [height, h] = useState(() => Math.min(MAX_H, Math.max(MIN_H, num('reach.bin.height', typeof window !== 'undefined' && window.innerHeight < 800 ? 170 : 250))))
  return {
    open, height,
    setOpen: (v) => { o(v); store('reach.bin.open', v ? '1' : '0') },
    setHeight: (v) => { const c = Math.min(MAX_H, Math.max(MIN_H, Math.round(v))); h(c); store('reach.bin.height', String(c)) }
  }
}

const fmt = (s?: number): string => {
  if (!s) return ''
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.round(s % 60)).padStart(2, '0')}`
}

/**
 * The media bin: motion backgrounds and stills, organised in bins like ProPresenter's (REACH MEDIA,
 * Mesh Gradients, a seasonal bin…). Hover a video to preview it moving; click to put it on the
 * background layer, where it loops under the lyrics until something replaces it. Drag onto a slide,
 * a section name or the presentation title to make it that slide's background.
 */
export function MediaBin({ height, onHeight, onClose }: { height: number; onHeight(h: number): void; onClose(): void }): ReactNode {
  const media = useApp((s) => s.media)
  const live = useApp((s) => s.live)
  const [q, setQ] = useState('')
  const [bin, setBin] = useState<string>(() => { try { return localStorage.getItem('reach.bin.folder') ?? '*' } catch { return '*' } })
  const [size, setSize] = useState(() => num('reach.bin.thumb', 150))
  const visual = useMemo(() => media.filter((m) => m.kind !== 'audio'), [media])
  const bins = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of visual) if (m.folder) counts.set(m.folder, (counts.get(m.folder) ?? 0) + 1)
    return [...counts].sort((a, b) => a[0].localeCompare(b[0]))
  }, [visual])
  const motion = visual.filter((m) => m.kind === 'video').length
  const pick = (b: string): void => { setBin(b); store('reach.bin.folder', b) }
  const needle = q.trim().toLowerCase()
  const items = visual.filter((m) =>
    (bin === '*' || (bin === '~motion' ? m.kind === 'video' : bin === '' ? !m.folder : m.folder === bin)) &&
    (!needle || m.name.toLowerCase().includes(needle) || m.tags?.some((t) => t.toLowerCase().includes(needle))))
  const onAir = (m: MediaItem): boolean => [live.background, live.video].some((l) => l?.media.src === m.src)

  const startResize = (e: React.PointerEvent): void => {
    e.preventDefault()
    const y0 = e.clientY, h0 = height
    const move = (ev: PointerEvent): void => onHeight(h0 + (y0 - ev.clientY))
    const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <section className="bin" data-testid="media-bin" style={{ height }}>
      <div className="bin-resize" onPointerDown={startResize} role="separator" aria-orientation="horizontal" aria-label="Resize the media bin" />
      <header className="bin-head">
        <span className="t-label">Media</span>
        <span className="bin-count">{items.length} of {visual.length}</span>
        <div className="grow" />
        <SearchInput placeholder="Search backgrounds" value={q} onChange={(e) => setQ(e.target.value)} data-testid="bin-search" className="bin-search" />
        <input type="range" min={100} max={260} value={size} aria-label="Thumbnail size" onChange={(e) => { setSize(Number(e.target.value)); store('reach.bin.thumb', e.target.value) }} />
        <Tooltip label="Hide the media bin">
          <button type="button" className="bin-x" aria-label="Hide the media bin" onClick={onClose}><Icon name="chevronDown" size={14} /></button>
        </Tooltip>
      </header>
      <div className="bin-body">
        <nav className="bin-bins scroll" aria-label="Media bins">
          <BinRow id="*" name="All media" count={visual.length} on={bin === '*'} onPick={pick} icon="image" />
          {motion > 0 && <BinRow id="~motion" name="Motion backgrounds" count={motion} on={bin === '~motion'} onPick={pick} icon="video" />}
          {bins.length > 0 && <div className="bin-bins-h">Bins</div>}
          {bins.map(([name, n]) => <BinRow key={name} id={name} name={name} count={n} on={bin === name} onPick={pick} icon="folder" />)}
        </nav>
        <VirtualGrid className="bin-vgrid" items={items} minItem={size} gap={10} pad={10} itemKey={(m) => m.id}
          style={{ minHeight: 0, background: 'var(--bg-sunken)' }}
          estimateRow={(w) => w * 9 / 16 + 4 + 16}
          render={(m) => <BinItem m={m} live={onAir(m)} />}
          empty={
            <div className="bin-none">
              {media.length ? 'Nothing matches.' : <>No backgrounds yet. Bring in your ProPresenter media bin with <b>Import → ProPresenter media bin</b>, or drop videos onto the Media screen.</>}
            </div>
          } />
      </div>
    </section>
  )
}

function BinRow({ id, name, count, on, onPick, icon }: { id: string; name: string; count: number; on: boolean; onPick(id: string): void; icon: 'image' | 'video' | 'folder' }): ReactNode {
  return (
    <button type="button" className={`bin-row ${on ? 'on' : ''}`} data-testid="bin-row" onClick={() => onPick(id)}>
      <Icon name={icon} size={13} /><span className="truncate grow">{name}</span><span className="bin-row-n">{count}</span>
    </button>
  )
}

/** One tile. Videos play a muted preview while hovered (one at a time, so 50 loops don't decode at once). */
function BinItem({ m, live }: { m: MediaItem; live: boolean }): ReactNode {
  const [hover, setHover] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const video = m.kind === 'video'
  return (
    <div className={`bin-item ${live ? 'live' : ''}`} data-testid="bin-item" draggable title={`${m.name} — click to show as the background, drag onto a slide`}
      onDragStart={(e) => { e.dataTransfer.setData(MEDIA_MIME, JSON.stringify({ ...m, thumbnail: undefined })); e.dataTransfer.effectAllowed = 'copy' }}
      onMouseEnter={() => { if (video) timer.current = setTimeout(() => setHover(true), 180) }}
      onMouseLeave={() => { clearTimeout(timer.current); setHover(false) }}
      onClick={() => playMedia(m)}>
      <div className="bin-frame">
        <MediaThumb item={m} />
        {hover && <video className="bin-preview" src={mediaUrl(m)} muted autoPlay loop playsInline />}
        {video && <span className="bin-badge"><Icon name="video" size={10} />{fmt(m.duration)}</span>}
        {live && <span className="bin-live">LIVE</span>}
      </div>
      <span className="bin-name truncate">{m.name}</span>
    </div>
  )
}
