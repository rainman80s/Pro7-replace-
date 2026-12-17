/**
 * ProPresenter 7 media bin (Playlists/Media, an rv.data.PlaylistDocument) → Reach media folders.
 * `parseMediaBin` is a pure function (no disk access); `importMediaBins` does the resolving + copying
 * through a small injected library interface so it can be tested without Electron.
 */
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { MediaItem } from '@shared/model'
import { mediaKindFromPath } from '@shared/media'
import { decodePP7, type PB } from './proto'
import { parsePP7Url } from './url'

export interface MediaBinFile {
  /** Display name (item name, else file name). */
  name: string
  /** Absolute path written by ProPresenter (may not exist on this computer). */
  absolute?: string
  /** Path relative to the ProPresenter documents folder, e.g. "Media/Assets/x.mp4". */
  relative?: string
  /** Transition name / seconds when present. */
  transition?: { effect?: string; duration?: number }
}
export interface MediaBin {
  /** Reach folder name; nested bins are "Parent / Child". */
  name: string
  files: MediaBinFile[]
}

const MAX_DEPTH = 16

function mediaOf(item: PB): PB | undefined {
  if (item.media?.element) return item.media
  const actions: PB[] = item.cue?.actions ?? []
  return actions.map((a) => a.media).find((m) => m?.element)
}

function fileOf(item: PB): MediaBinFile | null {
  const media = mediaOf(item)
  const url = parsePP7Url(media?.element?.url)
  if (!media || !url || url.web) return null
  const name: string = item.name || item.cue?.name || media.element.metadata?.name || url.basename
  const t = media.transition
  const transition = t || media.transition_duration ? {
    effect: t?.effect?.name || t?.name || undefined,
    duration: t?.duration ?? media.transition_duration ?? undefined
  } : undefined
  return { name, absolute: url.absolute, relative: url.relative, transition }
}

/** Decode the bytes of Playlists/Media. */
export function decodeMediaBin(bytes: Uint8Array): PB {
  return decodePP7('rv.data.PlaylistDocument', bytes)
}

/** PlaylistDocument → bins that directly hold media (empty / group-only bins are skipped). */
export function parseMediaBin(doc: PB): MediaBin[] {
  const out: MediaBin[] = []
  const visit = (node: PB, path: string[], depth: number): void => {
    if (depth > MAX_DEPTH) return
    const isRoot = depth === 0 || node.type === 'TYPE_ROOT'
    const here = isRoot || !node.name ? path : [...path, node.name]
    const files: MediaBinFile[] = []
    for (const it of [...(node.items?.items ?? []), ...(node.cues ?? []).map((c: PB) => ({ cue: c, name: c.name }))] as PB[]) {
      const f = fileOf(it)
      if (f) files.push(f)
    }
    if (files.length) out.push({ name: here.join(' / ') || 'ProPresenter media', files })
    for (const c of (node.playlists?.playlists ?? node.children ?? []) as PB[]) visit(c, here, depth + 1)
  }
  visit(doc.root_node ?? doc, [], 0)
  return out
}

/** Absolute path first, then <ProPresenter folder>/<relative>. Returns undefined when neither exists. */
export function resolveMediaFile(f: MediaBinFile, ppRoot: string, exists: (p: string) => boolean = existsSync): string | undefined {
  if (f.absolute && exists(f.absolute)) return f.absolute
  if (f.relative) {
    const p = join(ppRoot, ...f.relative.split(/[\\/]+/).filter(Boolean))
    if (exists(p)) return p
  }
  return undefined
}

export interface MediaBinResult { name: string; items: number; imported: number; missing: string[] }

export interface MediaBinLibrary {
  listMedia(): MediaItem[]
  importMedia(paths: string[], folder?: string, copy?: boolean): Promise<MediaItem[]>
  replaceMedia(list: MediaItem[]): Promise<void>
}

/** Run `fn` over `list` with at most `limit` in flight. */
export async function pool<T>(list: T[], limit: number, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (i < list.length) await fn(list[i++])
  }))
}

export async function importMediaBins(
  bins: MediaBin[],
  opts: {
    ppRoot: string
    dryRun?: boolean
    folder?: string
    library: MediaBinLibrary
    concurrency?: number
    exists?: (p: string) => boolean
    onProgress?: (p: { done: number; total: number; bin: string }) => void
  }
): Promise<MediaBinResult[]> {
  const { library, ppRoot } = opts
  const results: MediaBinResult[] = bins.map((b) => ({ name: b.name, items: b.files.length, imported: 0, missing: [] }))
  const jobs: { bin: number; path: string; folder: string }[] = []
  bins.forEach((b, bi) => {
    const seen = new Set<string>()
    const folder = opts.folder ? `${opts.folder}/${b.name}` : b.name
    for (const f of b.files) {
      const p = resolveMediaFile(f, ppRoot, opts.exists)
      if (!p) { results[bi].missing.push(f.relative || f.absolute || f.name); continue }
      if (!mediaKindFromPath(p) || seen.has(p)) continue
      seen.add(p)
      jobs.push({ bin: bi, path: p, folder: folder.replace(/\s*\/\s*/g, '/').replace(/[\\:*?"<>|]/g, '_') })
    }
  })
  if (opts.dryRun) {
    for (const j of jobs) results[j.bin].imported++
    return results
  }
  const touched = new Map<string, { folder: string; bin: number }>() // media id → target
  let done = 0
  await pool(jobs, opts.concurrency ?? 3, async (j) => {
    // Re-runs: the copy already in the workspace is reused instead of copied again.
    const expected = 'workspace:' + j.folder + '/' + basename(j.path)
    const have = library.listMedia().find((m) => m.src === expected)
    const [item] = have ? [have] : await library.importMedia([j.path], j.folder, true)
    if (item) { touched.set(item.id, { folder: j.folder, bin: j.bin }); results[j.bin].imported++ }
    opts.onProgress?.({ done: ++done, total: jobs.length, bin: bins[j.bin].name })
  })
  // Videos from these bins are looping backgrounds; make sure every touched item sits in its bin's folder.
  const list = library.listMedia().map((m) => {
    const t = touched.get(m.id)
    if (!t) return m
    const next: MediaItem = { ...m, folder: t.folder }
    if (m.kind === 'video') { next.behavior = 'background'; next.loop = true }
    return next
  })
  await library.replaceMedia(list)
  return results
}

