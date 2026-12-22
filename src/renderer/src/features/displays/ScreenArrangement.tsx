/**
 * Arrangement: the screens of one canvas laid out the way they hang in the room (like macOS display arrangement).
 * Drag a screen to move it (edges snap together; hold Alt to move freely), click one to set up its output,
 * add a detected display / SDI port / network TV as a new screen, swap the order with one click.
 * The slide editor shows the same layout as guides, so slides and media can be designed across every screen.
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import type { Canvas, ID, Look, Output, Rect, Region, Size, Theme } from '@shared/model'
import { mainRegion } from '@shared/model'
import { moveScreen, placeNewScreen, readingOrder, reverseStack, snapScreen, stackDirection } from '@shared/arrange'
import { sortDeckLinkModes } from '@shared/decklink'
import { isGroup } from '@shared/outputs'
import { setLookTheme, snapshotLook, uniqueLookName } from '@shared/looks'
import { lyricsRegion, lyricsThemeForCanvas } from '@shared/themes'
import { Button, Field, Modal, Select, openMenuAt, toast, type MenuItems } from '@ui/index'
import { api, readDoc, useApp, writeDoc } from '../../app/store'
import { openDoc, useEditor } from '../editor/store'
import { newLocalId, removeOutput, saveOutput, useDisplays } from './state'
import { destSizeOf, initialPlacement, type Sel } from './screens-logic'

const COLORS = ['#3886CE', '#E6A20F', '#4fa88b', '#d8523f', '#9b6bd1', '#e0739c', '#6f6e6a']
const MAX_H = 300

type Drag = { id: ID; start: { x: number; y: number }; orig: Rect; moved: boolean }

const arrange = (canvasId: ID, regions: Region[]): Promise<Canvas | null> => api.invoke('displays.arrange', { canvasId, regions })

export function ScreenArrangement({ canvas, sel, onSelect }: { canvas: Canvas; sel: Sel; onSelect: (s: Sel) => void }): ReactNode {
  const outputs = useApp((s) => s.outputs)
  const displays = useApp((s) => s.displays)
  const { receivers, ports, health } = useDisplays()
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(640)
  const [draft, setDraft] = useState<Rect | null>(null)
  const [lyrics, setLyrics] = useState(false)
  const drag = useRef<Drag | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // A single-screen canvas shows as one box (the whole canvas).
  const screens: Region[] = canvas.regions.length ? canvas.regions : [{ id: '', name: canvas.name, rect: { x: 0, y: 0, w: canvas.width, h: canvas.height } }]
  // Leave room around the screens so one can be dragged above / beside the others.
  const pad = 0.18
  const spanW = canvas.width * (1 + 2 * pad)
  const spanH = canvas.height * (1 + 2 * pad)
  const k = Math.min((w - 2) / spanW, MAX_H / spanH)
  const ox = canvas.width * pad
  const oy = canvas.height * pad

  const outputFor = (regionId: ID): Output | undefined => outputs.find((o) => !isGroup(o) && o.canvasId === canvas.id && (o.regionId ?? '') === regionId)
  const outLabel = (o: Output | undefined): string => {
    if (!o) return 'No output yet'
    const t = o.target
    if (t.type === 'display') { const d = displays.find((x) => x.key === t.displayKey); return d ? d.customName || d.label : 'Display (not connected)' }
    if (t.type === 'decklink') return ports.find((p) => p.key === t.device)?.displayName ?? 'SDI port'
    if (t.type === 'network') return receivers.find((r) => r.id === t.receiverId)?.name ?? 'Network display'
    if (t.type === 'ndi') return `NDI “${t.name}”`
    return t.type === 'window' ? 'Window' : 'Placeholder'
  }
  const dot = (o: Output | undefined): string => {
    const h = o && health.find((x) => x.outputId === o.id)
    return !h ? 'idle' : !h.ok ? 'bad' : h.status === 'live' ? 'live' : 'idle'
  }

  const toCanvas = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const r = box.current!.querySelector('.arr-stage')!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / k - ox, y: (e.clientY - r.top) / k - oy }
  }
  const onDown = (e: RPointerEvent, r: Region): void => {
    e.preventDefault()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    drag.current = { id: r.id, start: toCanvas(e), orig: { ...r.rect }, moved: false }
  }
  const onMove = (e: RPointerEvent): void => {
    const d = drag.current
    if (!d || !canvas.regions.length) return
    const p = toCanvas(e)
    const dx = p.x - d.start.x, dy = p.y - d.start.y
    if (!d.moved && Math.hypot(dx * k, dy * k) < 4) return
    d.moved = true
    const others = canvas.regions.filter((r) => r.id !== d.id).map((r) => r.rect)
    setDraft(snapScreen({ ...d.orig, x: d.orig.x + dx, y: d.orig.y + dy }, others, e.altKey ? 0 : 14 / k))
  }
  const onUp = (r: Region): void => {
    const d = drag.current
    drag.current = null
    const to = draft
    setDraft(null)
    if (!d?.moved || !to) { onSelect(r.id ? { canvasId: canvas.id, regionId: r.id } : { canvasId: canvas.id }); return }
    const next = moveScreen(canvas.regions, d.id, to)
    if (!next) return void toast('Screens can’t overlap', 'warning', 'Drop it next to the other screen. It snaps into place.')
    void arrange(canvas.id, next.regions)
  }

  /** Turn a one-screen canvas into a multi-screen one, then add a screen of `size` sent to `target`. */
  const addScreen = async (name: string, size: Size, target?: Output['target']): Promise<void> => {
    let regions = canvas.regions
    if (!regions.length) {
      const first: Region = { id: newLocalId(), name: canvas.name, rect: { x: 0, y: 0, w: canvas.width, h: canvas.height } }
      regions = [first]
      // Outputs that showed the whole canvas now show its first screen.
      for (const o of outputs.filter((x) => x.canvasId === canvas.id && !x.regionId)) await saveOutput({ ...o, regionId: first.id })
    }
    const region: Region = { id: newLocalId(), name, rect: placeNewScreen(regions, size) }
    await arrange(canvas.id, [...regions, region])
    if (target) {
      const o: Output = { id: newLocalId(), name: `${canvas.name} › ${name}`, canvasId: canvas.id, regionId: region.id, target, enabled: true }
      o.placement = initialPlacement(size, destSizeOf(o, displays, receivers, ports, size))
      await saveOutput(o)
    }
    onSelect({ canvasId: canvas.id, regionId: region.id })
  }

  const removeScreen = async (r: Region): Promise<void> => {
    for (const o of outputs.filter((x) => x.canvasId === canvas.id && x.regionId === r.id)) await removeOutput(o.id)
    const rest = canvas.regions.filter((x) => x.id !== r.id)
    // Back to one screen: it becomes the whole canvas again.
    if (rest.length === 1) {
      for (const o of outputs.filter((x) => x.canvasId === canvas.id && x.regionId === rest[0].id)) await saveOutput({ ...o, regionId: undefined })
      await api.invoke('workspace.update', { canvases: (useApp.getState().workspace?.canvases ?? []).map((c) => (c.id === canvas.id ? { ...c, width: rest[0].rect.w, height: rest[0].rect.h, regions: [] } : c)) })
    } else await arrange(canvas.id, rest)
    onSelect({ canvasId: canvas.id })
  }

  const used = new Set(outputs.filter((o) => !isGroup(o)).map((o) => {
    const t = o.target
    return t.type === 'display' ? `display:${t.displayKey}` : t.type === 'decklink' ? `decklink:${t.device}` : t.type === 'network' ? `network:${t.receiverId}` : ''
  }))
  const addMenu = (el: Element): void => {
    const free = displays.filter((d) => d.connected !== false && !d.operator && !used.has(`display:${d.key}`))
    const sdi = ports.filter((p) => p.connected && !used.has(`decklink:${p.key}`))
    const tvs = receivers.filter((r) => r.connected && !used.has(`network:${r.id}`))
    const items: MenuItems = [
      { type: 'heading', label: 'Connected to this computer' },
      ...free.map((d) => {
        const size = d.nativeSize ?? { width: d.bounds.width, height: d.bounds.height }
        return { label: `${d.customName || d.label} (${size.width}×${size.height})`, testId: `arr-add-display-${d.key}`, onSelect: () => void addScreen(d.customName || d.label, size, { type: 'display', displayKey: d.key }) }
      }),
      ...sdi.map((p) => {
        const modes = sortDeckLinkModes(p.modes)
        const mode = modes.find((m) => m.id === 'Hp29') ?? modes.find((m) => m.width === 1920 && m.height === 1080) ?? modes[0]
        const size = mode ? { width: mode.width, height: mode.height } : { width: 1920, height: 1080 }
        return { label: `${p.displayName} (SDI, ${size.width}×${size.height})`, testId: `arr-add-decklink-${p.key}`, onSelect: () => void addScreen(p.displayName, size, mode ? { type: 'decklink', device: p.key, mode: mode.id, keying: 'none' } : undefined) }
      }),
      ...tvs.map((r) => {
        const size = r.width && r.height ? { width: r.width, height: r.height } : { width: 1920, height: 1080 }
        return { label: `${r.name} (network, ${size.width}×${size.height})`, onSelect: () => void addScreen(r.name, size, { type: 'network', receiverId: r.id }) }
      }),
      !free.length && !sdi.length && !tvs.length && { type: 'item', label: 'Nothing new detected', disabled: true, onSelect: () => {} },
      { type: 'separator' },
      { type: 'heading', label: 'Not connected yet' },
      { label: 'Screen 1920×1080', testId: 'arr-add-hd', onSelect: () => void addScreen(`Screen ${screens.length + 1}`, { width: 1920, height: 1080 }) },
      { label: 'LED strip 1920×320', testId: 'arr-add-strip', onSelect: () => void addScreen('LED Lyrics', { width: 1920, height: 320 }) }
    ]
    openMenuAt(el, items, { align: 'end' })
  }

  const multi = canvas.regions.length > 1
  const dir = stackDirection(canvas.regions)
  const order = readingOrder(canvas.regions)
  return (
    <section className="arr" data-arrangement={canvas.id}>
      <header className="arr-head row">
        <span className="arr-title">Arrangement</span>
        <span className="dim">{canvas.width}×{canvas.height}{multi ? ` · ${canvas.regions.length} screens` : ''}</span>
        <div className="grow" />
        {multi && <Button size="sm" onClick={() => void arrange(canvas.id, reverseStack(canvas.regions).regions)} data-arr-swap title="Reverse the order of the screens">{canvas.regions.length === 2 ? (dir === 'vertical' ? 'Swap top / bottom' : 'Swap left / right') : 'Reverse order'}</Button>}
        {multi && canvas.kind === 'audience' && <Button size="sm" onClick={() => setLyrics(true)} data-arr-lyrics title="A theme + look that put lyrics on one screen and the song’s media on another">Lyrics look…</Button>}
        <Button size="sm" onClick={(e) => addMenu(e.currentTarget)} data-arr-add>+ Add screen</Button>
      </header>
      <div className="arr-wrap" ref={box}>
        <div className="arr-stage" style={{ width: spanW * k, height: spanH * k }}>
          {screens.map((r, i) => {
            const rect = draft && drag.current?.id === r.id ? draft : r.rect
            const o = outputFor(r.id)
            const on = (sel.regionId ?? '') === r.id
            return (
              <div key={r.id || 'whole'} className={`arr-screen ${on ? 'on' : ''} ${drag.current?.id === r.id && draft ? 'dragging' : ''}`} data-arr-screen={r.name}
                style={{ left: (rect.x + ox) * k, top: (rect.y + oy) * k, width: rect.w * k, height: rect.h * k, ['--rc' as string]: COLORS[i % COLORS.length] }}
                onPointerDown={(e) => onDown(e, r)} onPointerMove={onMove} onPointerUp={() => onUp(r)}
                onContextMenu={(e) => { if (!r.id) return; e.preventDefault(); openMenuAt(e.currentTarget, [{ label: `Remove “${r.name}”`, danger: true, onSelect: () => void removeScreen(r) }]) }}>
                <span className="arr-name"><span className={`dsp-dot ${dot(o)}`} />{r.name}</span>
                <span className="arr-meta">{r.rect.w}×{r.rect.h} · {outLabel(o)}</span>
                {multi && <span className="arr-pos">{order.findIndex((x) => x.id === r.id) + 1}</span>}
              </div>
            )
          })}
        </div>
      </div>
      <p className="dsp-help arr-help">
        {multi
          ? 'Drag the screens to match how they hang in the room. They snap together; hold Alt to move freely. Click a screen to choose its output and size. The Edit screen shows this same layout.'
          : 'One screen. To design across several (an LED wall with a lyric strip, side-by-side TVs), click “+ Add screen” and drag them into place.'}
      </p>
      {lyrics && <LyricsLookModal canvas={canvas} onClose={() => setLyrics(false)} />}
    </section>
  )
}

