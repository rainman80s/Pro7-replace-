import type { ID, LayerId, LiveMedia, LiveSlide, LiveState, Macro, Presentation, SlideAction, TimerState } from '@shared/model'
import { DEFAULT_ARRANGEMENT_NAME, emptyLiveState, orderedSlides, stepIndex } from '@shared/model'
import { effectiveDestination } from '@shared/looks'
import { cueSequence, playlistItemOf, type CueSide } from '@shared/cue-actions'
import { adjacentPlayable, finishedServiceItem } from '@shared/service-nav'
import { api } from './api'
import { library } from './library'
import { local } from './local'
import { workspace } from './workspace'

export type ActionHandler = (params: Record<string, unknown>, action: SlideAction) => void | Promise<void>

interface Cursor { presentationId: ID; arrangementId?: ID; playlistId?: ID; playlistItemId?: ID }
/** Slides and announcements run side by side: each has its own place, its own timer and its own presentation. */
type SlideLayer = 'slide' | 'announcement'
const layerOf = (p: Pick<Presentation, 'kind'>): SlideLayer => (p.kind === 'announcement' ? 'announcement' : 'slide')

/**
 * The live engine: one authoritative LiveState. Every change bumps `rev` and
 * broadcasts `live.changed`; outputs are pure functions of this state.
 */
class Live {
  state: LiveState = emptyLiveState()
  private actionHandlers = new Map<string, ActionHandler>()
  private autoAdvance: Record<SlideLayer, NodeJS.Timeout | null> = { slide: null, announcement: null }
  /** Context for next/prev and auto-advance, per layer. */
  private cursors: Record<SlideLayer, Cursor | null> = { slide: null, announcement: null }
  /**
   * The presentations on screen. The library only keeps recently used ones in memory, so without this a song
   * could drop out while it is live and Next would do nothing.
   */
  private held: Record<SlideLayer, Presentation | null> = { slide: null, announcement: null }

  /** Where Next / Back operate. */
  get cursor(): Cursor | null { return this.cursors.slide }

  /** A presentation from memory: the library's copy, or the one that is on screen. */
  presentation(id: ID): Presentation | null {
    const held = this.held.slide?.id === id ? this.held.slide : this.held.announcement?.id === id ? this.held.announcement : null
    return library.peek(id) ?? held ?? library.get(id)
  }

  /** The library changed on disk: pick up the new version of what's on screen, then recompute "next". */
  async refreshHeld(ids?: ID[]): Promise<void> {
    for (const layer of ['slide', 'announcement'] as const) {
      const id = this.held[layer]?.id
      if (!id || (ids && !ids.includes(id))) continue
      const p = await library.load(id)
      if (p && this.held[layer]?.id === id) this.held[layer] = p
    }
    this.refreshNext()
  }

  private commit(): LiveState {
    this.state = { ...this.state, rev: this.state.rev + 1 }
    api.emit('live.changed', this.state)
    return this.state
  }

  /** Apply a change to the live state and broadcast it. */
  mutate(fn: (s: LiveState) => void): LiveState {
    fn(this.state)
    return this.commit()
  }

  /** Register a handler for a SlideAction/macro action type, e.g. actions 'midi.send'. */
  registerAction(type: string, handler: ActionHandler): void {
    this.actionHandlers.set(type, handler)
  }

  actionTypes(): string[] {
    return [...this.actionHandlers.keys()].sort()
  }

  async runAction(action: SlideAction): Promise<void> {
    if (!action.type) return
    const h = this.actionHandlers.get(action.type)
    if (!h) return void console.warn('[live] no handler for action', action.type)
    const run = async (): Promise<void> => {
      try {
        await h(action.params ?? {}, action)
      } catch (e) {
        api.emit('ui.notify', { level: 'error', title: `Action failed: ${action.label ?? action.type}`, detail: String(e) })
      }
    }
    if (action.delay) setTimeout(run, action.delay * 1000)
    else await run()
  }

