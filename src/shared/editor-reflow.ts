/**
 * "Text view" of a presentation: the whole thing as a plain document.
 *
 *   Verse 1                    ← a section name on its own line starts a group ([Any Name] also works)
 *   Amazing grace how sweet    ← lines = the slide's text
 *   That saved a wretch
 *                              ← blank line = next slide
 *   I once was lost
 *
 * `applyReflow` maps edited text back onto the existing slides so styling, per-canvas
 * variants, notes and ids survive wherever the words still line up.
 */
import type { Presentation, Slide, SlideGroup, TextElement } from './model'
import { DEFAULT_ARRANGEMENT_NAME, DEFAULT_LYRIC_FONT_RATIO, groupOfSlide } from './model'
import { cloneSlide, paragraphsText, primaryText, setParagraphsText, uid } from './editor-util'
import { normalizeSlide } from './editor-variants'
import { directionText, isDirectionLabel, isDirectionLine, slideLineCounts } from './lyric-lines'

const SECTION_RE = /^((verse|chorus|bridge|pre-?chorus|intro|outro|tag|ending|interlude|refrain|vamp|turnaround|instrumental|hook|coda)\s*\d*[a-z]?)\s*:?$/i
const BRACKET_RE = /^\[\s*(.+?)\s*\]:?$/
export const BLANK = '(blank)'
const UNGROUPED = '-'

const GROUP_COLORS: Record<string, string> = {
  verse: '#3886CE', chorus: '#E6A20F', bridge: '#9B6BD3', 'pre-chorus': '#4FA88B', prechorus: '#4FA88B',
  intro: '#7A7A7A', outro: '#7A7A7A', tag: '#D8674F', ending: '#7A7A7A', interlude: '#7A7A7A',
  refrain: '#E6A20F', vamp: '#D8674F', turnaround: '#7A7A7A', instrumental: '#7A7A7A', hook: '#D8674F', coda: '#7A7A7A'
}
export const GROUP_PALETTE = ['#3886CE', '#E6A20F', '#9B6BD3', '#4FA88B', '#D8674F', '#7A7A7A', '#C95B8E', '#5BA7C9']
export function groupColor(name: string): string {
  return GROUP_COLORS[name.toLowerCase().replace(/\s*\d+[a-z]?$/, '').trim()] ?? '#7A7A7A'
}
const titleCase = (s: string): string => s.toLowerCase().replace(/(^|\s|-)\w/g, (c) => c.toUpperCase())

/** If the line is a section heading, return the group name. */
export function headingName(line: string): string | null {
  const t = line.trim()
  const b = BRACKET_RE.exec(t)
  if (b) return isDirectionLabel(b[1]) && !SECTION_RE.test(b[1]) ? null : b[1]
  const m = SECTION_RE.exec(t)
  return m ? titleCase(m[1]) : null
}
const headingLine = (name: string): string => (SECTION_RE.test(name) && titleCase(name) === name ? name : `[${name}]`)

export function slideReflowText(slide: Slide): string {
  const t = primaryText(slide.elements)
  const text = t ? paragraphsText(t.paragraphs).replace(/\n\s*\n/g, '\n').trim() : ''
  // A direction kept as the slide label ("Repeat Chorus x2") round-trips through Text mode as a "(…)" line.
  const dir = isDirectionLabel(slide.label) ? `\n(${slide.label!.trim()})` : ''
  return (text || BLANK) + dir
}

/** Split a Text-mode slide block into the words that go on screen and the directions ("(Repeat x2)") that don't. */
export function splitDirections(text: string): { lyrics: string; dirs: string[] } {
  const lyrics: string[] = []
  const dirs: string[] = []
  for (const l of text.split('\n')) (isDirectionLine(l) ? dirs : lyrics).push(l)
  const out = lyrics.join('\n').trim()
  return { lyrics: out === BLANK ? '' : out, dirs: dirs.map(directionText) }
}

