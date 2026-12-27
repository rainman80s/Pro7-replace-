/**
 * Reach Presenter — core document model.
 *
 * This file is the contract between every part of the app. Changes here must be
 * ADDITIVE (new optional fields / new union members) so parallel work never breaks.
 *
 * Coordinates: every element frame is in PIXELS of the space it was designed in.
 *  - `slide.elements` are designed in `presentation.size` (default 1920x1080).
 *  - `slide.variants[canvasId]` are designed in that canvas's own pixel size.
 * The renderer scales the design space to the target (contain + center).
 */

export type ID = string

export interface Size {
  width: number
  height: number
}
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/* ───────────────────────────── Canvases & outputs ───────────────────────────── */

/**
 * A Canvas is a LOGICAL screen: "Main Screen", "LED Wall", "Lobby TVs", "Stage Display".
 * It is part of the shared workspace (synced between computers).
 *
 * A canvas may be split into Regions — e.g. a stacked LED wall is one canvas
 * (1920x2160) with two regions "LED Top" and "LED Bottom". The editor draws region
 * guides so one slide can be designed across the whole wall, and each region is
 * routed to its own physical output.
 */
export interface Canvas {
  id: ID
  name: string
  kind: 'audience' | 'stage'
  width: number
  height: number
  regions: Region[]
  /** Which live layers this canvas shows. Omitted = all. (Replaces ProPresenter "Looks".) */
  layers?: Partial<Record<LayerId, boolean>>
  /** Stage canvases: which stage layout to show. */
  stageLayoutId?: ID
  /** Optional theme applied to slides that have no variant for this canvas. */
  themeId?: ID
  color?: string
  /** false = every output of this screen is switched off (Displays > the section toggle). Omitted = on. */
  enabled?: boolean
}

export interface Region {
  id: ID
  name: string
  rect: Rect
}

export type OutputTarget =
  /** A physical display attached to this computer. displayKey is a stable identity (see displays service). */
  | { type: 'display'; displayKey: string }
  /** A floating window (preview / testing / capture by OBS). */
  | { type: 'window' }
  /** An NDI sender on the network. */
  | { type: 'ndi'; name: string }
  /** A network receiver: any browser/TV/Pi that opened the receiver URL. */
  | { type: 'network'; receiverId: string }
  /** A named group of other outputs — everything in the group shows the same thing. */
  | { type: 'group'; outputIds: ID[] }
  /** A Blackmagic DeckLink SDI port. device = "<model> · port <n>" (see @shared/decklink); mode = DeckLink mode id, e.g. "Hp29". */
  | { type: 'decklink'; device: string; mode: string; keying?: 'none' | 'external' | 'internal'; keyLevel?: number }
  /** Remembered but not connected to anything yet ("Placeholder"). */
  | { type: 'placeholder' }

/**
 * An Output routes a canvas (or one region of it) to a destination.
 * Outputs are MACHINE-LOCAL (each computer has its own displays) and are remembered
 * so that plugging the same display back in restores its role automatically.
 * "Duplicate this output to that display" = a second Output with the same source.
 */
export interface Output {
  id: ID
  name: string
  canvasId: ID
  /** Undefined = the whole canvas. */
  regionId?: ID
  target: OutputTarget
  enabled: boolean
  transform?: OutputTransform
  /** Custom placement of the picture inside the destination frame, in destination pixels. Omitted = fit (scale). */
  placement?: Rect
  /** Video delay in frames (DeckLink only for now; other destinations remember it). */
  videoDelay?: number
}

export interface OutputTransform {
  flipH?: boolean
  flipV?: boolean
  rotate?: 0 | 90 | 180 | 270
  /** Corner pin: 4 points (TL, TR, BR, BL) normalized 0..1. */
  cornerPin?: [number, number][]
  /** How the source fits the destination. */
  fit?: 'contain' | 'cover' | 'stretch'
  brightness?: number
  /** Colour adjustments, 1 = unchanged (temperature: -1 cool .. 1 warm, 0 = unchanged). */
  contrast?: number
  saturation?: number
  gamma?: number
  temperature?: number
}

/* ───────────────────────────── Presentations ───────────────────────────── */