  async runMacro(id: ID): Promise<void> {
    const macros = await workspace.readDoc<Macro[]>('macros', [])
    const m = macros.find((x) => x.id === id || x.name === id)
    if (!m) throw new Error('Macro not found')
    for (const a of m.actions) await this.runAction(a)
  }

  private arrangementName(): string {
    return workspace.config?.defaultArrangementName ?? DEFAULT_ARRANGEMENT_NAME
  }

  private ordered(p: Presentation, arrangementId?: ID) {
    return orderedSlides(p, arrangementId, this.arrangementName())
  }

  /** Recompute "next" for the slide on screen after its song, the arrangement name or the service filter changes. */
  refreshNext(): void {
    const cur = this.state.slide
    if (!cur || cur.index < 0) return
    const p = this.presentation(cur.presentationId)
    if (!p) return
    const slides = this.ordered(p, this.cursor?.presentationId === p.id ? this.cursor.arrangementId : undefined)
    const index = slides.findIndex((s) => s.id === cur.slideId)
    if (index < 0) return
    const ni = stepIndex(slides, index, 1, workspace.config?.serviceFilter)
    const next = ni >= 0 ? { slide: slides[ni], index: ni } : null
    if (index === cur.index && JSON.stringify(next) === JSON.stringify(cur.next ?? null)) return
    this.mutate((s) => { if (s.slide) { s.slide.index = index; s.slide.next = next } })
  }

  goToSlide(req: { presentationId: ID; slideId?: ID; index?: number; playlistId?: ID; playlistItemId?: ID; arrangementId?: ID }): LiveState {
    const p = this.presentation(req.presentationId)
    if (!p) throw new Error('Presentation not found')
    const slides = this.ordered(p, req.arrangementId)
    let index = req.index ?? (req.slideId ? slides.findIndex((s) => s.id === req.slideId) : 0)
    // A slide that's disabled / not in the arrangement can still be clicked.
    let slide = slides[index]
    if (!slide && req.slideId) {
      slide = p.slides.find((s) => s.id === req.slideId)!
      index = -1
    }
    if (!slide) throw new Error('Slide not found')
    const ni = index >= 0 ? stepIndex(slides, index, 1, workspace.config?.serviceFilter) : -1
    const next = ni >= 0 ? { slide: slides[ni], index: ni } : null
    const ls: LiveSlide = {
      presentationId: p.id, presentationTitle: p.title, slideId: slide.id, index, slide, size: p.size, build: 0, next,
      playlistId: req.playlistId, playlistItemId: req.playlistItemId, transition: slide.transition,
      destination: effectiveDestination(slide, p)
    }
    const layer = layerOf(p)
    const prev = this.cueSide(this.state[layer])
    this.held[layer] = p
    this.cursors[layer] = { presentationId: p.id, arrangementId: req.arrangementId, playlistId: req.playlistId, playlistItemId: req.playlistItemId }
    this.mutate((s) => {
      s[layer] = ls
      delete s.cleared[layer]
      if (layer === 'slide') s.serviceItem = req.playlistId && req.playlistItemId ? { playlistId: req.playlistId, itemId: req.playlistItemId } : null
    })
    this.runCues(prev, this.cueSide(ls))
    this.scheduleAutoAdvance(slide.autoAdvance, p)
    return this.state
  }

  /** What the cue sequencer needs to know about a live slide (its presentation, service item and the slide as shown). */
  private cueSide(ls: LiveSlide | null): CueSide | null {
    if (!ls) return null
    const pres = ls.presentationId ? this.presentation(ls.presentationId) : null
    const pl = ls.playlistId ? library.getPlaylist(ls.playlistId) : null
    return { presentation: pres, slide: ls.slide, item: playlistItemOf(pl, ls.playlistItemId) }
  }

  private cueDepth = 0
  /** Fire exit / end / start / enter actions for a slide change, in order. Nested changes made by the actions themselves are capped. */
  runCues(prev: CueSide | null, next: CueSide | null): void {
    const list = cueSequence(prev, next)
    if (!list.length || this.cueDepth >= 3) return
    this.cueDepth++
    try { for (const a of list) void this.runAction(a) } finally { this.cueDepth-- }
  }

