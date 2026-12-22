import { describe, expect, it } from 'vitest'
import { followScreens, moveScreen, normalizeArrangement, placeNewScreen, readingOrder, resizeScreen, restack, reverseStack, snapScreen, stackDirection } from '../src/shared/arrange'
import type { Region } from '../src/shared/model'

const wallTop: Region[] = [
  { id: 'wall', name: 'LED Wall', rect: { x: 0, y: 0, w: 1920, h: 880 } },
  { id: 'lyrics', name: 'LED Lyrics', rect: { x: 0, y: 880, w: 1920, h: 320 } }
]

describe('screen arrangement', () => {
  it('swaps a two-screen stack so the lyric strip is on top', () => {
    const a = reverseStack(wallTop)
    expect(a.width).toBe(1920)
    expect(a.height).toBe(1200)
    expect(a.regions.find((r) => r.id === 'lyrics')!.rect).toEqual({ x: 0, y: 0, w: 1920, h: 320 })
    expect(a.regions.find((r) => r.id === 'wall')!.rect).toEqual({ x: 0, y: 320, w: 1920, h: 880 })
    expect(readingOrder(a.regions).map((r) => r.id)).toEqual(['lyrics', 'wall'])
  })

  it('normalizes so the canvas starts at 0,0 and hugs the screens', () => {
    const a = normalizeArrangement([{ id: 'a', name: 'A', rect: { x: 100, y: -320, w: 1920, h: 320 } }, { id: 'b', name: 'B', rect: { x: 100, y: 0, w: 1920, h: 880 } }])
    expect(a).toMatchObject({ width: 1920, height: 1200 })
    expect(a.regions[0].rect).toEqual({ x: 0, y: 0, w: 1920, h: 320 })
    expect(a.regions[1].rect.y).toBe(320)
  })

  it('snaps a dragged screen edge-to-edge and lines sides up', () => {
    // Dropped a little off under the wall: snaps flush below it, left edges aligned.
    expect(snapScreen({ x: 14, y: 890, w: 1920, h: 320 }, [wallTop[0].rect], 24)).toEqual({ x: 0, y: 880, w: 1920, h: 320 })
    // Above the wall.
    expect(snapScreen({ x: -10, y: -330, w: 1920, h: 320 }, [wallTop[0].rect], 24)).toEqual({ x: 0, y: -320, w: 1920, h: 320 })
    // Alt = free movement.
    expect(snapScreen({ x: 14, y: 890, w: 1920, h: 320 }, [wallTop[0].rect], 0)).toEqual({ x: 14, y: 890, w: 1920, h: 320 })
  })

  it('refuses a move that would cover another screen', () => {
    expect(moveScreen(wallTop, 'lyrics', { x: 0, y: 400 })).toBeNull()
    const a = moveScreen(wallTop, 'lyrics', { x: 0, y: -320 })!
    expect(a.regions.find((r) => r.id === 'lyrics')!.rect.y).toBe(0)
    expect(a.regions.find((r) => r.id === 'wall')!.rect.y).toBe(320)
  })

  it('side-by-side screens', () => {
    const a = moveScreen(wallTop, 'lyrics', { x: 1920, y: 0 })!
    expect(a).toMatchObject({ width: 3840, height: 880 })
    expect(stackDirection(a.regions)).toBe('horizontal')
    expect(stackDirection(wallTop)).toBe('vertical')
    const r = restack(a.regions, ['lyrics', 'wall'], 'horizontal')
    expect(r.regions.find((x) => x.id === 'lyrics')!.rect).toEqual({ x: 0, y: 280, w: 1920, h: 320 })
  })

  it('resizing a screen pushes the ones below it down', () => {
    const top = reverseStack(wallTop).regions
    const a = resizeScreen(top, 'lyrics', { width: 1920, height: 380 })
    expect(a.height).toBe(1260)
    expect(a.regions.find((r) => r.id === 'wall')!.rect.y).toBe(380)
  })

  it('puts a new screen under the others', () => {
    expect(placeNewScreen(wallTop, { width: 1920, height: 1080 })).toEqual({ x: 0, y: 1200, w: 1920, h: 1080 })
    expect(placeNewScreen([], { width: 1920, height: 1080 })).toEqual({ x: 0, y: 0, w: 1920, h: 1080 })
  })

  it('anchored elements follow their screen', () => {
    const after = reverseStack(wallTop).regions
    const els = [{ id: 'l', frame: { x: 77, y: 905, w: 1766, h: 270 }, regionId: 'lyrics' }, { id: 'free', frame: { x: 5, y: 5, w: 10, h: 10 } }]
    const out = followScreens(els, wallTop, after)
    expect(out[0].frame).toEqual({ x: 77, y: 25, w: 1766, h: 270 })
    expect(out[1]).toBe(els[1])
  })
})