/** The arrangement whose repeats Text mode shows as extra heading lines (only when it lists the groups in slide order). */
function repeatOrder(p: Presentation): string[] | null {
  const ids = new Set(p.groups.map((g) => g.id))
  for (const a of [p.arrangements.find((x) => x.id === p.activeArrangementId), ...p.arrangements]) {
    if (!a || new Set(a.groupIds).size === a.groupIds.length || a.groupIds.some((id) => !ids.has(id))) continue
    const firsts = [...new Set(a.groupIds)]
    if (firsts.length !== p.groups.length || firsts.some((id, i) => id !== p.groups[i].id)) continue
    // groups must also be contiguous and in slide order, otherwise the heading lines could not be rebuilt
    const flat = p.groups.flatMap((g) => g.slideIds)
    if (p.slides.length !== flat.length || p.slides.some((s, i) => s.id !== flat[i])) continue
    return a.groupIds
  }
  return null
}

export function presentationToText(p: Presentation): string {
  const out: string[] = []
  const order = repeatOrder(p)
  if (order) {
    const done = new Set<string>()
    for (const id of order) {
      const g = p.groups.find((x) => x.id === id)!
      if (done.has(id)) { out.push(headingLine(g.name)); continue }
      done.add(id)
      const body = g.slideIds.map((sid) => slideReflowText(p.slides.find((s) => s.id === sid)!))
      out.push(headingLine(g.name) + '\n' + body.join('\n\n'))
    }
    return out.join('\n\n')
  }
  let prev: SlideGroup | undefined | null = null
  for (const s of p.slides) {
    const g = groupOfSlide(p, s.id)
    let head = ''
    if (g !== prev && (g || prev)) head = (g ? headingLine(g.name) : `[${UNGROUPED}]`) + '\n'
    prev = g
    out.push(head + slideReflowText(s))
  }
  return out.join('\n\n')
}

export type ReflowItem = { type: 'group'; name: string } | { type: 'slide'; text: string }

export function parseReflow(text: string): ReflowItem[] {
  const items: ReflowItem[] = []
  const blocks = text.replace(/\r/g, '').split(/\n[ \t]*(?:\n[ \t]*)+/)
  for (const raw of blocks) {
    const lines = raw.split('\n').map((l) => l.replace(/\s+$/, ''))
    while (lines.length && !lines[0].trim()) lines.shift()
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
    if (!lines.length) continue
    // Headings can appear at the top of a block; several in a row make empty groups.
    while (lines.length) {
      const h = headingName(lines[0])
      if (h === null) break
      items.push({ type: 'group', name: h })
      lines.shift()
    }
    if (!lines.length) continue
    // A block that is only directions belongs to the slide before it; it never becomes a slide of its own.
    if (lines.every(isDirectionLine)) {
      for (let k = items.length - 1; k >= 0; k--) {
        const it = items[k]
        if (it.type === 'slide') { it.text += '\n' + lines.join('\n'); break }
      }
      continue
    }
    items.push({ type: 'slide', text: lines.join('\n') })
  }
  return items
}

/** Split slides longer than `maxLines` into balanced slides (no 1-line leftover); directions stay with the last one. */
export function splitLongBlocks(text: string, maxLines: number): string {
  if (!maxLines || maxLines < 1) return text
  const out: string[] = []
  let pendingHead: string[] = []
  for (const it of parseReflow(text)) {
    if (it.type === 'group') { pendingHead.push(headingLine(it.name)); continue }
    const all = it.text.split('\n')
    const lines = all.filter((l) => !isDirectionLine(l))
    const dirs = all.filter(isDirectionLine)
    const counts = slideLineCounts(lines.length, maxLines)
    if (counts.length <= 1) { out.push([...pendingHead, it.text].join('\n')); pendingHead = []; continue }
    let at = 0
    counts.forEach((c, i) => {
      const chunk = [...lines.slice(at, at + c), ...(i === counts.length - 1 ? dirs : [])].join('\n')
      at += c
      out.push([...pendingHead, chunk].join('\n'))
      pendingHead = []
    })
  }
  if (pendingHead.length) out.push(pendingHead.join('\n'))
  return out.join('\n\n')
}

function defaultTextElement(p: Presentation, text: string): TextElement {
  const { width, height } = p.size
  return {
    id: uid(), type: 'text', role: 'lyrics', name: 'Lyrics',
    frame: { x: width * 0.08, y: height * 0.1, w: width * 0.84, h: height * 0.8 },
    paragraphs: text.split('\n').map((l) => ({ runs: [{ text: l }] })), align: 'center', verticalAlign: 'middle', autoFit: true,
    style: { fontFamily: 'Reach Sans', fontSize: Math.round(height * DEFAULT_LYRIC_FONT_RATIO), fontWeight: 600, color: '#FFFFFF', lineHeight: 1.2 }
  }
}

