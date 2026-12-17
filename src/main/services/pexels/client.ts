/** Pexels API (https://www.pexels.com/api/): the API key goes in the Authorization header, no prefix. */
import type { PexelsVideo } from '@shared/integrations'
import { HttpClient } from '../integrations/http'

export const PEXELS_API = (): string => process.env.REACH_PEXELS_API || 'https://api.pexels.com'

interface RawFile { quality?: string; file_type?: string; width?: number | null; height?: number | null; link?: string }
export interface RawVideo {
  id: number; width?: number; height?: number; duration?: number; url?: string; image?: string
  user?: { name?: string }
  video_pictures?: { picture?: string }[]
  video_files?: RawFile[]
}

/** Best landscape mp4: the widest file that is still ≤ 1920 px (HD beats SD; never 4K — too heavy for a church PC). */
export function pickFile(files: RawFile[] | undefined): string | null {
  const mp4 = (files ?? []).filter((f) => !!f.link && (f.file_type ?? 'video/mp4') === 'video/mp4')
  const ok = mp4.filter((f) => (f.width ?? 0) > 0 && (f.width ?? 0) <= 1920).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))
  if (ok[0]) return ok[0].link!
  // Everything is bigger than 1080p: take the smallest.
  const rest = mp4.sort((a, b) => (a.width ?? 1e9) - (b.width ?? 1e9))
  return rest[0]?.link ?? null
}

/** "https://www.pexels.com/video/waves-crashing-on-shore-1093662/" → "Waves crashing on shore". */
export function nameFromPageUrl(url: string | undefined, id: number): string {
  const slug = (url ?? '').replace(/\/+$/, '').split('/').pop() ?? ''
  const words = slug.replace(/-\d+$/, '').split('-').filter(Boolean).join(' ')
  return words ? words[0].toUpperCase() + words.slice(1) : `Pexels video ${id}`
}

export function mapVideos(json: { videos?: RawVideo[] } | null | undefined): PexelsVideo[] {
  const out: PexelsVideo[] = []
  for (const v of json?.videos ?? []) {
    const fileUrl = pickFile(v.video_files)
    if (!v.id || !fileUrl) continue
    out.push({
      id: String(v.id), name: nameFromPageUrl(v.url, v.id), thumbnail: v.image ?? v.video_pictures?.[0]?.picture ?? '',
      duration: v.duration ?? 0, width: v.width ?? 0, height: v.height ?? 0, author: v.user?.name ?? '', pageUrl: v.url ?? '', fileUrl
    })
  }
  return out
}

export class PexelsClient {
  readonly http: HttpClient
  constructor(key: () => string | null) {
    this.http = new HttpClient({ name: 'Pexels', baseUrl: PEXELS_API(), headers: () => ({ authorization: key() ?? '' }), perSecond: 3 })
  }
  async search(q: string, perPage = 12): Promise<PexelsVideo[]> {
    const json = await this.http.get<{ videos?: RawVideo[] }>('/videos/search', { query: q, per_page: perPage, orientation: 'landscape' }, { retries: 1, timeout: 8000 })
    return mapVideos(json)
  }
  async get(id: string): Promise<PexelsVideo | null> {
    const raw = await this.http.get<RawVideo>(`/videos/videos/${encodeURIComponent(id)}`, undefined, { retries: 1 })
    return mapVideos({ videos: [raw] })[0] ?? null
  }
}