export interface Presentation {
  id: ID
  title: string
  kind?: 'song' | 'sermon' | 'announcement' | 'scripture' | 'generic'
  size: Size
  slides: Slide[]
  /** Song sections (Verse 1, Chorus...). Slides not in a group are ungrouped. */
  groups: SlideGroup[]
  arrangements: Arrangement[]
  activeArrangementId?: ID
  /** Run when this presentation starts (its first slide goes live from elsewhere) / ends (something else replaces it, or it is cleared). */
  startActions?: SlideAction[]
  endActions?: SlideAction[]
  themeId?: ID
  /** Default destination for this presentation's slides (a slide's own destination wins). */
  destination?: SlideDestination
  meta: PresentationMeta
  createdAt: string
  updatedAt: string
}

export interface PresentationMeta {
  author?: string
  artist?: string
  copyright?: string
  publisher?: string
  ccliNumber?: string
  ccliLicense?: string
  category?: string
  notes?: string
  /** Where this came from: propresenter7, pco, notion, figma, manual... */
  source?: { type: string; ref?: string; importedAt?: string; [k: string]: unknown }
  [k: string]: unknown
}

export interface SlideGroup {
  id: ID
  name: string
  color?: string
  slideIds: ID[]
}

export interface Arrangement {
  id: ID
  name: string
  groupIds: ID[]
}

export interface Slide {
  id: ID
  label?: string
  notes?: string
  enabled?: boolean
  background?: Fill
  elements: SlideElement[]
  /** Per-canvas overrides, keyed by Canvas.id, in that canvas's pixel space. */
  variants?: Record<ID, SlideVariant>
  /** Things that fire when this slide goes live (media, timers, MIDI, macros...). */
  actions?: SlideAction[]
  /** Things that fire when this slide is left (another slide goes live, or it is cleared). */
  exitActions?: SlideAction[]
  transition?: Transition
  hotKey?: string
  /** Seconds until auto-advance (0/undefined = manual). */
  autoAdvance?: number
  /** Which service this slide is for ('both' / undefined = every service). */
  service?: ServiceTag
  /** Which screens the slide layer goes to. Omitted = the presentation's default, else every audience screen. */
  destination?: SlideDestination
}

/** Slide destination: the screens a slide goes to. Empty / missing = all audience screens (see shared/looks.ts). */
export interface SlideDestination {
  canvasIds: ID[]
}

/**
 * A Look (audience preset): which screens are on and what each shows. Entries a look does not mention
 * fall back to the screen's own settings. Stored in WorkspaceConfig.looks; one is active at a time.
 */
export interface Look {
  id: ID
  name: string
  /** Canvas id → screen on/off. */
  screens?: Record<ID, boolean>
  /** Canvas id → which layers show. */
  layers?: Record<ID, Partial<Record<LayerId, boolean>>>
  /** Canvas id → theme override (null = no theme). */
  themes?: Record<ID, ID | null>
}

export type ServiceTag = '1st' | '2nd' | 'both'
/** The operator's current service: only slides for it are played; 'all' plays everything. */
export type ServiceFilter = 'all' | '1st' | '2nd'

export interface SlideVariant {
  elements: SlideElement[]
  background?: Fill
  /**
   * Multi-screen canvases only: background and video media play inside this region instead of across the
   * whole canvas while this slide is live (e.g. lyrics on the top LED strip, the song's motion loop on the wall).
   */
  mediaRegionId?: ID
}

export type Fill =
  | { type: 'color'; color: string }
  | { type: 'gradient'; angle: number; stops: { color: string; at: number }[] }
  | { type: 'media'; media: MediaRef; fit?: 'contain' | 'cover' | 'stretch' }

export interface Transition {
  type: 'cut' | 'fade' | 'dissolve' | 'slide' | 'push' | 'zoom'
  duration: number
  direction?: 'left' | 'right' | 'up' | 'down'
}

/* ───────────────────────────── Elements ───────────────────────────── */

export interface ElementBase {
  id: ID
  name?: string
  frame: Rect
  rotation?: number
  opacity?: number
  hidden?: boolean
  locked?: boolean
  /** Editor hint: the region this element was placed in (it stays anchored to it). */
  regionId?: ID
  shadow?: Shadow
  stroke?: Stroke
  cornerRadius?: number
  /** Build order: element appears on the Nth "next" press (0/undefined = with the slide). */
  buildIn?: number
  /** Set on decoration (shapes, images, fixed text) that came from a theme template, so re-theming replaces it. */
  fromTheme?: boolean
}