/** Set the main text of a slide (keeping everything else). "(Direction)" lines go to the slide label, not the screen. */
export function withSlideText(p: Presentation, slide: Slide, text: string): Slide {
  const { lyrics: value, dirs } = splitDirections(text)
  let base = slide
  if (dirs.length) { const label = dirs.join(' · '); if (slide.label !== label) base = { ...slide, label } }
  else if (isDirectionLabel(slide.label)) { base = { ...slide }; delete base.label }
  const t = primaryText(base.elements)
  if (!t) return value ? { ...base, elements: [...base.elements, defaultTextElement(p, value)] } : base
  if (paragraphsText(t.paragraphs) === value) return base
  const next: TextElement = { ...t, paragraphs: setParagraphsText(t.paragraphs, value) }
  return normalizeSlide({ ...base, elements: base.elements.map((e) => (e.id === t.id ? next : e)) })
}

/** Longest common subsequence of equal strings → index pairs. */
function lcs(a: string[], b: string[]): [number, number][] {
  const n = a.length
  const m = b.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { pairs.push([i, j]); i++; j++ } else if (dp[i + 1][j] >= dp[i][j + 1]) i++
    else j++
  }
  return pairs
}

function freshSlide(p: Presentation, template: Slide | undefined, text: string): Slide {
  if (!template) {
    const { lyrics, dirs } = splitDirections(text)
    return { id: uid(), ...(dirs.length ? { label: dirs.join(' · ') } : {}), elements: [defaultTextElement(p, lyrics)] }
  }
  const s = cloneSlide(template)
  delete s.label
  delete s.notes
  delete s.actions
  delete s.autoAdvance
  return withSlideText(p, s, text)
}

export interface ReflowOptions {
  /** Auto-split slides longer than this many lines. */
  maxLines?: number
  /** Name of the arrangement built / kept in sync when sections repeat (workspace `defaultArrangementName`). */
  arrangementName?: string
}

/**
 * A section that comes back with exactly the lyrics of an earlier section of the same name (a second "Chorus" with
 * identical words) is a repeat: keep its heading, drop the duplicate slides.
 */
function collapseRepeats(items: ReflowItem[]): ReflowItem[] {
  const first = new Map<string, string[]>()
  const out: ReflowItem[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    out.push(it)
    if (it.type !== 'group' || it.name === UNGROUPED) continue
    const body: string[] = []
    let j = i + 1
    while (j < items.length && items[j].type === 'slide') { body.push((items[j] as { text: string }).text); j++ }
    const key = it.name.toLowerCase()
    const seen = first.get(key)
    if (!seen) { if (body.length) first.set(key, body); continue }
    if (body.length && body.length === seen.length && body.every((t, k) => t === seen[k])) i = j - 1
  }
  return out
}

