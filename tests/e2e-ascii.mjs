// e2e: ASCII background generator — open the studio, save, play it on an output window.
// Run: xvfb-run -a node tests/e2e-ascii.mjs   (after `npm run build`). SHOT_DIR for screenshots.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = mkdtempSync(join(tmpdir(), 'reach-ascii-'))
const shot = process.env.SHOT_DIR
const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'],
  env: { ...process.env, REACH_USER_DATA: join(dir, 'user'), REACH_WORKSPACE: join(dir, 'ws'), REACH_PORT: process.env.REACH_PORT ?? '4793', NODE_OPTIONS: '' } })
try {
  const win = await app.firstWindow()
  const errors = []
  win.on('pageerror', (e) => errors.push(String(e)))
  await win.waitForSelector('[data-testid="service-item"]', { timeout: 20000 })
  await win.click('[data-testid="nav-media"]')
  await win.click('[data-testid="media-ascii-new"]')
  await win.waitForSelector('[data-testid="ascii-studio"]')
  if (shot) await win.waitForTimeout(800) // let the picture settle
  if (shot) await win.screenshot({ path: join(shot, 'ascii-studio.png') })
  await win.click('[data-testid="ascii-save"]')
  await win.waitForSelector('[data-testid="media-item"]')
  const list = await win.evaluate(() => window.reachBridge.invoke('media.list'))
  if (!list[0]?.generator) throw new Error('not saved as generated: ' + JSON.stringify(list))
  await win.dblclick('[data-testid="media-item"]')
  await win.waitForFunction(async () => !!(await window.reachBridge.invoke('live.get')).background?.media.generator)
  await win.evaluate(() => window.reachBridge.invoke('outputs.save', { output: { id: 'a', name: 'A', canvasId: 'main', target: { type: 'window' }, enabled: true } }))
  const out = await app.waitForEvent('window')
  await out.waitForSelector('canvas[data-ascii-bg]', { timeout: 15000 })
  if (shot) await out.waitForTimeout(800) // let the picture settle
  if (shot) { await out.screenshot({ path: join(shot, 'ascii-output.png') }); await win.screenshot({ path: join(shot, 'ascii-media.png') }) }
  if (errors.length) throw new Error('page errors: ' + errors.join('\n'))
  console.log('ascii e2e ok')
} finally { await app.close() }