export interface Shadow {
  color: string
  blur: number
  x: number
  y: number
}
export interface Stroke {
  color: string
  width: number
}

export interface TextStyle {
  fontFamily?: string
  fontSize?: number
  fontWeight?: number | string
  italic?: boolean
  underline?: boolean
  color?: string
  letterSpacing?: number
  lineHeight?: number
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize'
  strokeColor?: string
  strokeWidth?: number
  shadow?: Shadow
}

export interface TextRun {
  text: string
  style?: TextStyle
}
export interface Paragraph {
  runs: TextRun[]
  align?: 'left' | 'center' | 'right' | 'justify'
}

export interface TextElement extends ElementBase {
  type: 'text'
  paragraphs: Paragraph[]
  /** Default style for runs that don't override. */
  style: TextStyle
  align?: 'left' | 'center' | 'right' | 'justify'
  verticalAlign?: 'top' | 'middle' | 'bottom'
  fill?: Fill
  padding?: number
  /** Shrink text to fit the frame. */
  autoFit?: boolean
  /** Editor-only hint shown on the canvas while the box is empty. Never rendered in thumbnails / output. */
  placeholder?: string
  /** Semantic role: lets themes, stage displays and integrations find "the lyrics" etc. */
  role?: 'lyrics' | 'title' | 'subtitle' | 'reference' | 'body' | 'caption' | 'translation' | string
  /**
   * Linked/dynamic text. When set, `paragraphs` is a template and tokens like
   * {clock}, {timer:ID}, {song.title}, {next.text}, {message} are replaced live.
   */
  dynamic?: boolean
  /**
   * Per-canvas variants only: a text element with a `role` shows the text of the base design's element
   * with the same role (lyrics are typed once). Set `linked: false` to give this copy its own text.
   */
  linked?: boolean
}

export interface ShapeElement extends ElementBase {
  type: 'shape'
  shape: 'rect' | 'ellipse' | 'line' | 'polygon'
  fill?: Fill
  points?: [number, number][]
}

export interface ImageElement extends ElementBase {
  type: 'image'
  media: MediaRef
  fit?: 'contain' | 'cover' | 'stretch'
}

export interface VideoElement extends ElementBase {
  type: 'video'
  media: MediaRef
  fit?: 'contain' | 'cover' | 'stretch'
  loop?: boolean
  muted?: boolean
  volume?: number
  inPoint?: number
  outPoint?: number
}

/** Live input: camera / capture card / NDI source / web page. */
export interface LiveElement extends ElementBase {
  type: 'live'
  source: { kind: 'camera' | 'ndi' | 'web' | 'screen'; ref: string }
  fit?: 'contain' | 'cover' | 'stretch'
}

export type SlideElement = TextElement | ShapeElement | ImageElement | VideoElement | LiveElement

/* ───────────────────────────── Media ───────────────────────────── */

export interface MediaRef {
  id?: ID
  kind: 'image' | 'video' | 'audio'
  /**
   * `workspace:` paths are relative to the workspace's media folder (portable + synced),
   * `file:` are absolute local paths, `http(s):` are remote.
   */
  src: string
  name?: string
  width?: number
  height?: number
  duration?: number
  /** Generated (no file): `src` is `gen:…` and this says how to draw it live. See shared/ascii.ts. */
  generator?: import('./ascii').GeneratorSpec
}

export interface MediaItem extends MediaRef {
  id: ID
  name: string
  tags?: string[]
  folder?: string
  thumbnail?: string
  /** Playback defaults. */
  loop?: boolean
  behavior?: 'background' | 'foreground'
  fit?: 'contain' | 'cover' | 'stretch'
  addedAt?: string
}

/* ───────────────────────────── Playlists / service plans ───────────────────────────── */

export interface Playlist {
  id: ID
  name: string
  /** e.g. the Sunday date, ISO. */
  date?: string
  items: PlaylistItem[]
  folder?: string
  source?: { type: string; ref?: string; syncedAt?: string; [k: string]: unknown }
  updatedAt: string
}

