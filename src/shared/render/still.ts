/**
 * Still pictures for slide thumbnails.
 *
 * A thumbnail must never decode the real file: a 24-slide song with motion backgrounds used to start 24 video
 * decoders just to draw its tiles, which froze the operator window for seconds. Thumbnails use the media bin's
 * small picture when there is one, else ONE frame per file, grabbed here a couple at a time and shared by every slide.
 */
import { useEffect, useSyncExternalStore } from 'react'
import type { MediaRef } from '../model'
import { mediaUrl } from '../media'

const POSTER_W = 480
const CONCURRENCY = 2
const TIMEOUT_MS = 20_000

const known = new Map<string, string>()
/** src → object URL, or '' when no picture could be made. */
const posters = new Map<string, string>()
const wanted = new Set<string>()
const queue: { src: string; video: boolean }[] = []
let running = 0
let version = 0
const listeners = new Set<() => void>()
const changed = (): void => { version++; listeners.forEach((l) => l()) }
const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const snapshot = (): number => version

/** The app tells us which small pictures the media bin already has. */
export function setKnownStills(items: { src: string; thumbnail?: string }[]): void {
  const next = new Map(items.filter((m) => m.thumbnail).map((m) => [m.src, m.thumbnail!]))
  if (next.size === known.size && [...next].every(([k, v]) => known.get(k) === v)) return
  known.clear()
  for (const [k, v] of next) known.set(k, v)
  changed()
}

/**
 * Which picture a thumbnail should draw: 'bin' = the media bin's JPEG, 'original' = the file itself, 'poster' = a grabbed frame.
 * The bin's pictures are JPEGs (no transparency), so anything that may be see-through and isn't a full background keeps its alpha.
 */
export function stillKind(media: Pick<MediaRef, 'kind' | 'src'>, isBackground: boolean, hasThumb: boolean): 'bin' | 'original' | 'poster' {
  const opaque = isBackground || (media.kind === 'image' && /\.(jpe?g|heic)$/i.test(media.src.split('?')[0]))
  if (hasThumb && opaque) return 'bin'
  // Generated and animated/vector pictures are drawn as they are; photos are shrunk once and shared.
  return media.kind === 'video' || (opaque && !/\.(gif|svg)$/i.test(media.src.split('?')[0])) ? 'poster' : 'original'
}

/** Shrinks a photo off the main thread, so 24 tiles don't each keep a full 4K picture in memory. */
async function shrink(src: string): Promise<string> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS)
  try {
    const blob = await (await fetch(mediaUrl(src), { signal: ctl.signal })).blob()
    const bmp = await createImageBitmap(blob, { resizeWidth: POSTER_W, resizeQuality: 'medium' })
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    c.getContext('2d')!.drawImage(bmp, 0, 0)
    bmp.close()
    return await new Promise((res) => c.toBlob((b) => res(b ? URL.createObjectURL(b) : ''), 'image/webp', 0.85))
  } catch {
    return ''
  } finally {
    clearTimeout(t)
  }
}

function grab(src: string): Promise<string> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const finish = (url: string): void => {
      clearTimeout(t)
      v.onloadedmetadata = v.onseeked = v.onerror = null
      v.removeAttribute('src')
      v.load() // releases the decoder
      resolve(url)
    }
    const t = setTimeout(() => finish(''), TIMEOUT_MS)
    v.crossOrigin = 'anonymous'
    v.muted = true
    v.preload = 'metadata'
    v.onloadedmetadata = () => { v.currentTime = Math.min(0.1, (v.duration || 1) / 2) }
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas')
        const k = Math.min(1, POSTER_W / v.videoWidth)
        c.width = Math.max(1, Math.round(v.videoWidth * k))
        c.height = Math.max(1, Math.round(v.videoHeight * k))
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
        c.toBlob((b) => finish(b ? URL.createObjectURL(b) : ''), 'image/webp', 0.8)
      } catch { finish('') }
    }
    v.onerror = () => finish('')
    v.src = mediaUrl(src)
  })
}

function pump(): void {
  while (running < CONCURRENCY && queue.length) {
    const { src, video } = queue.shift()!
    running++
    void (video ? grab(src) : shrink(src)).then((url) => { posters.set(src, url); changed() }).finally(() => { running--; pump() })
  }
}

/** URL of the still to draw; '' while it is being made (or can't be). */
export function useStill(media: MediaRef, isBackground: boolean): string {
  useSyncExternalStore(subscribe, snapshot, snapshot)
  const thumb = known.get(media.src)
  const kind = stillKind(media, isBackground, !!thumb)
  useEffect(() => {
    if (kind !== 'poster' || wanted.has(media.src)) return
    wanted.add(media.src)
    queue.push({ src: media.src, video: media.kind === 'video' })
    pump()
  }, [kind, media.src, media.kind])
  if (kind === 'bin') return thumb!.startsWith('data:') ? thumb! : mediaUrl(thumb)
  if (kind === 'poster') {
    const url = posters.get(media.src)
    // Couldn't shrink it (e.g. a web image that forbids copying): show the picture itself.
    return url === '' && media.kind === 'image' ? mediaUrl(media) : url ?? ''
  }
  return mediaUrl(media)
}