/** Make a lyrics theme for this canvas and a "Lyrics" look that uses it, then (optionally) open it in Edit. */
function LyricsLookModal({ canvas, onClose }: { canvas: Canvas; onClose: () => void }): ReactNode {
  const ws = useApp((s) => s.workspace)
  const [lyr, setLyr] = useState<ID>(lyricsRegion(canvas.regions)?.id ?? '')
  const [media, setMedia] = useState<ID>(mainRegion(canvas.regions.filter((r) => r.id !== (lyricsRegion(canvas.regions)?.id ?? '')))?.id ?? '')
  const [busy, setBusy] = useState(false)
  const create = async (edit: boolean): Promise<void> => {
    setBusy(true)
    try {
      const looks = ws?.looks ?? []
      const theme = lyricsThemeForCanvas(canvas, { id: newLocalId(), lyricsRegionId: lyr, mediaRegionId: media || null })
      const doc = await readDoc<Theme[] | null>('themes', null)
      const mine = Array.isArray(doc) ? doc : []
      await writeDoc('themes', [...mine, theme])
      const existing = looks.find((l) => l.name.toLowerCase() === 'lyrics')
      const base: Look = existing ?? snapshotLook(newLocalId(), uniqueLookName(looks, 'Lyrics'), ws?.canvases ?? [])
      const look = setLookTheme(base, canvas.id, theme.id)
      await api.invoke('workspace.update', { looks: existing ? looks.map((l) => (l.id === look.id ? look : l)) : [...looks, look] })
      toast(`“${look.name}” look ready`, 'success', `Songs are restyled with “${theme.name}” on ${canvas.name} while that look is active.`)
      onClose()
      if (edit) {
        await openDoc('theme', theme.id)
        useEditor.setState({ canvasId: canvas.id, mode: 'design', selection: [] })
        useApp.getState().setView('edit')
      }
    } catch (e) {
      toast('Could not make the lyrics look', 'error', String((e as Error).message ?? e))
    } finally { setBusy(false) }
  }
  return (
    <Modal title={`Lyrics look for ${canvas.name}`} onClose={onClose} width={480}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={busy || !lyr} onClick={() => void create(false)} data-lyrics-create>Create</Button><Button variant="primary" disabled={busy || !lyr} onClick={() => void create(true)} data-lyrics-create-edit>Create and edit</Button></>}>
      <div className="col" style={{ gap: 10 }}>
        <span className="dsp-help">Songs stay as they are (built at 1920×1080). While the “Lyrics” look is on, {canvas.name} shows the words on one screen and the song’s background video or image on another. You can restyle the theme in Edit like any slide.</span>
        <Field label="Lyrics go on">
          <Select value={lyr} onChange={(e) => { setLyr(e.target.value); if (e.target.value === media) setMedia('') }} data-lyrics-region>
            {canvas.regions.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.rect.w}×{r.rect.h})</option>)}
          </Select>
        </Field>
        <Field label="Media plays on">
          <Select value={media} onChange={(e) => setMedia(e.target.value)} data-media-region>
            <option value="">Every screen (behind the lyrics too)</option>
            {canvas.regions.filter((r) => r.id !== lyr).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.rect.w}×{r.rect.h})</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}