  private scheduleAutoAdvance(seconds: number | undefined, p: Presentation): void {
    const layer = layerOf(p)
    const timer = this.autoAdvance[layer]
    if (timer) clearTimeout(timer)
    this.autoAdvance[layer] = null
    if (!seconds || seconds <= 0) return
    this.autoAdvance[layer] = setTimeout(() => {
      const shown = this.state[layer]
      const cursor = this.cursors[layer]
      const latest = this.presentation(p.id)
      if (!latest || !cursor || shown?.presentationId !== p.id) return
      const slides = this.ordered(latest, cursor.arrangementId)
      const filter = workspace.config?.serviceFilter
      let index = stepIndex(slides, shown.index, 1, filter)
      if (index < 0) index = Math.max(0, stepIndex(slides, -1, 1, filter))
      if (slides[index]) this.goToSlide({ ...cursor, index })
    }, seconds * 1000)
  }

  /** Logo/black is up: Next takes it down and shows the current slide instead of silently advancing the hidden one. */
  dismissCover(): boolean {
    if (!this.state.logo && !this.state.blackout) return false
    this.mutate((s) => { s.logo = false; s.blackout = false })
    return true
  }

  step(delta: 1 | -1): LiveState {
    if (delta === 1 && this.dismissCover()) return this.state
    const done = delta === 1 ? finishedServiceItem(this.state) : null
    if (done) { void this.continueService(done); return this.state }
    const cur = this.state.slide
    if (!cur || !this.cursor) return this.state
    const p = this.presentation(cur.presentationId)
    if (!p) return this.state
    // Builds first.
    const maxBuild = Math.max(0, ...cur.slide.elements.map((e) => e.buildIn ?? 0))
    if (delta === 1 && (cur.build ?? 0) < maxBuild) {
      return this.mutate((s) => { s.slide = { ...cur, build: (cur.build ?? 0) + 1 } })
    }
    const slides = this.ordered(p, this.cursor.arrangementId)
    const index = stepIndex(slides, cur.index, delta, workspace.config?.serviceFilter)
    if (index < 0) return this.state
    return this.goToSlide({ ...this.cursor, index })
  }

  private continuing: Promise<void> | null = null
  /**
   * The last slide of a service item is up and someone pressed Next on a phone, MIDI pad, OSC… → start the next item,
   * exactly like the Next button in the operator window (and like it, only when "Carry on into the next item" is on).
   */
  private continueService(from: { playlistId: ID; itemId: ID }): Promise<void> {
    return (this.continuing ??= (async () => {
      if (!local.get('ui.autoContinue', true)) return
      const item = adjacentPlayable(library.getPlaylist(from.playlistId), from.itemId, 1)
      if (item?.type === 'presentation') {
        if (!(await library.load(item.presentationId))) throw new Error(`"${item.title ?? 'The next item'}" is missing from the library`)
        this.goToSlide({ presentationId: item.presentationId, index: 0, playlistId: from.playlistId, playlistItemId: item.id, arrangementId: item.arrangementId })
      } else if (item?.type === 'media') {
        const kind = item.media.kind
        this.setMedia(kind === 'audio' ? 'audio' : kind === 'video' ? 'video' : 'background', { media: item.media, loop: kind === 'image', muted: false, playing: true }, { playlistId: from.playlistId, itemId: item.id })
      }
    })().catch((e) => api.emit('ui.notify', { level: 'error', title: "Couldn't start the next item", detail: e instanceof Error ? e.message : String(e) }))
      .finally(() => { this.continuing = null }))
  }

  /** Next / Back for callers that need to see the result (phone remote, REST): waits until a new item has started. */
  async stepAndWait(delta: 1 | -1): Promise<LiveState> {
    this.step(delta)
    await this.continuing
    return this.state
  }

