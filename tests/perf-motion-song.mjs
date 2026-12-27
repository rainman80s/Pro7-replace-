// How long a song with motion backgrounds takes to open in Show, and how fast its first slide goes live.
// Run: npm run build && CLIP=/path/to/loop.mp4 [WARM=1] [DISTINCT=6] [CAP=8000] node tests/perf-motion-song.mjs
// WARM=1 waits for the media bin's thumbnails first (normal use); without it, it's the very first open.
// macOS can make a clip: avconvert --source in.mov --preset Preset1920x1080 --duration 15 --output loop.mov
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, copyFileSync, constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const clip = process.env.CLIP, D = Number(process.env.DISTINCT ?? 6), CAP = Number(process.env.CAP ?? 8000)
const base = mkdtempSync(join(tmpdir(), 'reach-song-')), ws = join(base, 'ws')
for (const d of ['library', 'playlists', 'media/motion', 'docs']) mkdirSync(join(ws, d), { recursive: true })
const ext = clip.split('.').pop()
for (let i = 0; i < D; i++) copyFileSync(clip, join(ws, 'media/motion', `l-${i}.${ext}`), constants.COPYFILE_FICLONE)
const media = Array.from({ length: D }, (_, i) => ({ id: 'v' + i, kind: 'video', src: `workspace:motion/l-${i}.${ext}`, name: 'l-' + i, behavior: 'background', loop: true, addedAt: '2026-01-01' }))
writeFileSync(join(ws, 'media/index.json'), JSON.stringify(media))
const mk = (id, title, bg) => { writeFileSync(join(ws, 'library', id + '.reach'), JSON.stringify({ id, title, kind: 'song', size: { width: 1920, height: 1080 }, groups: [], arrangements: [], meta: {}, createdAt: '2026', updatedAt: '2026', slides: Array.from({ length: 24 }, (_, i) => ({ id: id + i, background: bg ? { type: 'media', fit: 'cover', media: { kind: 'video', src: media[i % D].src } } : undefined, elements: [{ id: 'e' + id + i, type: 'text', role: 'lyrics', frame: { x: 153, y: 108, w: 1612, h: 864 }, paragraphs: [{ runs: [{ text: 'Amazing grace how sweet the sound ' + i }] }], align: 'center', verticalAlign: 'middle', autoFit: true, style: { fontFamily: 'Reach Sans', fontSize: 92, color: '#fff' } }] })) })) }
mk('plain1', 'AAA Plain', false); mk('motion1', 'AAA Motion', true)
writeFileSync(join(ws, 'playlists/p.json'), JSON.stringify({ id: 'p', name: 'S', updatedAt: '2026', items: ['plain1', 'motion1'].map((p) => ({ id: 'i' + p, type: 'presentation', presentationId: p })) }))
const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], env: { ...process.env, REACH_USER_DATA: join(base, 'u'), REACH_WORKSPACE: ws, REACH_PORT: '4844', NODE_OPTIONS: '' } })
const win = await app.firstWindow()
await win.waitForSelector('[data-testid="service-item"]', { timeout: 30000 })
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1480, 920))
if (process.env.WARM) { for (let i = 0; i < 80; i++) { if (await win.evaluate(async () => (await window.reachBridge.invoke('media.list')).every((m) => m.thumbnail))) break; await win.waitForTimeout(200) } }
await win.waitForTimeout(400)
const r = await win.evaluate(async (CAP) => {
  const F = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); const long = []
  new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(e.duration))).observe({ entryTypes: ['longtask'] })
  const a = performance.now(); document.querySelectorAll('[data-testid="service-item"]')[1].click()
  while (!document.querySelector('[data-testid="grid-title"]')?.textContent.includes('Motion') || document.querySelectorAll('[data-testid="slide"]').length !== 24) await F()
  const slides = performance.now() - a
  const vids = () => [...document.querySelectorAll('[data-testid="slide"] video')], imgs = () => [...document.querySelectorAll('[data-testid="slide"] img')]
  const ok = () => vids().length + imgs().length === 24 && vids().every((v) => (v.readyState >= 2 && !v.seeking) || v.error) && imgs().every((i) => i.complete && i.naturalWidth)
  await F(); while (!ok() && performance.now() - a < CAP) await F()
  const painted = performance.now() - a; const first = imgs().map((i) => i.currentSrc.slice(0, 5) + (i.currentSrc.includes('.thumbs') ? 'thumb' : ''))
  const live = []; for (let i = 0; i < 8; i++) { const el = document.querySelectorAll('[data-testid="slide"]')[i]; const b = performance.now(); el.click(); while (!el.classList.contains('live') && performance.now() - b < 3000) await F(); live.push(Math.round(performance.now() - b)); await new Promise((r) => setTimeout(r, 60)) }
  return { slides_ms: Math.round(slides), painted_ms: ok() ? Math.round(painted) : `>${CAP}`, kinds: [...new Set(first)], videos: vids().length, ready: vids().filter((v) => v.readyState >= 2).length, errors: vids().filter((v) => v.error).length, imgs: imgs().length, dim: vids()[0] ? [vids()[0].videoWidth, vids()[0].videoHeight] : null, blocked_ms: Math.round(long.reduce((x, y) => x + y, 0)), golive_ms: live }
}, CAP)
const m = await app.evaluate(({ app }) => app.getAppMetrics().reduce((n, x) => n + x.memory.workingSetSize / 1024, 0))
console.log(JSON.stringify({ mode: process.env.WARM ? 'warm' : 'first-open', clip: clip.split('/').pop(), distinct: D, thumbs: await win.evaluate(async () => (await window.reachBridge.invoke('media.list')).filter((x) => x.thumbnail).length), ...r, totalMB: Math.round(m) }))
if (process.env.SHOT) await win.screenshot({ path: process.env.SHOT })
app.process().kill('SIGKILL'); await new Promise((r) => setTimeout(r, 300)); rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); process.exit(0)
