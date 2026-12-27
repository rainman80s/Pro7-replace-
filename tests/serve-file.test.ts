import { createServer, get, type Server } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() }, ipcMain: { handle: () => {} }, webContents: { getAllWebContents: () => [] }, safeStorage: {} }))
const { serveFile } = await import('@main/core/server')

const dir = mkdtempSync(join(tmpdir(), 'reach-serve-'))
const js = 'export const lyric = "Amazing grace";\n'.repeat(500)
writeFileSync(join(dir, 'app.js'), js)
writeFileSync(join(dir, 'loop.mp4'), Buffer.alloc(5000, 7))
let server: Server
let port = 0
beforeAll(async () => {
  server = createServer((req, res) => void serveFile(req, res, join(dir, req.url!.slice(1))))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  port = (server.address() as { port: number }).port
})
afterAll(() => server.close())
const fetchRaw = (path: string, headers: Record<string, string>): Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }> =>
  new Promise((resolve, reject) => get({ port, path, headers, host: '127.0.0.1' }, (res) => {
    const chunks: Buffer[] = []
    res.on('data', (c: Buffer) => chunks.push(c)).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks) }))
  }).on('error', reject))

describe('page files for phones and TVs', () => {
  it('compresses scripts for clients that accept it, byte-identical once unpacked', async () => {
    const r = await fetchRaw('/app.js', { 'accept-encoding': 'gzip, deflate' })
    expect(r.headers['content-encoding']).toBe('gzip')
    expect(r.body.length).toBeLessThan(js.length / 5)
    expect(gunzipSync(r.body).toString()).toBe(js)
  })
  it('sends the plain file to a client that does not', async () => {
    const r = await fetchRaw('/app.js', {})
    expect(r.headers['content-encoding']).toBeUndefined()
    expect(r.body.toString()).toBe(js)
  })
  it('never compresses media, and still answers range requests for seeking', async () => {
    expect((await fetchRaw('/loop.mp4', { 'accept-encoding': 'gzip' })).headers['content-encoding']).toBeUndefined()
    const part = await fetchRaw('/loop.mp4', { 'accept-encoding': 'gzip', range: 'bytes=10-19' })
    expect(part.status).toBe(206)
    expect(part.body.length).toBe(10)
  })
})
