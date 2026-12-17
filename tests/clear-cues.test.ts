import { describe, expect, it } from 'vitest'
import { clearGroupActions, defaultClearGroups, findClearGroup, seedClearGroups, seedClearMacro } from '../src/shared/clear-groups'
import { cueSequence } from '../src/shared/cue-actions'
import { formatTimerFixed } from '../src/shared/render/LiveCanvas'
import { runActionList } from '../src/shared/control'
import type { SlideAction } from '../src/shared/model'

const act = (id: string): SlideAction => ({ id, type: 't', params: { id } })
const ids = (l: SlideAction[]): string[] => l.map((a) => a.id)

describe('clear groups', () => {
  it('CLEAR ALL clears every layer in order', () => {
    const g = defaultClearGroups().find((x) => x.name === 'CLEAR ALL')!
    expect(clearGroupActions(g).map((a) => a.params?.layer)).toEqual(['slide', 'media', 'props', 'message', 'announcement', 'audio'])
  })
  it('adds timer stops, logo and extra actions after the layers', () => {
    const l = clearGroupActions({ id: 'x', name: 'X', layers: ['slide'], stopTimers: true, then: 'logo', actions: [act('extra')] }, ['t1', 't2'])
    expect(l.map((a) => a.type)).toEqual(['live.clear', 'timer.stop', 'timer.stop', 'live.flag', 't'])
    expect(l[3].params).toEqual({ flag: 'logo', value: true })
    expect(clearGroupActions({ id: 'y', name: 'Y', layers: ['all', 'slide'] }).length).toBe(1)
  })
  it('seeds defaults once, without touching existing groups', () => {
    const first = seedClearGroups(null)
    expect(first.doc.groups.map((g) => g.id)).toEqual(['clear-all', 'clear-to-logo'])
    const mine = { groups: [{ id: 'm', name: 'clear all', layers: ['slide' as const] }], seeded: [] }
    const s = seedClearGroups(mine)
    expect(s.doc.groups.length).toBe(2) // my "clear all" kept, logo added
    expect(s.doc.groups[0]).toBe(mine.groups[0])
    // deleted default stays deleted
    const again = seedClearGroups({ groups: [], seeded: ['clear-all', 'clear-to-logo'] })
    expect(again.doc.groups).toEqual([])
    expect(again.changed).toBe(false)
  })
  it('seeds the Clear All macro once', () => {
    const a = seedClearMacro([])
    expect(a.macros[0].name).toBe('Clear All')
    expect(seedClearMacro(a.macros, a.seeded).changed).toBe(false)
    const own = [{ id: 'z', name: 'Clear all', actions: [] }]
    expect(seedClearMacro(own).macros).toBe(own)
  })
  it('finds by name or index and runs through the list runner', async () => {
    const list = defaultClearGroups()
    expect(findClearGroup(list, { id: 'clear to LOGO' })?.id).toBe('clear-to-logo')
    expect(findClearGroup(list, { index: 1 })?.id).toBe('clear-all')
    const ran: string[] = []
    await runActionList(clearGroupActions(list[1]), { run: (a) => { ran.push(`${a.type}:${a.params?.layer ?? a.params?.flag}`) }, sleep: async () => {}, macros: () => [] })
    expect(ran).toEqual(['live.clear:slide', 'live.clear:media', 'live.clear:props', 'live.clear:message', 'live.flag:logo'])
  })
})

describe('cue (exit action) sequencing', () => {
  const p1 = { id: 'p1', startActions: [act('p1-start')], endActions: [act('p1-end')] }
  const p2 = { id: 'p2', startActions: [act('p2-start')], endActions: [act('p2-end')] }
  const s = (id: string): { id: string; actions: SlideAction[]; exitActions: SlideAction[] } => ({ id, actions: [act(`${id}-in`)], exitActions: [act(`${id}-out`)] })
  it('first slide: start then enter', () => {
    expect(ids(cueSequence(null, { presentation: p1, slide: s('a') }))).toEqual(['p1-start', 'a-in'])
  })
  it('next slide in the same presentation: leave then enter only', () => {
    expect(ids(cueSequence({ presentation: p1, slide: s('a') }, { presentation: p1, slide: s('b') }))).toEqual(['a-out', 'b-in'])
  })
  it('another presentation: leave, end old, start new, enter', () => {
    expect(ids(cueSequence({ presentation: p1, slide: s('a') }, { presentation: p2, slide: s('c') }))).toEqual(['a-out', 'p1-end', 'p2-start', 'c-in'])
  })
  it('service item cues wrap the presentation cues', () => {
    const prev = { presentation: p1, slide: s('a'), item: { id: 'i1', endActions: [act('i1-end')] } }
    const next = { presentation: p2, slide: s('c'), item: { id: 'i2', startActions: [act('i2-start')] } }
    expect(ids(cueSequence(prev, next))).toEqual(['a-out', 'i1-end', 'p1-end', 'i2-start', 'p2-start', 'c-in'])
  })
  it('clearing runs leave + end, nothing else', () => {
    expect(ids(cueSequence({ presentation: p1, slide: s('a') }, null))).toEqual(['a-out', 'p1-end'])
  })
  it('re-triggering the same slide does not run its exit actions', () => {
    expect(ids(cueSequence({ presentation: p1, slide: s('a') }, { presentation: p1, slide: s('a') }))).toEqual(['a-in'])
  })
})

describe('timer tokens', () => {
  it('formats fixed layouts', () => {
    expect(formatTimerFixed(249, 'mm:ss')).toBe('04:09')
    expect(formatTimerFixed(3725, 'mm:ss')).toBe('62:05')
    expect(formatTimerFixed(249, 'h:mm:ss')).toBe('0:04:09')
    expect(formatTimerFixed(-15, 'mm:ss')).toBe('-00:15')
  })
})
