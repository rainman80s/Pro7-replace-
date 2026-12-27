import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { electronMock, song, tempDir } from './helpers/core'

vi.mock('electron', () => electronMock())
const { workspace } = await import('../src/main/core/workspace')
const { library } = await import('../src/main/core/library')
const { local } = await import('../src/main/core/local')

let tmp: ReturnType<typeof tempDir>
let ws = ''
const read = (...p: string[]): string => readFileSync(join(ws, ...p), 'utf8')
/** Everything kept aside for `name` in `dir`. */
const kept = (dir: string, name: string): string[] => readdirSync(dir).filter((f) => f.startsWith(`${name}.damaged-`)).map((f) => readFileSync(join(dir, f), 'utf8'))

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  tmp = tempDir()
  ws = join(tmp.dir, 'ws')
  for (const d of ['library', 'playlists', 'media', 'docs']) mkdirSync(join(ws, d), { recursive: true })
})
afterEach(() => { workspace.close(); tmp.remove(); vi.restoreAllMocks() })

describe('a file that cannot be read is never overwritten', () => {
  it('workspace.json (all screens and settings)', async () => {
    writeFileSync(join(ws, 'workspace.json'), '{"name":"Our church","canvases":[{"id":"led"')
    await workspace.open(ws)
    expect(kept(ws, 'workspace.json')).toEqual(['{"name":"Our church","canvases":[{"id":"led"'])
    expect(workspace.config.canvases.length).toBeGreaterThan(0) // and the app still starts
  })
  it('media/index.json (the media bin)', async () => {
    writeFileSync(join(ws, 'media/index.json'), '[{"id":"m1",')
    await workspace.open(ws)
    await library.init()
    await library.updateMedia({ id: 'm2', kind: 'image', src: 'workspace:a.png', name: 'a' } as never)
    expect(kept(join(ws, 'media'), 'index.json')).toEqual(['[{"id":"m1",'])
    await library.scan()
  })
  it('docs (timers, macros, themes…)', async () => {
    writeFileSync(join(ws, 'docs/macros.json'), 'oops')
    await workspace.open(ws)
    await workspace.writeDoc('macros', await workspace.readDoc('macros', []))
    expect(kept(join(ws, 'docs'), 'macros.json')).toEqual(['oops'])
  })
  it("this computer's settings (outputs, PIN, sign-ins)", () => {
    mkdirSync(join(tmp.dir, 'user'), { recursive: true })
    writeFileSync(join(tmp.dir, 'user/local.json'), '{"outputs":[')
    local.init()
    local.set('x', 1)
    expect(kept(join(tmp.dir, 'user'), 'local.json')).toEqual(['{"outputs":['])
  })
  it('makes no extra files in normal use', async () => {
    await workspace.open(ws)
    await workspace.writeDoc('macros', [])
    await workspace.writeDoc('macros', await workspace.readDoc('macros', []))
    expect(readdirSync(join(ws, 'docs'))).toEqual(['macros.json'])
  })
})

describe('songs whose file name is not their id', () => {
  beforeEach(async () => {
    writeFileSync(join(ws, 'library/Amazing Grace.reach'), JSON.stringify(song('ag')))
    await workspace.open(ws)
    await library.init()
    await library.scan()
  })
  it('delete removes the file, so the song does not come back', async () => {
    await library.delete('ag')
    expect(readdirSync(join(ws, 'library'))).toEqual([])
  })
  it('save updates that file instead of making a second copy', async () => {
    const p = (await library.load('ag'))!
    await library.save({ ...p, title: 'New title' })
    expect(readdirSync(join(ws, 'library'))).toEqual(['Amazing Grace.reach'])
    expect(JSON.parse(read('library', 'Amazing Grace.reach')).title).toBe('New title')
  })
})

it('an id can never point outside the workspace', async () => {
  await workspace.open(ws)
  await library.init()
  await library.scan()
  await expect(library.save(song('../../evil'))).rejects.toThrow()
  await expect(library.savePlaylist({ id: '../../evil', name: 'x', items: [], updatedAt: '' })).rejects.toThrow()
  await expect(library.deletePlaylist('../workspace')).rejects.toThrow()
  expect(existsSync(join(tmp.dir, 'evil.reach'))).toBe(false)
  expect(existsSync(join(ws, 'workspace.json'))).toBe(true)
})

it('re-reading the library after a cloud sync never shows an empty list', async () => {
  for (let i = 0; i < 20; i++) writeFileSync(join(ws, `library/s${i}.reach`), JSON.stringify(song(`s${i}`)))
  await workspace.open(ws)
  await library.init()
  await library.scan()
  writeFileSync(join(ws, 'library/new.reach'), JSON.stringify(song('new')))
  const job = library.loadAll()
  let least = Infinity
  const watch = setInterval(() => { least = Math.min(least, library.summaries().length) }, 0)
  least = library.summaries().length
  await job
  clearInterval(watch)
  expect(least).toBe(20)
  expect(library.summaries()).toHaveLength(21)
})
