import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { electronMock, song, tempDir } from './helpers/core'

vi.mock('electron', () => electronMock())
const { workspace } = await import('../src/main/core/workspace')
const { library } = await import('../src/main/core/library')
const { live, registerLiveApi } = await import('../src/main/core/live')
const { local } = await import('../src/main/core/local')
const { api } = await import('../src/main/core/api')

const tmp = tempDir()
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  local.init()
  registerLiveApi()
  await workspace.open(join(tmp.dir, 'ws'))
  await library.init()
  await library.scan()
  // More songs than the library keeps in memory (80), so older ones have to come from disk.
  await library.saveMany([song('a'), song('b'), song('loop', 3, { kind: 'announcement' }), ...Array.from({ length: 100 }, (_, i) => song(`f${i}`, 1))])
})
afterAll(() => { workspace.close(); tmp.remove() })

const go = async (presentationId: string, index = 0, more = {}): Promise<void> => {
  await library.load(presentationId)
  live.goToSlide({ presentationId, index, ...more })
}
const evict = async (): Promise<void> => { for (let i = 0; i < 100; i++) await library.load(`f${i}`) }
beforeEach(() => { live.clear('all'); live.clear('announcement') })

describe('stepping through a live song', () => {
  it('Next still works when the song has dropped out of the memory cache', async () => {
    await go('a')
    await evict()
    live.step(1)
    expect(live.state.slide?.slideId).toBe('a-1')
    await evict()
    live.step(-1)
    expect(live.state.slide?.slideId).toBe('a-0')
  })
  it('Next moves the song, not the announcements that are looping on another layer', async () => {
    await go('a')
    await go('loop')
    live.step(1)
    expect(live.state.slide?.slideId).toBe('a-1')
    expect(live.state.announcement?.slideId).toBe('loop-0')
  })
  it('an announcement loop keeps running while a song is shown', async () => {
    vi.useFakeTimers()
    try {
      const p = (await library.load('loop'))!
      p.slides.forEach((s) => { s.autoAdvance = 5 })
      live.goToSlide({ presentationId: 'loop', index: 0 })
      live.goToSlide({ presentationId: 'a', index: 0 })
      vi.advanceTimersByTime(5100)
      expect(live.state.announcement?.slideId).toBe('loop-1')
      expect(live.state.slide?.slideId).toBe('a-0')
      vi.advanceTimersByTime(10_000)
      expect(live.state.announcement?.slideId).toBe('loop-0')
    } finally { vi.useRealTimers() }
  })
})

describe('Next from a phone, MIDI or OSC at the end of a service item', () => {
  const at = { playlistId: 'svc', playlistItemId: 'i1' }
  beforeAll(() => library.savePlaylist({
    id: 'svc', name: 'Sunday', updatedAt: '', items: [
      { id: 'i1', type: 'presentation', presentationId: 'a' },
      { id: 'h', type: 'header', title: 'Message' },
      { id: 'v', type: 'media', media: { kind: 'video', src: 'workspace:bumper.mp4', name: 'Bumper' } },
      { id: 'i2', type: 'presentation', presentationId: 'b' }
    ]
  }))
  it('carries on through a video item into the next song, and stops at the end', async () => {
    await go('a', 2, at)
    await evict()
    await live.stepAndWait(1)
    expect(live.state.video?.media.name).toBe('Bumper')
    await live.stepAndWait(1) // used to start the same video again, forever
    expect(live.state.slide?.slideId).toBe('b-0')
    await live.stepAndWait(1)
    await live.stepAndWait(1)
    await live.stepAndWait(1)
    expect(live.state.slide?.slideId).toBe('b-2')
  })
  it('respects "Carry on into the next item" being off', async () => {
    local.set('ui.autoContinue', false)
    await go('a', 2, at)
    await live.stepAndWait(1)
    expect(live.state.slide?.slideId).toBe('a-2')
    expect(live.state.video).toBeNull()
    local.set('ui.autoContinue', undefined)
  })
  it('does not skip the rest of a song when a one-off slide (scripture) was shown over it', async () => {
    await go('a', 0, at)
    await api.invoke('live.showSlide', { slide: { id: 'x', elements: [] }, title: 'John 3:16' })
    await live.stepAndWait(1)
    expect(live.state.slide?.slideId).toBe('x')
  })
})

describe('library.duplicate', () => {
  it('works for a song that has not been opened yet', async () => {
    await library.load('b')
    await evict()
    expect((await library.duplicate('b')).title).toBe('Song b copy')
  })
})
