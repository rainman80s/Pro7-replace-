import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getApi } from '@shared/client'
import { DEFAULT_ARRANGEMENT_NAME, groupOfSlide, orderedSlides, slideInService, slideText, type ID, type LiveState, type Playlist, type Presentation, type WorkspaceConfig } from '@shared/model'

const api = getApi()

/** Notes for the slide that's up: the reason a preacher holds the phone. */
export function Notes({ live, playlists }: { live: LiveState; playlists: Playlist[] }): ReactNode {
  const item = playlists.find((p) => p.id === live.slide?.playlistId)?.items.find((i) => i.id === live.slide?.playlistItemId)
  const text = [live.slide?.slide.notes, item && 'notes' in item ? item.notes : undefined].map((t) => t?.trim()).filter(Boolean).join('\n\n')
  if (!text) return null
  return <div className="rm-card"><div className="rm-label">Notes</div><div className="rm-notes" data-testid="rm-notes">{text}</div></div>
}

/** Every slide of what's live, in the order it plays. Tap one to go straight to it. */
export function SlideList({ live, playlists, connected }: { live: LiveState; playlists: Playlist[]; connected: boolean }): ReactNode {
  const [p, setP] = useState<Presentation | null>(null)
  const [workspace, setWorkspace] = useState<WorkspaceConfig | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const touched = useRef(0)
  const cur = live.slide
  const id: ID | undefined = cur?.presentationId || undefined

  useEffect(() => {
    let gone = false
    const load = (): void => { if (id) void api.invoke('library.get', { id }).then((x) => { if (!gone) setP(x) }).catch(() => {}); else setP(null) }
    load()
    void api.invoke('workspace.get').then((w) => { if (!gone) setWorkspace(w) }).catch(() => {})
    const offs = [api.on('library.changed', (e) => { if (!e?.ids || e.ids.includes(id ?? '')) load() }), api.on('workspace.changed', setWorkspace)]
    return () => { gone = true; offs.forEach((o) => o()) }
  }, [id, connected])

  const item = playlists.find((x) => x.id === cur?.playlistId)?.items.find((i) => i.id === cur?.playlistItemId)
  const arrangementId = item?.type === 'presentation' ? item.arrangementId : undefined
  const slides = useMemo(() => (p ? orderedSlides(p, arrangementId, workspace?.defaultArrangementName ?? DEFAULT_ARRANGEMENT_NAME) : []), [p, arrangementId, workspace])

  // Follow the live slide, but not while someone is scrolling ahead to find the next one.
  useEffect(() => {
    const box = list.current
    const el = box?.querySelector<HTMLElement>('.cur')
    if (!box || !el || Date.now() - touched.current < 6000) return
    box.scrollTop = el.offsetTop - box.clientHeight / 3
  }, [cur?.index, slides])

  if (!p || !cur || p.id !== id || slides.length < 2) return null
  const touch = (): void => { touched.current = Date.now() }
  return (
    <div className="rm-card">
      <div className="rm-label">Slides</div>
      <div className="rm-items rm-slides" ref={list} onTouchMove={touch} onWheel={touch} data-testid="rm-slides">
        {slides.map((s, i) => slideInService(s, workspace?.serviceFilter) && (
          <button key={`${s.id}-${i}`} className={`rm-btn sm rm-item rm-slide-row ${cur.index === i ? 'cur' : ''}`} disabled={!connected} aria-current={cur.index === i || undefined}
            onClick={() => { touched.current = 0; void api.invoke('live.goToSlide', { presentationId: p.id, index: i, playlistId: cur.playlistId, playlistItemId: cur.playlistItemId, arrangementId }).catch(() => {}) }}>
            <b>{i + 1}</b>
            <span>{slideText(s).split('\n').filter(Boolean).slice(0, 2).join(' / ') || s.label || 'Picture or video'}<small>{s.label || groupOfSlide(p, s.id)?.name}</small></span>
          </button>
        ))}
      </div>
    </div>
  )
}
