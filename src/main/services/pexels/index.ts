/**
 * Pexels: free stock motion backgrounds, searched from quick search (⌘K) and downloaded into the media bin.
 * The API key lives only in this machine's secrets (never the workspace).
 */
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { IntegrationStatus, PexelsVideo } from '@shared/integrations'
import type { MediaItem } from '@shared/model'
import { defineService } from '../../core/service'
import { PexelsClient } from './client'

export const PEXELS_FOLDER = 'Downloaded backgrounds'

declare module '@shared/api' {
  interface ApiMethods {
    'pexels.status': { req: void; res: IntegrationStatus }
    'pexels.connect': { req: { key: string }; res: IntegrationStatus }
    'pexels.disconnect': { req: void; res: void }
    'pexels.searchVideos': { req: { q: string }; res: PexelsVideo[] }
    'pexels.download': { req: { id: string }; res: MediaItem }
  }
}

export default defineService({
  name: 'pexels',
  order: 80,
  setup(ctx) {
    const { api, local } = ctx
    const key = (): string | null => local.getSecret('pexels.key')
    const client = new PexelsClient(key)
    let lastError = ''
    const status = (): IntegrationStatus => ({ id: 'pexels', connected: !!key(), error: lastError || undefined })
    const need = (): void => { if (!key()) throw new Error('Connect Pexels in Integrations first (it is free).') }

    api.handle('pexels.status', () => status(), 'local')
    api.handle('pexels.connect', async ({ key: k }) => {
      const prev = key()
      local.setSecret('pexels.key', k.trim())
      try { await client.search('nature', 1); lastError = '' } catch (e) {
        local.setSecret('pexels.key', prev)
        throw e
      }
      return status()
    }, 'local')
    api.handle('pexels.disconnect', () => { local.setSecret('pexels.key', null); lastError = '' }, 'local')
    api.handle('pexels.searchVideos', async ({ q }) => {
      need()
      if (!q.trim()) return []
      try { const r = await client.search(q.trim()); lastError = ''; return r } catch (e) { lastError = (e as Error).message; throw e }
    }, 'local')
    api.handle('pexels.download', async ({ id }) => {
      need()
      const v = await client.get(id)
      if (!v) throw new Error('Pexels no longer has that video.')
      const dir = join(ctx.workspace.mediaDir, PEXELS_FOLDER)
      await fs.mkdir(dir, { recursive: true })
      const path = join(dir, `pexels-${v.id}.mp4`)
      if (!(await fs.stat(path).then(() => true, () => false))) {
        const { data } = await client.http.download(v.fileUrl, { timeout: 180000 })
        ctx.workspace.markOwnWrite(path)
        const tmp = path + '.part'
        await fs.writeFile(tmp, data)
        await fs.rename(tmp, path)
      }
      const [item] = await ctx.library.importMedia([path], PEXELS_FOLDER)
      if (!item) throw new Error('Could not add the video to the media bin.')
      return ctx.library.updateMedia({ ...item, name: `${v.name} (Pexels ${v.id})`, behavior: 'background', loop: true, folder: PEXELS_FOLDER, tags: [...new Set([...(item.tags ?? []), 'pexels', 'motion'])] })
    }, 'local')
  }
})