  setMedia(layer: 'background' | 'video' | 'audio', media: LiveMedia | null, item?: { playlistId: ID; itemId: ID }): LiveState {
    return this.mutate((s) => {
      if (item && media) s.serviceItem = item
      s[layer] = media ? { ...media, playing: media.playing ?? true, startedAt: Date.now(), offset: media.offset ?? 0 } : null
      if (layer !== 'audio') delete s.cleared[layer]
    })
  }

  transport(layer: 'background' | 'video' | 'audio', action: 'play' | 'pause' | 'restart' | 'seek', time?: number): LiveState {
    return this.mutate((s) => {
      const m = s[layer]
      if (!m) return
      const now = Date.now()
      const pos = m.playing && m.startedAt ? (m.offset ?? 0) + (now - m.startedAt) / 1000 : (m.offset ?? 0)
      if (action === 'pause') s[layer] = { ...m, playing: false, offset: pos, startedAt: now }
      if (action === 'play') s[layer] = { ...m, playing: true, offset: pos, startedAt: now }
      if (action === 'restart') s[layer] = { ...m, playing: true, offset: 0, startedAt: now }
      if (action === 'seek') s[layer] = { ...m, offset: time ?? 0, startedAt: now }
    })
  }

  clear(layer: LayerId | 'all' | 'audio'): LiveState {
    // Slides that go away run their "when leaving" / end-of-presentation actions.
    const leaving: LiveSlide[] = []
    if ((layer === 'slide' || layer === 'all') && this.state.slide) leaving.push(this.state.slide)
    if (layer === 'announcement' && this.state.announcement) leaving.push(this.state.announcement)
    const prevs = leaving.map((l) => this.cueSide(l))
    const st = this.clearNow(layer)
    for (const p of prevs) this.runCues(p, null)
    return st
  }

  private clearNow(layer: LayerId | 'all' | 'audio'): LiveState {
    return this.mutate((s) => {
      const clearOne = (l: LayerId | 'audio'): void => {
        if (l === 'slide') s.slide = null
        else if (l === 'announcement') s.announcement = null
        else if (l === 'background') s.background = null
        else if (l === 'video') s.video = null
        else if (l === 'audio') s.audio = null
        else if (l === 'props') s.props = []
        else if (l === 'message') s.messages = []
        else if (l === 'mask') s.mask = null
      }
      // Clearing the slide of the current item also forgets the place in the service (a playing video item keeps it).
      if (layer === 'all' || (layer === 'slide' && s.serviceItem?.itemId === s.slide?.playlistItemId)) s.serviceItem = null
      if (layer === 'all') {
        // "Clear all" leaves announcements and the mask alone by design, like ProPresenter.
        for (const l of ['slide', 'background', 'video', 'audio', 'props', 'message'] as const) clearOne(l)
        s.blackout = false
        s.logo = false
      } else clearOne(layer)
    })
  }

  timer(action: 'upsert' | 'start' | 'stop' | 'reset' | 'remove', t?: Partial<TimerState> & { id: ID }): LiveState {
    return this.mutate((s) => {
      if (!t) return
      const i = s.timers.findIndex((x) => x.id === t.id)
      const cur = i >= 0 ? s.timers[i] : undefined
      const now = Date.now()
      if (action === 'remove') { s.timers = s.timers.filter((x) => x.id !== t.id); return }
      let next: TimerState = { name: 'Timer', kind: 'countdown', duration: 300, running: false, accumulated: 0, ...cur, ...t }
      if (action === 'start' && !next.running) next = { ...next, running: true, startedAt: now }
      if (action === 'stop' && next.running) {
        next = { ...next, running: false, accumulated: (next.accumulated ?? 0) + (now - (next.startedAt ?? now)) / 1000, startedAt: undefined }
      }
      if (action === 'reset') next = { ...next, accumulated: 0, startedAt: next.running ? now : undefined }
      s.timers = i >= 0 ? s.timers.map((x, j) => (j === i ? next : x)) : [...s.timers, next]
    })
  }
}