const sameIds = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/** Apply edited text to a presentation. Returns the same object if nothing changed. */
export function applyReflow(p: Presentation, text: string, opts: ReflowOptions = {}): Presentation {
  const items = collapseRepeats(parseReflow(opts.maxLines ? splitLongBlocks(text, opts.maxLines) : text))
  const blocks = items.filter((i): i is Extract<ReflowItem, { type: 'slide' }> => i.type === 'slide').map((i) => i.text)
  const oldTexts = p.slides.map(slideReflowText)

  // 1. Align new blocks with old slides: unchanged text anchors, the gaps pair up in order.
  const result: Slide[] = new Array<Slide>(blocks.length)
  const anchors = [...lcs(oldTexts, blocks), [p.slides.length, blocks.length] as [number, number]]
  let oi = 0
  let ni = 0
  for (const [ao, an] of anchors) {
    const oldGap = ao - oi
    const newGap = an - ni
    for (let k = 0; k < newGap; k++) {
      if (k < oldGap) result[ni + k] = withSlideText(p, p.slides[oi + k], blocks[ni + k])
      else result[ni + k] = freshSlide(p, result[ni + k - 1] ?? p.slides[Math.min(oi, p.slides.length - 1)], blocks[ni + k])
    }
    if (ao < p.slides.length) result[an] = p.slides[ao]
    oi = ao + 1
    ni = an + 1
  }

  // 2. Groups from headings, reusing existing groups (k-th "Chorus" heading ↔ k-th group named Chorus).
  //    A repeated heading continues the earlier group of that name; one with no lyrics of its own is a repeat.
  const used = new Set<string>()
  const groups: SlideGroup[] = []
  const occurrences: { group: SlideGroup; fresh: boolean; added: number }[] = []
  let current: SlideGroup | null = null
  let occ: (typeof occurrences)[number] | null = null
  let si = 0
  for (const it of items) {
    if (it.type === 'group') {
      if (it.name === UNGROUPED) { current = null; occ = null; continue }
      const lower = it.name.toLowerCase()
      const earlier = groups.find((g) => g.name.toLowerCase() === lower)
      const existing = earlier ? undefined : p.groups.find((g) => !used.has(g.id) && g.name.toLowerCase() === lower)
      if (earlier) current = earlier
      else {
        current = existing ? { ...existing, slideIds: [] } : { id: uid(), name: it.name, color: groupColor(it.name), slideIds: [] }
        used.add(current.id)
        groups.push(current)
      }
      occ = { group: current, fresh: !earlier, added: 0 }
      occurrences.push(occ)
    } else {
      if (current) { current.slideIds.push(result[si].id); occ!.added++ }
      si++
    }
  }
  // Prune groups that ended up with no slides.
  const live = groups.filter((g) => g.slideIds.length)
  const introduced = new Set<string>()
  const order: string[] = []
  for (const o of occurrences) {
    if (!o.group.slideIds.length) continue
    if (!introduced.has(o.group.id)) { if (o.added) { introduced.add(o.group.id); order.push(o.group.id) } } else if (!o.added) order.push(o.group.id)
  }
  groups.length = 0
  groups.push(...live)
  for (const g of p.groups) if (!live.some((x) => x.id === g.id)) used.delete(g.id)
  const repeats = order.length > groups.length

  // 3. Arrangements: drop removed groups, slot new ones after the group that precedes them in the text.
  const oldIds = new Set(p.groups.map((g) => g.id))
  let arrangements = p.arrangements.map((a) => {
    let ids = a.groupIds.filter((id) => used.has(id))
    groups.forEach((g, gi) => {
      if (oldIds.has(g.id)) return
      const before = groups[gi - 1]
      const at = before ? ids.indexOf(before.id) : -1
      ids = before && at >= 0 ? [...ids.slice(0, at + 1), g.id, ...ids.slice(at + 1)] : gi === 0 ? [g.id, ...ids] : [...ids, g.id]
    })
    return ids.length === a.groupIds.length && ids.every((id, i) => id === a.groupIds[i]) ? a : { ...a, groupIds: ids }
  })
  // Repeats ("Chorus" again, with no lyrics or identical lyrics) → the default arrangement follows the label order.
  const arrName = opts.arrangementName?.trim() || DEFAULT_ARRANGEMENT_NAME
  const target = arrangements.find((a) => a.name.toLowerCase() === arrName.toLowerCase()) ?? arrangements.find((a) => new Set(a.groupIds).size !== a.groupIds.length)
  if (repeats) {
    if (target) arrangements = arrangements.map((a) => (a === target && !sameIds(a.groupIds, order) ? { ...a, groupIds: order } : a))
    else arrangements = [...arrangements, { id: uid(), name: arrName, groupIds: order }]
  } else if (target && new Set(target.groupIds).size !== target.groupIds.length && repeatOrder(p)) {
    arrangements = arrangements.map((a) => (a === target && !sameIds(a.groupIds, order) ? { ...a, groupIds: order } : a))
  }

  const sameSlides = result.length === p.slides.length && result.every((s, i) => s === p.slides[i])
  const sameGroups = groups.length === p.groups.length && groups.every((g, i) => g.id === p.groups[i].id && g.slideIds.join() === p.groups[i].slideIds.join())
  const sameArr = arrangements.length === p.arrangements.length && arrangements.every((a, i) => a === p.arrangements[i])
  if (sameSlides && sameGroups && sameArr) return p
  return { ...p, slides: sameSlides ? p.slides : result, groups: sameGroups ? p.groups : groups, arrangements }
}
