import { describe, expect, it } from 'vitest'
import { insertBlankBetweenSections, duplicateArrangement } from './arrangements'
import { applyGroupColors, matchGroupColor } from './group-colors'
import { orderedSlides, pickArrangement, slideInService, stepIndex, type Presentation } from './model'
import { serviceTagFromName } from './service'

const mk = (): Presentation => ({
  id: 'p', title: 'T', size: { width: 1920, height: 1080 }, meta: {}, createdAt: '', updatedAt: '',
  slides: ['a', 'b', 'c'].map((id) => ({ id, elements: [] })),
  groups: [{ id: 'g1', name: 'Verse 1', slideIds: ['a'] }, { id: 'g2', name: 'Chorus', slideIds: ['b'] }, { id: 'g3', name: 'Bridge', slideIds: ['c'] }],
  arrangements: [{ id: 'r1', name: 'Default', groupIds: ['g1', 'g2', 'g3'] }, { id: 'r2', name: 'Reach', groupIds: ['g3'] }],
  activeArrangementId: 'r1'
})
const counter = (): (() => string) => { let n = 0; return () => `n${++n}` }

describe('insertBlankBetweenSections', () => {
  it('puts a Blank before every section and is idempotent', () => {
    const once = insertBlankBetweenSections(mk(), 'r1', counter())
    const names = once.arrangements[0].groupIds.map((id) => once.groups.find((g) => g.id === id)!.name)
    expect(names).toEqual(['Blank', 'Verse 1', 'Blank', 'Chorus', 'Blank', 'Bridge'])
    expect(once.groups.filter((g) => g.name === 'Blank')).toHaveLength(1)
    expect(once.slides).toHaveLength(4)
    expect(insertBlankBetweenSections(once, 'r1', counter())).toBe(once)
  })
  it('reuses an existing Blank group', () => {
    const p = mk()
    p.slides.push({ id: 'z', elements: [] }); p.groups.push({ id: 'gb', name: 'blank', slideIds: ['z'] })
    const out = insertBlankBetweenSections(p, 'r1', counter())
    expect(out.groups).toHaveLength(4)
    expect(out.slides).toHaveLength(4)
  })
  it('duplicates an arrangement', () => {
    const r = duplicateArrangement(mk(), 'r1', 'Copy', counter())!
    expect(r.doc.arrangements).toHaveLength(3)
    expect(r.arrangement.groupIds).toEqual(['g1', 'g2', 'g3'])
  })
})

describe('group colours', () => {
  it('matches by prefix, ignoring case and numbers', () => {
    expect(matchGroupColor('Verse 2')).toBe('#2F7FD6')
    expect(matchGroupColor('CHORUS')).toBe('#D6453A')
    expect(matchGroupColor('Pre-Chorus 1')).toBe('#E07B2F')
    expect(matchGroupColor('Prechorus')).toBe('#E07B2F')
    expect(matchGroupColor('Bridge 2')).toBe('#8E5BD6')
    expect(matchGroupColor('Blank')).toBe('#111111')
    expect(matchGroupColor('Outro')).toBe('#6B7280')
    expect(matchGroupColor('Mystery')).toBeUndefined()
    expect(matchGroupColor('Verse 1', { verse: '#123456' })).toBe('#123456')
  })
  it('fills missing colours only unless overwriting', () => {
    const p = mk(); p.groups[0].color = '#0000FF'
    const filled = applyGroupColors(p)
    expect(filled.groups[0].color).toBe('#0000FF')
    expect(filled.groups[1].color).toBe('#D6453A')
    expect(applyGroupColors(p, undefined, true).groups[0].color).toBe('#2F7FD6')
    expect(applyGroupColors(filled)).toBe(filled)
  })
})

describe('arrangement default + service skipping', () => {
  it('prefers explicit, then the default name, then the active one', () => {
    const p = mk()
    expect(pickArrangement(p, 'r1', 'Reach')!.id).toBe('r1')
    expect(pickArrangement(p, undefined, 'reach')!.id).toBe('r2')
    expect(pickArrangement(p, undefined, 'Nope')!.id).toBe('r1')
    expect(orderedSlides(p, undefined, 'Reach').map((s) => s.id)).toEqual(['c'])
    expect(orderedSlides(p).map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })
  it('skips slides for the other service when stepping', () => {
    const s = [{}, { service: '1st' as const }, { service: '2nd' as const }, { service: 'both' as const }, {}]
    expect(slideInService(s[1], '2nd')).toBe(false)
    expect(slideInService(s[1], 'all')).toBe(true)
    expect(stepIndex(s, 0, 1, '2nd')).toBe(2)
    expect(stepIndex(s, 0, 1, '1st')).toBe(1)
    expect(stepIndex(s, 2, 1, '1st')).toBe(3)
    expect(stepIndex(s, 3, -1, '1st')).toBe(1)
    expect(stepIndex(s, 3, -1, '2nd')).toBe(2)
    expect(stepIndex(s, 4, 1, '2nd')).toBe(-1)
    expect(stepIndex(s, 0, 1, 'all')).toBe(1)
  })
  it('tags service from slide names', () => {
    expect(serviceTagFromName('(1st Service) CLICK AT - 15sec')).toBe('1st')
    expect(serviceTagFromName('2ND SERVICE ONLY')).toBe('2nd')
    expect(serviceTagFromName('CLEAR ALL')).toBeUndefined()
  })
})
