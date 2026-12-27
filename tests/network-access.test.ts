import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import WebSocket from 'ws'
import { electronMock, tempDir } from './helpers/core'

vi.mock('electron', () => electronMock())
const { workspace, registerWorkspaceApi } = await import('../src/main/core/workspace')
const { local } = await import('../src/main/core/local')
const { live, registerLiveApi } = await import('../src/main/core/live')
const { api } = await import('../src/main/core/api')
const { server } = await import('../src/main/core/server')
const remote = (await import('../src/main/services/remote')).default

const tmp = tempDir()
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  local.init()
  await workspace.open(join(tmp.dir, 'ws'))
  registerWorkspaceApi()
  registerLiveApi()
  api.setReady()
  process.env.REACH_PORT = '4950'
  await server.start(tmp.dir)
  await remote.setup({} as never)
  mkdirSync(join(tmp.dir, 'pics'), { recursive: true })
  for (const f of ['private.jpg', 'onscreen.jpg']) writeFileSync(join(tmp.dir, 'pics', f), 'JPEG')
})
afterAll(() => { server.stop(); workspace.close(); tmp.remove() })

const get = (path: string, headers: Record<string, string> = {}): Promise<number> => new Promise((res, rej) => {
  request({ host: '127.0.0.1', port: server.port, path, headers }, (r) => { r.resume(); res(r.statusCode ?? 0) }).on('error', rej).end()
})
/** Open a socket like a browser would and try to blank the screens. */
const control = (origin?: string, token = ''): Promise<string> => new Promise((res, rej) => {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws${token ? `?token=${token}` : ''}`, origin ? { origin } : {})
  ws.on('open', () => ws.send(JSON.stringify({ id: 1, method: 'live.setStageMessage', payload: { text: 'hi' } })))
  ws.on('message', (m) => { const d = JSON.parse(String(m)); if (d.id === 1) { ws.close(); res(d.error ? 'refused' : 'allowed') } })
  ws.on('error', rej)
})

describe('web pages open on the same Mac', () => {
  it('cannot control the app through the local socket', async () => {
    expect(await control('https://evil.example')).toBe('refused')
    expect(await control('null')).toBe('refused')
  })
  it('cannot trigger the REST API (an <img> tag is enough to send a GET)', async () => {
    expect(await get('/api/v1/next', { 'sec-fetch-site': 'cross-site' })).toBe(401)
    expect(await get('/api/v1/next', { origin: 'https://evil.example' })).toBe(401)
    expect(await get('/api/v1/next', { host: 'evil.example:4950' })).toBe(401) // DNS rebinding
  })
  it('but this app, its own pages, Companion and scripts still can', async () => {
    expect(await control()).toBe('allowed')
    expect(await control('file://')).toBe('allowed')
    expect(await control(`http://127.0.0.1:${server.port}`)).toBe('allowed')
    expect(await control('https://evil.example', server.pin)).toBe('allowed') // knows the PIN
    expect(await get('/api/v1/next')).toBeLessThan(300)
  })
})

describe('devices without the PIN', () => {
  it('get what a screen needs, not every event', async () => {
    const seen: string[] = []
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { origin: 'https://evil.example' })
    await new Promise((r) => ws.on('open', r))
    ws.on('message', (m) => seen.push(JSON.parse(String(m)).event))
    api.emit('library.changed', { ids: ['x'] })
    live.mutate(() => undefined)
    await vi.waitFor(() => expect(seen).toContain('live.changed'))
    expect(seen).not.toContain('library.changed')
    ws.close()
  })
  it('cannot read saved documents (Planning Center links, macros…)', async () => {
    await expect(api.call('workspace.readDoc', { name: 'pco' }, { transport: 'ws', authorized: false })).rejects.toThrow(/PIN/)
  })
  it('cannot fetch pictures and videos from this Mac that the app does not use', async () => {
    const url = (f: string): string => `/media/f/${encodeURIComponent(join(tmp.dir, 'pics', f))}`
    const lan = { origin: 'https://evil.example' }
    expect(await get(url('private.jpg'), lan)).toBe(403)
    live.setMedia('background', { media: { kind: 'image', src: `file:${join(tmp.dir, 'pics', 'onscreen.jpg')}`, name: 'x' } } as never)
    expect(await get(url('onscreen.jpg'), lan)).toBe(200)
    expect(await get(url('private.jpg'))).toBe(200) // the app itself
  })
})

describe('guessing the PIN', () => {
  it('is cut off after ten different wrong tries, and a phone with an old PIN does not lock itself out', () => {
    for (let i = 0; i < 50; i++) expect(server.checkPin('111111', '10.0.0.1')).toBe(false)
    expect(server.checkPin(server.pin, '10.0.0.1')).toBe(true)
    for (let i = 0; i < 10; i++) server.checkPin(`99999${i}x`, '10.0.0.2')
    expect(server.checkPin(server.pin, '10.0.0.2')).toBe(false)
    expect(server.checkPin(server.pin, '10.0.0.3')).toBe(true)
  })
})
