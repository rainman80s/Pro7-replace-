import { mkdtempSync, mkdirSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { MediaItem } from '@shared/model'
import { encodePP7 } from '@main/services/importers/pp7/proto'
import { decodeMediaBin, importMediaBins, parseMediaBin, type MediaBinLibrary } from '@main/services/importers/pp7/mediabin'

const item = (name: string, abs: string, rel: string): object => ({
  name,
  cue: { actions: [{ type: 'ACTION_TYPE_MEDIA', media: { transition_duration: 1, element: { url: { absolute_string: 'file://' + abs, local: { root: 'ROOT_SHOW', path: rel } } } } }] }
})
const bin = (name: string, items: object[], children: object[] = []): object => ({
  name, type: 'TYPE_PLAYLIST', ...(children.length ? { playlists: { playlists: children } } : { items: { items } })
})

function fakeLibrary(workspace: string): MediaBinLibrary & { media: MediaItem[] } {
  const lib = {
    media: [] as MediaItem[],
    listMedia: () => lib.media,
    async importMedia(paths: string[], folder?: string) {
      const out: MediaItem[] = []
      for (const p of paths) {
        const name = p.split('/').pop()!
        const src = 'workspace:' + [folder, name].filter(Boolean).join('/')
        mkdirSync(join(workspace, folder ?? ''), { recursive: true })
        copyFileSync(p, join(workspace, folder ?? '', name))
        let m = lib.media.find((x) => x.src === src)
        if (!m) { m = { id: 'm' + lib.media.length, kind: name.endsWith('.mp4') ? 'video' : 'image', src, name, folder } as MediaItem; lib.media.push(m) }
        out.push(m)
      }
      return out
    },
    async replaceMedia(list: MediaItem[]) { lib.media = list }
  }
  return lib
}

describe('ProPresenter media bin import', () => {
  const pp = mkdtempSync(join(tmpdir(), 'pp-'))
  const ws = mkdtempSync(join(tmpdir(), 'ws-'))
  mkdirSync(join(pp, 'Media', 'Assets'), { recursive: true })
  writeFileSync(join(pp, 'Media', 'Assets', 'loop.mp4'), 'x')
  writeFileSync(join(pp, 'Media', 'Assets', 'still.jpg'), 'y')
  const bytes = encodePP7('rv.data.PlaylistDocument', {
    root_node: { name: 'Media', type: 'TYPE_ROOT', playlists: { playlists: [
      bin('REACH MEDIA', [
        item('Loop', '/nowhere/loop.mp4', 'Media/Assets/loop.mp4'), // absolute missing → falls back to relative
        item('Gone', '/nowhere/gone.mp4', 'Media/Assets/gone.mp4')
      ]),
      { name: 'Seasons', type: 'TYPE_GROUP', playlists: { playlists: [bin('Advent', [item('', join(pp, 'Media/Assets/still.jpg'), 'Media/Assets/still.jpg')])] } }
    ] } }
  })

  it('parses bins, nested names and names without an item name', () => {
    const bins = parseMediaBin(decodeMediaBin(bytes))
    expect(bins.map((b) => [b.name, b.files.length])).toEqual([['REACH MEDIA', 2], ['Seasons / Advent', 1]])
    expect(bins[1].files[0].name).toBe('still.jpg')
  })

  it('dry run copies nothing; import copies, flags videos, reports missing, and is idempotent', async () => {
    const bins = parseMediaBin(decodeMediaBin(bytes))
    const lib = fakeLibrary(ws)
    const dry = await importMediaBins(bins, { ppRoot: pp, dryRun: true, library: lib })
    expect(dry[0]).toMatchObject({ items: 2, imported: 1 })
    expect(dry[0].missing).toEqual(['Media/Assets/gone.mp4'])
    expect(lib.media).toHaveLength(0)

    const res = await importMediaBins(bins, { ppRoot: pp, library: lib })
    expect(res.map((r) => r.imported)).toEqual([1, 1])
    expect(existsSync(join(ws, 'REACH MEDIA', 'loop.mp4'))).toBe(true)
    expect(existsSync(join(ws, 'Seasons/Advent', 'still.jpg'))).toBe(true)
    const v = lib.media.find((m) => m.name === 'loop.mp4')!
    expect(v).toMatchObject({ folder: 'REACH MEDIA', behavior: 'background', loop: true })
    expect(lib.media.find((m) => m.name === 'still.jpg')!.folder).toBe('Seasons/Advent')

    await importMediaBins(bins, { ppRoot: pp, library: lib })
    expect(lib.media).toHaveLength(2)
  })
})
