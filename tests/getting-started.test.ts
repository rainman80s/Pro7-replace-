import { describe, expect, it } from 'vitest'
import { cameBackNextDay, complete, loadRecord, localDay, nextDay, readyCheck, readyUnlocked, seenOn, stepsMet } from '../src/shared/getting-started'
import { emptyLiveState, type Output, type Playlist } from '../src/shared/model'
import type { PresentationSummary } from '../src/shared/api'
import type { OutputHealth } from '../src/shared/outputs'

const song = (id: string, title: string): PresentationSummary => ({ id, title, slideCount: 2, updatedAt: '' })
const tv = (id: string, enabled = true): Output => ({ id, name: id, canvasId: 'main', target: { type: 'display', displayKey: id }, enabled }) as Output
const live = (presentationId: string) => ({ ...emptyLiveState(), slide: { presentationId } }) as ReturnType<typeof emptyLiveState>

describe('getting started: days', () => {
  it('uses the calendar day where the computer is, late in the evening too', () => {
    expect(localDay(new Date(2026, 11, 27, 23, 59))).toBe('2026-12-27')
    expect(localDay(new Date(2026, 11, 28, 0, 1))).toBe('2026-12-28')
  })
  it('knows tomorrow across months, years and clock changes', () => {
    expect([nextDay('2026-12-31'), nextDay('2028-02-28'), nextDay('2027-03-13'), nextDay('2027-03-14'), nextDay('2027-11-07')]).toEqual(['2027-01-01', '2028-02-29', '2027-03-14', '2027-03-15', '2027-11-08'])
  })
  it('counts coming back the next day, and unlocks the Ready check on any later day', () => {
    let r = seenOn(loadRecord(null, '2026-12-27'), '2026-12-27')
    expect([cameBackNextDay(r), readyUnlocked(r, '2026-12-27')]).toEqual([false, false])
    expect(seenOn(r, '2026-12-27')).toBe(r)
    expect(cameBackNextDay(seenOn(r, '2027-01-03'))).toBe(false)
    expect(readyUnlocked(r, '2027-01-03')).toBe(true)
    r = seenOn(r, '2026-12-28')
    expect(cameBackNextDay(r)).toBe(true)
  })
  it('keeps going with a damaged record', () => {
    expect(loadRecord('nope', '2026-12-27')).toEqual({ firstDay: '2026-12-27', days: [], done: {} })
    expect(loadRecord({ firstDay: 3, days: ['x', '2026-12-26'], done: null }, '2026-12-27')).toEqual({ firstDay: '2026-12-27', days: ['2026-12-26'], done: {} })
  })
})

describe('getting started: steps', () => {
  const samples = [song('a', 'Amazing Grace'), song('d', 'Doxology'), song('w', 'Welcome')]
  it('starts with one step done, and the sample songs do not count as your own', () => {
    expect(stepsMet({ library: samples, outputs: [], live: live('a') })).toEqual(['home'])
    expect(stepsMet({ library: samples, outputs: [tv('t', false)], live: emptyLiveState() })).toEqual(['home'])
  })
  it('needs your own words on a real screen for the main step', () => {
    const library = [...samples, song('m', 'Our Song')]
    expect(stepsMet({ library, outputs: [], live: live('m') })).toEqual(['home', 'song'])
    expect(stepsMet({ library, outputs: [tv('t')], live: live('a') })).toEqual(['home', 'song', 'screen'])
    expect(stepsMet({ library, outputs: [tv('t')], live: { ...live('m'), blackout: true } })).toEqual(['home', 'song', 'screen'])
    expect(stepsMet({ library, outputs: [tv('t')], live: live('m') })).toEqual(['home', 'song', 'screen', 'onscreen'])
  })
  it('keeps the first completion time', () => {
    const a = complete(loadRecord(null, '2026-12-27'), ['home'], new Date('2026-12-27T10:00:00Z'))
    expect(complete(a, ['home'], new Date('2026-12-28T10:00:00Z'))).toBe(a)
    expect(a.done.home).toBe('2026-12-27T10:00:00.000Z')
  })
})

describe('Ready check', () => {
  const plan = (o: Partial<Playlist>): Playlist => ({ id: 'p', name: 'Sunday', items: [], updatedAt: '', ...o })
  const item = (presentationId: string) => ({ id: 'i' + presentationId, type: 'presentation' as const, presentationId })
  const base = { outputs: [tv('Projector'), tv('Lobby')], health: [{ outputId: 'Projector', name: 'Projector', ok: true }, { outputId: 'Lobby', name: 'Lobby', ok: true }] as OutputHealth[], library: [song('m', 'Our Song')], today: '2026-12-28' }
  it('says so when everything is ready', () => {
    expect(readyCheck({ ...base, playlists: [plan({ items: [item('m')] })] })).toEqual([{ ok: true, text: '2 screens are ready.' }, { ok: true, text: '“Sunday”: everything has slides.' }])
  })
  it('names the unplugged screen, and what is empty in the next dated service', () => {
    const health = [base.health[0], { outputId: 'Lobby', name: 'Lobby', ok: false, message: 'Not plugged in.' }] as OutputHealth[]
    const playlists = [plan({ name: 'Old', date: '2026-12-20', items: [item('m')] }), plan({ name: 'Later', date: '2027-01-10' }), plan({ name: 'Next', date: '2027-01-03', items: [item('m'), item('gone'), { id: 'x', type: 'placeholder', title: 'Sermon' }] })]
    const lines = readyCheck({ ...base, health, playlists })
    expect(lines.map((l) => l.text)).toEqual(['Lobby: Not plugged in.', '“Next”: 2 of 3 items still need slides (missing song, Sermon).'])
    expect(lines.every((l) => !l.ok && l.fix)).toBe(true)
  })
  it('does not call old services upcoming', () => {
    expect(readyCheck({ ...base, playlists: [plan({ date: '2026-12-20' })] }).at(-1)).toMatchObject({ ok: false, fix: 'show' })
  })
})
