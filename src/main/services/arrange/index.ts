/**
 * Screen arrangement (Displays → Arrangement): save a multi-screen canvas's new layout and move everything that
 * was anchored to one of its screens — lyric boxes in themes, per-screen slide layouts — so it stays on that screen.
 */
import type { Canvas, ID, Region, Theme } from '@shared/model'
import { followScreensInSlide, normalizeArrangement } from '@shared/arrange'
import { defineService, type ServiceContext } from '../../core/service'

declare module '@shared/api' {
  interface ApiMethods {
    'displays.arrange': { req: { canvasId: ID; regions: Region[] }; res: Canvas | null }
  }
}

const moved = (a: Region[], b: Region[]): boolean =>
  a.some((r) => { const n = b.find((x) => x.id === r.id); return !!n && (n.rect.x !== r.rect.x || n.rect.y !== r.rect.y || n.rect.w !== r.rect.w || n.rect.h !== r.rect.h) })

export async function arrange(ctx: Pick<ServiceContext, 'workspace' | 'library'>, canvasId: ID, regions: Region[]): Promise<Canvas | null> {
  const ws = ctx.workspace.config
  const canvas = ws.canvases.find((c) => c.id === canvasId)
  if (!canvas) return null
  const a = normalizeArrangement(regions)
  const next: Canvas = { ...canvas, width: a.width || canvas.width, height: a.height || canvas.height, regions: a.regions }
  const before = canvas.regions
  await ctx.workspace.update({ canvases: ws.canvases.map((c) => (c.id === canvasId ? next : c)) })
  if (!moved(before, a.regions)) return next
  // Themes: template layouts for this screen.
  const themes = await ctx.workspace.readDoc<Theme[] | null>('themes', null)
  if (Array.isArray(themes)) {
    let changed = false
    const out = themes.map((t) => {
      const templates = t.templates.map((tp) => { const s = followScreensInSlide(tp.slide, canvasId, before, a.regions); if (s !== tp.slide) changed = true; return s === tp.slide ? tp : { ...tp, slide: s } })
      return { ...t, templates }
    })
    if (changed) await ctx.workspace.writeDoc('themes', out)
  }
  // Presentations with their own layout for this screen (in the background: big libraries take a while).
  void ctx.library.all().then(async (all) => {
    const changed = all.flatMap((p) => {
      if (!p.slides.some((s) => s.variants?.[canvasId])) return []
      const slides = p.slides.map((s) => followScreensInSlide(s, canvasId, before, a.regions))
      return slides.some((s, i) => s !== p.slides[i]) ? [{ ...p, slides }] : []
    })
    if (changed.length) await ctx.library.saveMany(changed)
  }).catch((e) => console.warn('[arrange] could not update slide layouts:', e))
  return next
}

export default defineService({
  name: 'arrange',
  setup(ctx) {
    ctx.api.handle('displays.arrange', ({ canvasId, regions }) => arrange(ctx, canvasId, regions), 'local')
  }
})