export type PlaylistItem =
  | { id: ID; type: 'header'; title: string; color?: string; time?: string; length?: number; notes?: string }
  | {
      id: ID
      type: 'presentation'
      presentationId: ID
      title?: string
      arrangementId?: ID
      length?: number
      notes?: string
      /** e.g. who is speaking / leading (from Planning Center). */
      people?: string[]
      /** Service-item cue actions: run when this item starts / ends (in addition to the presentation's own). */
      startActions?: SlideAction[]
      endActions?: SlideAction[]
    }
  | { id: ID; type: 'media'; media: MediaRef; title?: string; length?: number; startActions?: SlideAction[]; endActions?: SlideAction[] }
  | { id: ID; type: 'placeholder'; title: string; hint?: string; length?: number; notes?: string; people?: string[] }

/* ───────────────────────────── Actions ───────────────────────────── */

/**
 * Something that happens when a slide goes live or a macro runs.
 * `type` is namespaced by the feature that handles it (e.g. "media.play",
 * "timer.start", "midi.send", "live.clear", "macro.run"). Handlers are registered
 * in the main process with `actions.register(type, handler)`.
 */
export interface SlideAction {
  id: ID
  type: string
  label?: string
  params?: Record<string, unknown>
  delay?: number
}

/**
 * A named "clear" button: which layers it takes off the screens, plus optional extras (stop timers,
 * show the logo, run any other actions). Stored in the workspace doc `clearGroups`.
 */
export interface ClearGroup {
  id: ID
  name: string
  icon?: string
  color?: string
  /** Layers to clear: 'media' = background + video; 'all' = the built-in Clear all. */
  layers: ('slide' | 'announcement' | 'media' | 'background' | 'video' | 'audio' | 'props' | 'message' | 'mask' | 'all')[]
  /** Stop every timer (true) or just the listed ones (ids). */
  stopTimers?: boolean | ID[]
  /** Leave the logo / black screen up afterwards (omitted = leave them as they are). */
  then?: 'logo' | 'blackout'
  /** Extra actions to run after clearing. */
  actions?: SlideAction[]
  /** Optional hot key (e.g. "F8"). */
  hotKey?: string
}

export interface Macro {
  id: ID
  name: string
  color?: string
  icon?: string
  actions: SlideAction[]
}

/* ───────────────────────────── Live state ───────────────────────────── */

export type LayerId = 'background' | 'video' | 'slide' | 'announcement' | 'props' | 'message' | 'mask'

export const LAYER_ORDER: LayerId[] = ['background', 'video', 'slide', 'announcement', 'props', 'message', 'mask']

export interface LiveSlide {
  presentationId: ID
  presentationTitle?: string
  slideId: ID
  /** Index within the active arrangement's flattened slide list. */
  index: number
  slide: Slide
  size: Size
  /** How many builds have been revealed. */
  build?: number
  next?: { slide: Slide; index: number } | null
  playlistId?: ID
  playlistItemId?: ID
  transition?: Transition
  /** Resolved destination (slide, else presentation default). Omitted = all audience screens. */
  destination?: SlideDestination
}

export interface LiveMedia {
  media: MediaRef
  loop?: boolean
  muted?: boolean
  volume?: number
  playing: boolean
  /** Epoch ms when playback (re)started, and the media time at that moment — lets every output stay in sync. */
  startedAt?: number
  offset?: number
  fit?: 'contain' | 'cover' | 'stretch'
  transition?: Transition
}

export interface LiveMessage {
  id: ID
  text: string
  style?: TextStyle
  position?: 'top' | 'bottom' | 'center' | 'ticker'
}

export interface TimerState {
  id: ID
  name: string
  kind: 'countdown' | 'countdownTo' | 'elapsed'
  /** Seconds for countdown. */
  duration?: number
  /** "HH:MM" wall-clock target for countdownTo. */
  target?: string
  running: boolean
  /** Epoch ms when started; remaining/elapsed is derived so all screens agree. */
  startedAt?: number
  /** Seconds accumulated before the last start (for pause/resume). */
  accumulated?: number
  overrun?: boolean
}

/**
 * The single source of truth for what is on screen. Owned by the main process
 * (`live` service); every output/receiver/stage screen renders from this.
 */
export interface LiveState {
  rev: number
  slide: LiveSlide | null
  announcement: LiveSlide | null
  background: LiveMedia | null
  video: LiveMedia | null
  audio: LiveMedia | null
  props: { id: ID; slide: Slide; size: Size }[]
  messages: LiveMessage[]
  mask: MediaRef | null
  stageMessage: string
  timers: TimerState[]
  /** Layers currently blanked by a "clear". */
  cleared: Partial<Record<LayerId, boolean>>
  /** Whole-output states. */
  blackout: boolean
  logo: boolean
  frozen: boolean
  /** The service item that was started last (a song or a video/picture), so Next knows where to carry on from. */
  serviceItem?: { playlistId: ID; itemId: ID } | null
}

