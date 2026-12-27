// E2E for the getting-started checklist: off by default, steps tick off as they happen, progress survives a restart,
// the Ready check opens the next day, and it can be dismissed for good.
// Run: npm run build && REACH_PORT=4817 node tests/e2e-getting-started.mjs   (SHOT_DIR=… saves screenshots)
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')

const dir = mkdtempSync(join(tmpdir(), 'reach-gs-'))
const shot = process.env.SHOT_DIR
const check = (ok, msg) => { if (!ok) throw new Error('FAILED: ' + msg); console.log('  ✓', msg) }
const errors = []
async function launch() {
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], env: { ...process.env, REACH_USER_DATA: join(dir, 'user'), REACH_WORKSPACE: join(dir, 'ws'), REACH_PORT: process.env.REACH_PORT ?? '4817', NODE_OPTIONS: '' } })
  // With a screen set up, its window can open before the main one.
  const isMain = (w) => /index\.html/.test(w.url())
  await app.firstWindow()
  let win
  for (let i = 0; i < 100 && !(win = app.windows().find(isMain)); i++) await new Promise((r) => setTimeout(r, 100))
  win.on('pageerror', (e) => errors.push(String(e)))
  await win.waitForSelector('[data-testid="service-item"]', { timeout: 20000 })
  return { app, win, inv: (m, p) => win.evaluate(([m, p]) => window.reachBridge.invoke(m, p), [m, p]), snap: async (n) => { if (shot) { await win.waitForTimeout(400); await win.screenshot({ path: join(shot, n) }) } } }
}
const KEY = 'ui.gettingStarted.record'
const card = '[data-testid=getting-started]'
const done = (id) => `[data-step=${id}][data-done=true]`

let s = await launch()
try {
  check(await s.win.locator(`${card}, [data-testid=gs-chip]`).count() === 0, 'nothing shows while the switch is off')
  await s.win.click('[data-testid=nav-settings]')
  await s.win.locator('label:has([data-testid=gs-flag])').click()
  await s.win.waitForSelector(card)
  await s.win.click('[data-testid=nav-show]')
  check(await s.win.locator(done('home')).count() === 1 && await s.win.locator('[data-done=true]').count() === 1, 'starts with step 1 done')
  check(await s.win.locator('[data-testid=gs-ready]').count() === 0, 'the Ready check waits until tomorrow')
  await s.snap('getting-started-day-1.png')

  await s.win.click('[data-testid=gs-go-song]')
  await s.win.fill('[data-testid=new-song-title]', 'Our Song')
  await s.win.fill('[data-testid=new-song-text]', 'We will sing\nof Your goodness')
  await s.win.click('[data-testid=new-song-create]')
  await s.win.waitForSelector(done('song'))
  await s.inv('outputs.save', { output: { id: 'tv', name: 'Projector', canvasId: 'main', target: { type: 'window' }, enabled: true } })
  await s.win.waitForSelector(done('screen'))
  const own = (await s.inv('library.list')).find((p) => p.title === 'Our Song')
  await s.inv('live.goToSlide', { presentationId: own.id, index: 0 })
  await s.win.waitForSelector(done('onscreen'))
  check((await s.win.textContent('[data-testid=gs-count]')) === '4 of 5', 'adding a song, a screen and showing it each tick off')
  await s.app.close()

  s = await launch()
  await s.win.waitForSelector('[data-testid=gs-chip]:has-text("4 of 5")')
  check(await s.win.locator(card).count() === 0, 'progress survives a restart, and the card opens itself only once a day')
  // Yesterday's record, as if this were the next morning.
  const rec = await s.inv('local.get', { key: KEY })
  const y = new Date(); y.setDate(y.getDate() - 1)
  const day = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`
  await s.inv('local.set', { key: KEY, value: { ...rec, firstDay: day, days: [day], openedOn: day } })
  await s.app.close()

  s = await launch()
  await s.win.waitForSelector(card)
  await s.win.click('[data-testid=gs-ready]')
  await s.win.waitForSelector('[data-testid=gs-lines] li')
  const lines = await s.win.locator('[data-testid=gs-lines]').innerText()
  check(/Projector is ready/.test(lines) && /Sermon/.test(lines), 'the Ready check reports the screen and the empty item')
  await s.snap('getting-started-day-2.png')
  await s.win.click('[data-testid=nav-settings]')
  check(/Used the next day: yes/.test(await s.win.textContent('[data-testid=gs-stats]')), 'the next-day return is recorded')
  await s.win.click('[data-testid=gs-dismiss]')
  await s.win.waitForSelector(card, { state: 'detached' })
  await s.win.click('[data-testid=nav-show]')
  await s.app.close()

  s = await launch()
  await s.win.waitForTimeout(500)
  check(await s.win.locator(`${card}, [data-testid=gs-chip]`).count() === 0, 'stays dismissed after a restart')
  check(!errors.length, 'no page errors' + errors.join('\n'))
  console.log('GETTING STARTED E2E OK')
} finally { await s.app.close().catch(() => {}) }
