// Startup timing against a big synthetic workspace.
// Run: node tests/gen-big-workspace.mjs /tmp/ws && npm run build && WS=/tmp/ws xvfb-run -a node tests/perf-startup.mjs
// Prints main-process boot logs, time until the window shows the boot spinner / app UI, and the worst
// main-process event-loop stall seen from the renderer's ping round trips.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')
import { mkdtempSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const base = mkdtempSync(join(tmpdir(), 'reach-perf-'))
const ws = join(base, 'ws')
cpSync(process.env.WS, ws, { recursive: true })
const t0 = Date.now()
const app = await electron.launch({
  executablePath: require('electron'), args: ['.', '--no-sandbox'],
  env: { ...process.env, REACH_USER_DATA: join(base, 'user'), REACH_WORKSPACE: ws, REACH_PORT: process.env.REACH_PORT ?? '4811', NODE_OPTIONS: '' }
})
const logs = []
const onLog = (d) => { for (const l of String(d).split('\n')) if (l.trim()) logs.push(`${String(Date.now() - t0).padStart(6)}ms ${l}`) }
app.process().stdout.on('data', onLog); app.process().stderr.on('data', onLog)
const win = await app.firstWindow()
console.log('window created at', Date.now() - t0, 'ms')
await win.waitForSelector('[data-testid="boot"], #boot, .boot', { timeout: 60000 }).then(() => console.log('boot spinner visible at', Date.now() - t0, 'ms')).catch(() => console.log('no boot spinner selector'))
// Main-process responsiveness: round-trip a trivial call repeatedly while the app loads.
const stall = await win.evaluate(async () => {
  let worst = 0
  for (let i = 0; i < 40; i++) { const s = performance.now(); await window.reachBridge.invoke('workspace.get'); worst = Math.max(worst, performance.now() - s); await new Promise((r) => setTimeout(r, 50)) }
  return worst
})
console.log('worst main round-trip during load:', Math.round(stall), 'ms')
await win.waitForSelector('[data-testid="service-item"]', { timeout: 90000 }).catch(() => console.log('service-item never appeared'))
console.log('app UI ready at', Date.now() - t0, 'ms')
const t1 = Date.now()
const n = await win.evaluate(async () => { const s = performance.now(); const m = await window.reachBridge.invoke('media.list'); const l = await window.reachBridge.invoke('library.list'); return { ms: Math.round(performance.now() - s), media: m.length, lib: l.length, mediaBytes: JSON.stringify(m).length } })
console.log('media.list+library.list', n)
const dom = await win.evaluate(() => document.querySelectorAll('*').length)
console.log('DOM nodes', dom)
console.log(logs.filter((l) => /\[(library|service|reach)\]/.test(l)).join('\n'))
await app.close()
