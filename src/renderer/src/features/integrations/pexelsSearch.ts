/** ⌘K: stock motion backgrounds from Pexels (only when connected). */
import type { PexelsVideo } from '@shared/integrations'
import type { QuickSearchProvider } from '../../app/feature'
import { api } from '../../app/store'
import { playMedia } from '../media'

export const fmtDuration = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

export const pexelsSubtitle = (v: PexelsVideo): string => [fmtDuration(v.duration), v.width && v.height ? `${v.width}×${v.height}` : '', v.author && `by ${v.author}`].filter(Boolean).join(' · ')

export const pexelsProvider: QuickSearchProvider = {
  id: 'pexels',
  title: 'Motion backgrounds (Pexels)',
  async search(q) {
    if (q.trim().length < 3) return []
    if (!(await api.invoke('pexels.status')).connected) return []
    const videos = await api.invoke('pexels.searchVideos', { q: q.trim() })
    return videos.slice(0, 6).map((v) => ({
      id: `pexels:${v.id}`, title: v.name, subtitle: pexelsSubtitle(v), icon: 'media',
      actions: [
        { label: 'Download & show', run: async () => playMedia(await api.invoke('pexels.download', { id: v.id })) },
        { label: 'Download', run: async () => { await api.invoke('pexels.download', { id: v.id }) } }
      ]
    }))
  }
}
