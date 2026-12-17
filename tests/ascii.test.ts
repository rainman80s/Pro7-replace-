import { describe, expect, it } from 'vitest'
import { ASCII_DEFAULTS, ASCII_PRESETS, asciiGrid, asciiValue, generatedSrc, isGeneratedRef, levelFor, noise3, normalizeAscii } from '../src/shared/ascii'
import { mediaUrl } from '../src/shared/media'
import { mediaRefsOf, buildReachBundle } from '../src/main/services/exporters/formats'
import type { MediaItem } from '../src/shared/model'

describe('ascii generator', () => {
  it('noise is deterministic and in range', () => {
    for (let i = 0; i < 200; i++) {
      const a = noise3(i * 0.37, i * 0.11, i * 0.05)
      expect(a).toBe(noise3(i * 0.37, i * 0.11, i * 0.05))
      expect(a).toBeGreaterThanOrEqual(0)
      expect(a).toBeLessThanOrEqual(1)
    }
  })
  it('field is deterministic for every pattern and varies over time', () => {
    for (const pattern of ['waves', 'rain', 'noise', 'tunnel', 'text'] as const) {
      const p = normalizeAscii({ ...ASCII_DEFAULTS, pattern })
      const sample = (t: number): number[] => Array.from({ length: 60 }, (_, i) => asciiValue(p, i % 12, Math.floor(i / 12), 12, 5, t, i % 3 ? 1 : 0))
      expect(sample(3.2)).toEqual(sample(3.2))
      sample(3.2).forEach((v) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1) })
      if (pattern !== 'text') expect(sample(3.2)).not.toEqual(sample(9.7))
    }
  })
  it('normalizes bad input to safe defaults', () => {
    expect(normalizeAscii(null)).toEqual(ASCII_DEFAULTS)
    const p = normalizeAscii({ pattern: 'evil' as never, charset: 'x', cellSize: 9999, speed: NaN, colors: ['red', '#12345g'] as never, text: '  ', vignette: -4 })
    expect(p.pattern).toBe('waves')
    expect(p.charset).toBe(ASCII_DEFAULTS.charset)
    expect(p.cellSize).toBe(80)
    expect(p.speed).toBe(1)
    expect(p.colors).toEqual(ASCII_DEFAULTS.colors)
    expect(p.text).toBe('REACH')
    expect(p.vignette).toBe(0)
    for (const pr of ASCII_PRESETS) expect(normalizeAscii(pr.params)).toEqual(pr.params)
  })
  it('levels and grid are sane', () => {
    expect(levelFor(0, 10)).toBe(0)
    expect(levelFor(1, 10)).toBe(9)
    const g = asciiGrid(ASCII_DEFAULTS, 1920, 1080)
    const g4 = asciiGrid(ASCII_DEFAULTS, 3840, 2160)
    expect(g4.cols).toBeCloseTo(g.cols, -1) // same picture at 4K
  })
  it('src is stable per look and differs between looks', () => {
    expect(generatedSrc(ASCII_PRESETS[0].params)).toBe(generatedSrc({ ...ASCII_PRESETS[0].params }))
    expect(generatedSrc(ASCII_PRESETS[0].params)).not.toBe(generatedSrc(ASCII_PRESETS[1].params))
  })
  it('generated items round-trip as JSON and are ignored by file code paths', () => {
    const params = ASCII_PRESETS[2].params
    const item: MediaItem = { id: 'g1', kind: 'video', name: 'Gold', src: generatedSrc(params), generator: { type: 'ascii', params }, folder: 'Generated' }
    const back = JSON.parse(JSON.stringify([item])) as MediaItem[]
    expect(back[0]).toEqual(item)
    expect(isGeneratedRef(back[0])).toBe(true)
    expect(mediaUrl(back[0])).toBe('')
    expect(mediaRefsOf({ background: { type: 'media', media: item } })).toEqual([])
    const reads: string[] = []
    const out = buildReachBundle({ presentations: [{ id: 'p', background: { type: 'media', media: item } } as never], playlists: [], readMedia: (s: string) => { reads.push(s); return null } } as never)
    expect(reads).toEqual([])
    expect(JSON.stringify(out).includes('missingMedia')).toBe(true)
  })
})