export const emptyLiveState = (): LiveState => ({
  rev: 0,
  slide: null,
  announcement: null,
  background: null,
  video: null,
  audio: null,
  props: [],
  messages: [],
  mask: null,
  stageMessage: '',
  timers: [],
  cleared: {},
  blackout: false,
  logo: false,
  frozen: false
})

/* ───────────────────────────── Themes & stage layouts ───────────────────────────── */

/** A theme is a set of template slides; applying one restyles text by role. */
export interface Theme {
  id: ID
  name: string
  size: Size
  templates: { id: ID; name: string; slide: Slide }[]
}

export interface StageLayout {
  id: ID
  name: string
  size: Size
  /** Uses dynamic text elements with tokens ({current.text}, {next.text}, {clock}, {timer:ID}, {stageMessage}...). */
  slide: Slide
}

/* ───────────────────────────── Workspace ───────────────────────────── */

/** Shared (synced) workspace settings — lives in <workspace>/workspace.json. */
export interface WorkspaceConfig {
  version: 1
  name: string
  canvases: Canvas[]
  defaultSize: Size
  logo?: MediaRef
  copyright?: { ccliLicense?: string; template?: string; show?: boolean }
  /** Theme applied to new presentations (see src/shared/themes.ts). */
  defaultThemeId?: ID
  /** Arrangement a presentation uses by default when it has one with this name (default "Reach"). */
  defaultArrangementName?: string
  /** Group name → colour overrides (merged over the built-in scheme; see shared/group-colors.ts). */
  groupColors?: Record<string, string>
  /** Which service is being run: slides tagged for the other service are dimmed and skipped. */
  serviceFilter?: ServiceFilter
  /** Audience look presets and the active one (see shared/looks.ts). */
  looks?: Look[]
  activeLookId?: ID | null
}

/* ───────────────────────────── Helpers ───────────────────────────── */

export const DEFAULT_SIZE: Size = { width: 1920, height: 1080 }

export function plainText(el: TextElement): string {
  return el.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n')
}

export function slideText(slide: Slide, role?: string): string {
  const texts = slide.elements.filter((e): e is TextElement => e.type === 'text' && !e.dynamic)
  const pick = role ? texts.filter((t) => t.role === role) : texts
  return (pick.length ? pick : texts).map(plainText).join('\n')
}

export function textToParagraphs(text: string): Paragraph[] {
  return text.split('\n').map((line) => ({ runs: [{ text: line }] }))
}

export const DEFAULT_ARRANGEMENT_NAME = 'Reach'
/** Default lyric font size as a fraction of slide height: two ~40-char lines fit the lyric box without wrapping. */
export const DEFAULT_LYRIC_FONT_RATIO = 0.06

/** True if the slide should play in the given service (untagged slides play in every service). Disabled slides never do. */
export function slideInService(slide: Pick<Slide, 'service' | 'enabled'>, filter: ServiceFilter | undefined): boolean {
  if (slide.enabled === false) return false
  if (!filter || filter === 'all') return true
  const t = slide.service
  return !t || t === 'both' || t === filter
}

/**
 * Which arrangement plays: an explicit one (service item) wins, then the one named like the workspace
 * default ("Reach"), then the presentation's own active choice.
 */
export function pickArrangement(p: Pick<Presentation, 'arrangements' | 'activeArrangementId'>, arrangementId?: ID, defaultName?: string): Arrangement | undefined {
  const byId = (id?: ID): Arrangement | undefined => (id ? p.arrangements.find((a) => a.id === id) : undefined)
  const named = defaultName?.trim() ? p.arrangements.find((a) => a.name.trim().toLowerCase() === defaultName.trim().toLowerCase()) : undefined
  return byId(arrangementId) ?? named ?? byId(p.activeArrangementId)
}

