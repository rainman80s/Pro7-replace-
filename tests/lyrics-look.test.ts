import { describe, expect, it } from 'vitest'
import type { Canvas, Slide, TextElement } from '../src/shared/model'
import { applyLook } from '../src/shared/looks'
import { applyTheme, lyricsThemeForCanvas, mediaRegionFor, resolveSlideWithCanvasTheme } from '../src/shared/themes'

const front: Canvas = { id: 'front', name: 'Front LED', kind: 'audience', width: 1920, height: 1200, regions: [
  { id: 'lyrics', name: 'LED Lyrics', rect: { x: 0, y: 0, w: 1920, h: 320 } },
  { id: 'wall', name: 'LED Wall', rect: { x: 0, y: 320, w: 1920, h: 880 } }
] }
const song: Slide = { id: 's1', background: { type: 'color', color: '#000' }, elements: [
  { id: 't', type: 'text', role: 'lyrics', frame: { x: 100, y: 100, w: 1720, h: 880 }, paragraphs: [{ runs: [{ text: 'How great is our God' }] }], style: { fontSize: 90, color: '#fff' } } as TextElement
] }

describe('lyrics look for a multi-screen LED', () => {
  const theme = lyricsThemeForCanvas(front, { id: 'lyr' })
  const v = theme.templates[0].slide.variants!.front

  it('puts the words in the lyric strip and the media on the wall by default', () => {
    expect(v.mediaRegionId).toBe('wall')
    const box = v.elements[0]
    expect(box.frame.y).toBeGreaterThanOrEqual(0)
    expect(box.frame.y + box.frame.h).toBeLessThanOrEqual(320)
    expect(box.regionId).toBe('lyrics')
  })

  it('restyles a 1080 song live on that screen, keeping its words, with no background over the media', () => {
    const canvas = applyLook(front, { id: 'L', name: 'Lyrics', themes: { front: 'lyr' } })
    const r = resolveSlideWithCanvasTheme(song, { width: 1920, height: 1080 }, canvas, [theme])!
    expect(r.size).toEqual({ width: 1920, height: 1200 })
    expect(r.background).toBeUndefined()
    const t = r.elements.find((e) => e.type === 'text') as TextElement
    expect(t.paragraphs[0].runs[0].text).toBe('How great is our God')
    expect(t.frame.y + t.frame.h).toBeLessThanOrEqual(320)
    expect(mediaRegionFor(song, canvas, [theme])?.id).toBe('wall')
  })

  it('media goes everywhere without the look, or when the slide has its own layout without a media screen', () => {
    expect(mediaRegionFor(song, front, [theme])).toBeUndefined()
    const own: Slide = { ...song, variants: { front: { elements: [] } } }
    expect(mediaRegionFor(own, applyLook(front, { id: 'L', name: 'Lyrics', themes: { front: 'lyr' } }), [theme])).toBeUndefined()
    expect(mediaRegionFor({ ...song, variants: { front: { elements: [], mediaRegionId: 'lyrics' } } }, front, [])?.id).toBe('lyrics')
  })

  it('lets you choose the screens, and applying the theme to a song copies the media choice', () => {
    const t2 = lyricsThemeForCanvas(front, { id: 'x', lyricsRegionId: 'wall', mediaRegionId: null })
    expect(t2.templates[0].slide.variants!.front.mediaRegionId).toBeUndefined()
    expect(t2.templates[0].slide.variants!.front.elements[0].frame.y).toBeGreaterThanOrEqual(320)
    const p = applyTheme({ id: 'p', title: 'Song', slides: [song], groups: [], arrangements: [], size: { width: 1920, height: 1080 }, meta: {} } as never, theme)
    expect(p.slides[0].variants!.front.mediaRegionId).toBe('wall')
  })
})
