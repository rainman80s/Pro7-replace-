import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import type { OutputHealth } from '../src/shared/outputs'
import { screensStatus } from '../src/shared/screens-status'
import { startService } from '../src/shared/start-service'
import { electronMock, tempDir } from './helpers/core'

vi.mock('electron', () => electronMock())
const { workspace } = await import('../src/main/core/workspace')
const { live } = await import('../src/main/core/live')
const { api } = await import('../src/main/core/api')
const timers = (await import('../src/main/services/timers')).default
const audio = (await import('../src/main/services/audio')).default

const tmp = tempDir()
const ended: string[] = []
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  await workspace.open(join(tmp.dir, 'ws'))
  await workspace.writeDoc('timers', { timers: [{ id: 'nine', name: 'Service starts', kind: 'countdownTo', target: '09:00' }] })
  await workspace.writeDoc('audio', { playlists: [{ id: 'walkin', name: 'Walk-in', mode: 'next', fadeIn: 0, fadeOut: 0, tracks: [{ kind: 'audio', src: 'workspace:1.mp3', name: 'One', duration: 100 }, { kind: 'audio', src: 'workspace:2.mp3', name: 'Two' }, { kind: 'audio', src: 'workspace:3.mp3', name: 'Three' }] }] })
  api.on('timers.ended', (e) => { ended.push(e.id) })
  api.setReady()
  // Saturday 3 pm, at rehearsal
  vi.useFakeTimers({ now: new Date(2026, 11, 26, 15, 0, 0) })
  await timers.setup({} as never)
  await audio.setup({} as never)
})
afterAll(() => { timers.dispose?.(); audio.dispose?.(); vi.useRealTimers(); workspace.close(); tmp.remove() })

describe('a countdown to 9:00', () => {
  const t = (): (typeof live.state.timers)[number] => live.state.timers.find((x) => x.id === 'nine')!
  it('does not go off just because the app was opened in the afternoon', () => {
    vi.advanceTimersByTime(1000)
    expect(ended).toEqual([])
  })
  it('counts down on Sunday morning when the Mac was left running since Saturday', () => {
    vi.setSystemTime(new Date(2026, 11, 27, 8, 50, 0))
    vi.advanceTimersByTime(1000)
    expect(t().kind).toBe('countdownTo')
    vi.advanceTimersByTime(10 * 60_000)
    expect(ended).toEqual(['nine'])
  })
})

describe('which service opens', () => {
  const p = (id: string, date?: string, n = 1): { id: string; date?: string; items: never[] } => ({ id, date, items: Array(n).fill({}) as never[] })
  const at = new Date(2026, 11, 13, 9, 0)
  it('is the one for today or coming up, not the furthest in the future', () => {
    expect(startService([p('easter', '2027-03-28'), p('next', '2026-12-20'), p('last', '2026-12-06')], at)).toHaveProperty('id', 'next')
    expect(startService([p('next', '2026-12-20'), p('today', '2026-12-13')], at)).toHaveProperty('id', 'today')
    expect(startService([p('old', '2026-11-01'), p('last', '2026-12-06')], at)).toHaveProperty('id', 'last')
  })
  it('is not an empty service hiding the real one on the same day', () => {
    expect(startService([p('empty', '2026-12-20', 0), p('real', '2026-12-20', 9)], at)).toHaveProperty('id', 'real')
  })
  it('still works on Saturday evening in the US (it is already Sunday in UTC)', () => {
    expect(startService([p('sun', '2026-12-13'), p('sat', '2026-12-12')], new Date(2026, 11, 12, 20, 0))).toHaveProperty('id', 'sat')
  })
})

describe('the status bar', () => {
  const h = (outputId: string, status: OutputHealth['status']): OutputHealth => ({ outputId, name: outputId, status, message: '', ok: status === 'live' })
  it('does not count a dead SDI card, TV or NDI feed as connected', () => {
    expect(screensStatus([h('led', 'live'), h('sdi', 'unavailable')], ['led', 'sdi'])).toMatchObject({ tone: 'danger', label: '1 screen needs attention' })
    expect(screensStatus([h('led', 'live'), h('tv', 'missing')], ['led', 'tv']).label).toBe('1 screen unplugged')
    expect(screensStatus([h('led', 'live'), h('x', 'waiting')], ['led', 'x']).label).toBe('1 of 2 screens connected')
    expect(screensStatus([h('led', 'live'), h('tv', 'off')], ['led'])).toMatchObject({ tone: 'ok', label: '1 screen connected' })
  })
})

describe('a music playlist', () => {
  const song = (): string | undefined => live.state.audio?.media.name
  afterEach(() => void api.invoke('audio.stop', { fade: false }))
  it('goes on to the next song after a pause', async () => {
    await api.invoke('audio.play', { playlistId: 'walkin' })
    vi.advanceTimersByTime(40_000)
    await api.invoke('audio.pause')
    vi.advanceTimersByTime(500_000)
    expect(song()).toBe('One')
    await api.invoke('audio.pause')
    vi.advanceTimersByTime(59_000)
    expect(song()).toBe('One')
    vi.advanceTimersByTime(2_000)
    expect(song()).toBe('Two')
  })
  it('goes on when a song has no known length and the player says it ended', async () => {
    await api.invoke('audio.play', { playlistId: 'walkin', index: 1 })
    await api.invoke('audio.ended', { src: 'workspace:2.mp3' })
    expect(song()).toBe('Three')
  })
})
