/**
 * Quick-search provider for scripture. "jn 3 16" → the passage itself (Show now / Add to service);
 * other text (3+ letters) → keyword hits from whichever Bible is configured (offline, ESV API, API.Bible…).
 */
import type { Slide } from '@shared/model'
import { bookById, pageVerses, parseReferences, scriptureSlides, type PagingOptions, type Verse } from '@shared/bible'
import type { QuickSearchProvider, QuickSearchResult } from '../../app/feature'
import { api, useApp } from '../../app/store'
import { snippet } from '@shared/links'
import { currentPlaylist } from '../show/actions'

type BibleLookup = Awaited<ReturnType<typeof api.invoke<'bible.lookup'>>>
const PAGING: PagingOptions = { mode: 'fit', versesPerSlide: 1, maxChars: 260 }

/** The slides the Bible screen would make for these results with its default paging. */
export function lookupSlides(res: BibleLookup, size: { width: number; height: number }): { slides: Slide[]; title: string } {
  const slides: Slide[] = []
  for (const r of res.results) {
    const pages = pageVerses(r.verses, PAGING)
    slides.push(...scriptureSlides(pages, r.passage, { size, showVerseNumbers: true, reference: 'each', translationLabel: r.translation.abbreviation, copyright: r.copyright }))
  }
  return { slides, title: res.results.map((r) => `${r.reference} (${r.translation.abbreviation})`).join('; ') }
}

const sizeNow = (): { width: number; height: number } => useApp.getState().workspace?.defaultSize ?? { width: 1920, height: 1080 }

export const bibleSearchProvider: QuickSearchProvider = {
  id: 'bible',
  title: 'Bible',
  async search(q: string): Promise<QuickSearchResult[]> {
    const query = q.trim()
    if (query.length < 2) return []
    const passages = parseReferences(query)
    if (passages.length) {
      const res = await api.invoke('bible.lookup', { passages })
      const first = res.results[0]
      if (!first?.verses.length) return []
      const size = sizeNow()
      const { slides, title } = lookupSlides(res, size)
      if (!slides.length) return []
      const add = async (): Promise<void> => {
        const pl = currentPlaylist()
        await api.invoke('bible.save', { title, slides, playlistId: pl?.id, copyright: first.copyright })
      }
      return [{
        id: `bible:${title}`, title, icon: 'bible',
        subtitle: snippet(first.verses.map((v) => v.text).join(' ')),
        actions: [
          { label: 'Show now', run: async () => { await api.invoke('live.showSlide', { slide: slides[0], size, title }) } },
          { label: 'Add to service', run: add }
        ]
      }]
    }
    if (query.length < 3) return []
    const { verses } = await api.invoke('bible.search', { q: query })
    return verses.slice(0, 5).map((v: Verse) => {
      const ref = `${bookById(v.book)?.name ?? v.book} ${v.chapter}:${v.verse}`
      return {
        id: `bible:hit:${ref}`, title: ref, subtitle: snippet(v.text), icon: 'bible',
        actions: [{ label: 'Show now', run: async () => {
          const res = await api.invoke('bible.lookup', { query: ref })
          const { slides, title } = lookupSlides(res, sizeNow())
          if (slides[0]) await api.invoke('live.showSlide', { slide: slides[0], size: sizeNow(), title })
        } }]
      }
    })
  }
}
