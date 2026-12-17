// Clear groups + exit actions end-to-end. Run: xvfb-run -a node tests/e2e-clear-cues.mjs  (SHOT_DIR=dir saves a screenshot)
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'reach-clr-'))
const app = await electron.launch({
  executablePath: require('electron'), args: ['.', '--no-sandbox'],
  env: { ...process.env, REACH_USER_DATA: join(dir, 'user'), REACH_WORKSPACE: join(dir, 'ws'), REACH_PORT: process.env.REACH_PORT ?? '4811', NODE_OPTIONS: '' }
})
const check = (c, m) => { if (!c) throw new Error('FAILED: ' + m) }
try {
  const win = await app.firstWindow()
  const rpc = (m, p) => win.evaluate(([m, p]) => window.reachBridge.invoke(m, p), [m, p])
  await win.waitForSelector('[data-testid="service-item"]', { timeout: 20000 })
  await win.click('[data-testid="service-item"]:has-text("Amazing Grace")')
  await win.waitForSelector('[data-testid="slide"]')

  const groups = await rpc('clearGroups.list')
  check(groups.some((g) => g.name === 'CLEAR ALL') && groups.some((g) => g.name === 'Clear to logo'), 'default clear groups seeded')
  check((await rpc('macros.list')).some((m) => m.name === 'Clear All'), 'default Clear All macro seeded')

  // Exit actions: slide 0 sets the stage message when left; presentation end sets a different one when cleared.
  const pres = (await rpc('library.list')).find((p) => p.title === 'Amazing Grace')
  const p = await rpc('library.get', { id: pres.id })
  p.slides[0].exitActions = [{ id: 'x1', type: 'stage.message', params: { text: 'left slide 1' } }]
  p.endActions = [{ id: 'x2', type: 'stage.message', params: { text: 'presentation ended' } }]
  await rpc('library.save', { presentation: p })
  await rpc('live.goToSlide', { presentationId: p.id, index: 0 })
  await rpc('live.goToSlide', { presentationId: p.id, index: 1 })
  await win.waitForFunction(async () => (await window.reachBridge.invoke('live.get')).stageMessage === 'left slide 1', null, { timeout: 5000 })
  await rpc('live.clear', { layer: 'slide' })
  await win.waitForFunction(async () => (await window.reachBridge.invoke('live.get')).stageMessage === 'presentation ended', null, { timeout: 5000 })

  // Clear group button.
  await win.locator('[data-testid="slide"]').first().click()
  await win.waitForSelector('[data-testid="clear-group-clear-to-logo"]')
  if (process.env.SHOT_DIR) await win.screenshot({ path: join(process.env.SHOT_DIR, 'show-clear-groups.png') })
  await win.click('[data-testid="clear-group-clear-to-logo"]')
  await win.waitForFunction(async () => { const l = await window.reachBridge.invoke('live.get'); return !l.slide && l.logo }, null, { timeout: 5000 })
  console.log('CLEAR/CUES E2E OK')
} finally { await app.close() }