export const live = new Live()

export function registerLiveApi(): void {
  api.handle('live.get', () => live.state, 'public')
  api.handle('live.goToSlide', async (req) => { await library.load(req.presentationId); return live.goToSlide(req) })
  api.handle('live.showSlide', ({ slide, size, title, layer, transition }) =>
    live.mutate((s) => {
      const ls: LiveSlide = {
        presentationId: '', presentationTitle: title, slideId: slide.id, index: -1, slide,
        size: size ?? workspace.config.defaultSize, build: 0, next: null, transition: transition ?? slide.transition,
        destination: effectiveDestination(slide)
      }
      if (layer === 'announcement') s.announcement = ls
      else { s.slide = ls; s.serviceItem = null }
    })
  )
  api.handle('live.next', () => live.stepAndWait(1))
  api.handle('live.prev', () => live.stepAndWait(-1))
  api.handle('live.setMedia', ({ layer, media, loop, muted, volume, fit, playlistId, playlistItemId }) =>
    live.setMedia(layer, media ? { media, loop: loop ?? (layer === 'background'), muted: muted ?? (layer === 'background'), volume, fit, playing: true } : null, playlistId && playlistItemId ? { playlistId, itemId: playlistItemId } : undefined)
  )
  api.handle('live.transport', ({ layer, action, time }) => live.transport(layer, action, time))
  api.handle('live.clear', ({ layer }) => live.clear(layer))
  api.handle('live.setFlag', ({ flag, value }) => live.mutate((s) => { s[flag] = value }))
  api.handle('live.setProp', ({ id, slide, size }) =>
    live.mutate((s) => {
      s.props = s.props.filter((p) => p.id !== id)
      if (slide) s.props = [...s.props, { id, slide, size: size ?? workspace.config.defaultSize }]
    })
  )
  api.handle('live.setMessage', ({ message, id }) =>
    live.mutate((s) => {
      const mid = message?.id ?? id
      s.messages = s.messages.filter((m) => m.id !== mid)
      if (message) s.messages = [...s.messages, message]
    })
  )
  api.handle('live.setMask', ({ media }) => live.mutate((s) => { s.mask = media }))
  api.handle('live.setStageMessage', ({ text }) => live.mutate((s) => { s.stageMessage = text }))
  api.handle('live.timer', ({ action, timer }) => live.timer(action, timer))
  api.handle('live.runAction', ({ type, params }) => live.runAction({ id: 'adhoc', type, params }))
  api.handle('live.runMacro', ({ id }) => live.runMacro(id))

  // Built-in action types usable from slides and macros.
  live.registerAction('live.clear', (p) => void live.clear((p.layer as LayerId | 'all') ?? 'all'))
  live.registerAction('live.next', () => void live.step(1))
  live.registerAction('live.prev', () => void live.step(-1))
  live.registerAction('live.goToSlide', async (p) => { await library.load((p as { presentationId: ID }).presentationId); live.goToSlide(p as never) })
  live.registerAction('live.flag', (p) => void live.mutate((s) => { s[p.flag as 'blackout' | 'logo' | 'frozen'] = !!p.value }))
  live.registerAction('media.play', (p) => void live.setMedia((p.layer as 'background' | 'video' | 'audio') ?? 'background', { media: p.media as LiveMedia['media'], loop: p.loop as boolean | undefined, muted: p.muted as boolean | undefined, playing: true }))
  live.registerAction('timer.start', (p) => void live.timer('start', p as never))
  live.registerAction('timer.stop', (p) => void live.timer('stop', p as never))
  live.registerAction('timer.reset', (p) => void live.timer('reset', p as never))
  live.registerAction('stage.message', (p) => void live.mutate((s) => { s.stageMessage = String(p.text ?? '') }))
  live.registerAction('macro.run', (p) => live.runMacro(String(p.id)))
}

api.on('workspace.changed', () => live.refreshNext())
api.on('library.changed', (e) => void live.refreshHeld(e?.ids))
