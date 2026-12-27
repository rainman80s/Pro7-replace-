import { describe, expect, it } from 'vitest'
import { stillKind } from '@shared/render/still'

describe('slide thumbnails never decode the real file when a small picture exists', () => {
  it('uses the media bin picture for backgrounds, video or image', () => {
    expect(stillKind({ kind: 'video', src: 'workspace:loop.mp4' }, true, true)).toBe('bin')
    expect(stillKind({ kind: 'image', src: 'workspace:photo.png' }, true, true)).toBe('bin')
  })
  it('grabs one shared frame for a video that has no picture yet', () => {
    expect(stillKind({ kind: 'video', src: 'workspace:loop.mp4' }, true, false)).toBe('poster')
  })
  it('shrinks a photo background once when the media bin has no picture of it', () => {
    expect(stillKind({ kind: 'image', src: 'workspace:photo.jpg' }, true, false)).toBe('poster')
    expect(stillKind({ kind: 'image', src: 'workspace:anim.gif' }, true, false)).toBe('original')
    expect(stillKind({ kind: 'image', src: 'workspace:logo.png' }, false, false)).toBe('original')
  })
  it('keeps transparency: logos and see-through videos placed on a slide never use the JPEG', () => {
    expect(stillKind({ kind: 'image', src: 'workspace:logo.png' }, false, true)).toBe('original')
    expect(stillKind({ kind: 'video', src: 'workspace:lower-third.webm' }, false, true)).toBe('poster')
    expect(stillKind({ kind: 'image', src: 'workspace:photo.JPG' }, false, true)).toBe('bin')
  })
})
