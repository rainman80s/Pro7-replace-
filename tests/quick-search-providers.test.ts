import { afterEach, describe, expect, it, vi } from 'vitest'
import { displayUrl, looksLikeUrl, normalizeUrl, snippet } from '@shared/links'
import { mapVideos, nameFromPageUrl, pickFile, PexelsClient } from '@main/services/pexels/client'
import { matchMedia } from '../src/renderer/src/features/media/search'
import { qrSlide } from '../src/renderer/src/features/qr/slide'
import type { MediaItem } from '@shared/model'

describe('URL detection', () => {
  it('recognises addresses', () => {
    for (const s of ['reach.church/give', 'https://reach.church/give?x=1', 'www.reach.church', 'http://localhost:4780/remote', 'planningcenter.com']) expect(looksLikeUrl(s), s).toBe(true)
  })
  it('rejects ordinary search text', () => {
    for (const s of ['john 3:16', 'amazing grace', 'how great.', 'v1.2', 'ocean', '', 'a.b', 'Is this a url.com maybe']) expect(looksLikeUrl(s), s).toBe(false)
  })
  it('normalises and displays', () => {
    expect(normalizeUrl('reach.church/give')).toBe('https://reach.church/give')
    expect(normalizeUrl('http://x.org')).toBe('http://x.org')
    expect(displayUrl('https://reach.church/give/')).toBe('reach.church/give')
  })
})

describe('QR slide', () => {
  it('has a big square image and the address underneath', () => {
    const s = qrSlide('https://reach.church/give', 'data:image/svg+xml;base64,AAA', { width: 1920, height: 1080 })
    const [img, txt] = s.elements
    expect(img).toMatchObject({ type: 'image', media: { kind: 'image' } })
    expect(img.frame.w).toBe(img.frame.h)
    expect(txt.frame.y).toBeGreaterThanOrEqual(img.frame.y + img.frame.h)
    expect(txt).toMatchObject({ type: 'text', paragraphs: [{ runs: [{ text: 'reach.church/give' }] }] })
  })
})

describe('media + bible helpers', () => {
  const m = (name: string, extra: Partial<MediaItem> = {}): MediaItem => ({ id: name, kind: 'video', src: `workspace:${name}.mp4`, name, ...extra })
  it('matches by name then tag, ignores short queries', () => {
    const bin = [m('Ocean waves'), m('Blue loop', { tags: ['ocean'] }), m('Fire')]
    expect(matchMedia(bin, 'ocean').map((x) => x.name)).toEqual(['Ocean waves', 'Blue loop'])
    expect(matchMedia(bin, 'o')).toEqual([])
  })
  it('snippets long verses', () => {
    expect(snippet('For God so loved the world that he gave his only Son', 5)).toBe('For God so loved the…')
  })
})

describe('Pexels', () => {
  const raw = {
    page: 1, videos: [{
      id: 1093662, width: 3840, height: 2160, duration: 18, url: 'https://www.pexels.com/video/waves-crashing-on-shore-1093662/', image: 'https://img/1.jpeg', user: { name: 'Jane' },
      video_files: [
        { quality: 'sd', file_type: 'video/mp4', width: 640, height: 360, link: 'https://v/sd.mp4' },
        { quality: 'hd', file_type: 'video/mp4', width: 1920, height: 1080, link: 'https://v/hd.mp4' },
        { quality: 'uhd', file_type: 'video/mp4', width: 3840, height: 2160, link: 'https://v/uhd.mp4' },
        { quality: 'hls', file_type: 'application/x-mpegURL', width: 0, height: 0, link: 'https://v/x.m3u8' }
      ]
    }, { id: 2, video_files: [] }]
  }
  it('maps the response and picks the best HD mp4 ≤1920', () => {
    const [v, ...rest] = mapVideos(raw)
    expect(rest).toHaveLength(0)
    expect(v).toEqual({ id: '1093662', name: 'Waves crashing on shore', thumbnail: 'https://img/1.jpeg', duration: 18, width: 3840, height: 2160, author: 'Jane', pageUrl: 'https://www.pexels.com/video/waves-crashing-on-shore-1093662/', fileUrl: 'https://v/hd.mp4' })
  })
  it('falls back to the smallest file when everything is over 1080p', () => {
    expect(pickFile([{ file_type: 'video/mp4', width: 3840, link: 'a' }, { file_type: 'video/mp4', width: 2560, link: 'b' }])).toBe('b')
    expect(pickFile(undefined)).toBeNull()
  })
  it('names videos from the page slug', () => {
    expect(nameFromPageUrl('https://www.pexels.com/video/x-1/', 1)).toBe('X')
    expect(nameFromPageUrl(undefined, 7)).toBe('Pexels video 7')
  })
  describe('client', () => {
    afterEach(() => vi.unstubAllGlobals())
    it('sends the key as the Authorization header and the right query', async () => {
      const fetchMock = vi.fn(async () => new Response(JSON.stringify(raw), { status: 200, headers: { 'content-type': 'application/json' } }))
      vi.stubGlobal('fetch', fetchMock)
      const out = await new PexelsClient(() => 'KEY123').search('ocean')
      expect(out).toHaveLength(1)
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toContain('https://api.pexels.com/videos/search?')
      expect(url).toContain('query=ocean')
      expect(url).toContain('per_page=12')
      expect(url).toContain('orientation=landscape')
      expect((init.headers as Record<string, string>).authorization).toBe('KEY123')
    })
    it('turns a bad key into a friendly error', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 401 })))
      await expect(new PexelsClient(() => 'bad').search('x')).rejects.toThrow(/rejected the credentials/)
    })
  })
})
