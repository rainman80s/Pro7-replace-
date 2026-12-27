import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'

/** Files that exist but couldn't be read. Their contents are kept aside before anything is written over them. */
const unreadable = new Set<string>()
const writing = new Set<Promise<unknown>>()

/** Called with (original path, where the old contents went) whenever a damaged file was set aside. */
export const damagedFiles: { path: string; keptAs: string }[] = []

export const damagedName = (path: string): string => `${path}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const value = JSON.parse(await fs.readFile(path, 'utf8')) as T
    unreadable.delete(path)
    return value
  } catch (e) {
    // "Not there yet" is normal. Anything else (cut-off file, bad edit, disk or cloud error) is somebody's data.
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') { unreadable.add(path); console.warn('[files] could not read', path, String(e)) }
    return fallback
  }
}

/** Atomic write (temp file + rename) so a crash or a cloud-sync client never sees a half-written file. */
export function writeJson(path: string, value: unknown, indent = 2): Promise<void> {
  const job = writeNow(path, value, indent)
  writing.add(job)
  void job.catch(() => undefined).finally(() => writing.delete(job))
  return job
}

/** Resolves once every write that has started is on disk (or after `ms`), so quitting never drops the last edit. */
export async function writesSettled(ms = 3000): Promise<void> {
  const deadline = Date.now() + ms
  while (writing.size && Date.now() < deadline) {
    await Promise.race([Promise.allSettled([...writing]), new Promise((r) => setTimeout(r, deadline - Date.now()))])
  }
}

async function writeNow(path: string, value: unknown, indent: number): Promise<void> {
  await fs.mkdir(dirname(path), { recursive: true })
  if (unreadable.delete(path)) {
    const keptAs = damagedName(path)
    // If even this fails, stop: losing this write is better than losing the file.
    await fs.rename(path, keptAs).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') { unreadable.add(path); throw e } })
    damagedFiles.push({ path, keptAs })
  }
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await fs.writeFile(tmp, JSON.stringify(value, null, indent))
  await fs.rename(tmp, path)
}

export async function exists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch {
    return false
  }
}

export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number): (...a: A) => void {
  let t: NodeJS.Timeout | null = null
  return (...a: A) => {
    if (t) clearTimeout(t)
    t = setTimeout(() => fn(...a), ms)
  }
}

export const newId = (): string => randomBytes(8).toString('hex')