/** Slides in playback order for an arrangement (or document order if none). Disabled slides stay in the list (shown dimmed); stepIndex skips them. */
export function orderedSlides(p: Presentation, arrangementId?: ID, defaultName?: string): Slide[] {
  const arr = pickArrangement(p, arrangementId, defaultName)
  const byId = new Map(p.slides.map((s) => [s.id, s]))
  if (!arr) return [...p.slides]
  const out: Slide[] = []
  for (const gid of arr.groupIds) {
    const g = p.groups.find((x) => x.id === gid)
    if (!g) continue
    for (const sid of g.slideIds) {
      const s = byId.get(sid)
      if (s) out.push(s)
    }
  }
  return out
}

/** Next index from `from` in `dir` whose slide plays in the service, or -1 if none. Index space is the full ordered list. */
export function stepIndex(slides: Pick<Slide, 'service' | 'enabled'>[], from: number, dir: 1 | -1, filter: ServiceFilter | undefined): number {
  for (let i = from + dir; i >= 0 && i < slides.length; i += dir) if (slideInService(slides[i], filter)) return i
  return -1
}

export function groupOfSlide(p: Presentation, slideId: ID): SlideGroup | undefined {
  return p.groups.find((g) => g.slideIds.includes(slideId))
}

/** Elements + background to draw for a slide on a given canvas. */
/**
 * Where a slide goes on a multi-screen canvas (e.g. "Front LED": the 1920×320 lyric strip above the 1920×880 wall).
 * - Built for the whole canvas (same shape): spans every screen.
 * - Built exactly for one screen (same pixel size as a region): fills that screen.
 * - Anything else (1920×1080 songs, a 2304×384 banner…): goes on the biggest screen (the main wall), fitted,
 *   like ProPresenter sending a presentation to the main LED wall. Never centred across the seam.
 */
export function regionForSlide(size: Size, canvas: Pick<Canvas, 'width' | 'height' | 'regions'>): Rect | undefined {
  const regions = (canvas.regions ?? []).filter((r) => r.rect.w > 0 && r.rect.h > 0)
  if (!regions.length || !size.width || !size.height) return undefined
  const ar = size.width / size.height
  if (Math.abs(ar - canvas.width / canvas.height) / (canvas.width / canvas.height) < 0.01) return undefined
  return (regions.find((r) => r.rect.w === size.width && r.rect.h === size.height) ?? mainRegion(regions))!.rect
}

/** The biggest screen of a multi-screen canvas (ties → the first). */
export function mainRegion(regions: Region[]): Region | undefined {
  let best: Region | undefined
  for (const r of regions) if (!best || r.rect.w * r.rect.h > best.rect.w * best.rect.h) best = r
  return best
}

export function resolveSlideForCanvas(
  slide: Slide,
  size: Size,
  canvas?: Pick<Canvas, 'id' | 'width' | 'height'>
): { elements: SlideElement[]; background?: Fill; size: Size } {
  const v = canvas && slide.variants?.[canvas.id]
  if (v && canvas) {
    return { elements: linkVariantElements(slide.elements, v.elements), background: v.background ?? slide.background, size: { width: canvas.width, height: canvas.height } }
  }
  return { elements: slide.elements, background: slide.background, size }
}

/**
 * Single-source text for per-canvas variants: every variant text element that has a `role`
 * (and isn't `linked: false` or dynamic) takes its paragraphs from the base design's element with
 * the same role (k-th of a role ↔ k-th of that role, wrapping). Styling stays the variant's own.
 * Returns the same array when nothing changes.
 */
export function linkVariantElements(base: SlideElement[], variant: SlideElement[]): SlideElement[] {
  const byRole = new Map<string, TextElement[]>()
  for (const e of base) {
    if (e.type === 'text' && e.role && !e.dynamic) byRole.set(e.role, [...(byRole.get(e.role) ?? []), e])
  }
  if (!byRole.size) return variant
  const seen = new Map<string, number>()
  let changed = false
  const out = variant.map((e) => {
    if (e.type !== 'text' || !e.role || e.dynamic || e.linked === false) return e
    const src = byRole.get(e.role)
    if (!src) return e
    const k = seen.get(e.role) ?? 0
    seen.set(e.role, k + 1)
    const from = src[k % src.length]
    if (from.paragraphs === e.paragraphs || JSON.stringify(from.paragraphs) === JSON.stringify(e.paragraphs)) return e
    changed = true
    return { ...e, paragraphs: from.paragraphs }
  })
  return changed ? out : variant
}
