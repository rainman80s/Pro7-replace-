// E2E for screen arrangement and the lyrics look on a stacked LED (Displays → Arrangement, Edit, Show).
// Run: npm run build && REACH_PORT=4806 node tests/e2e-arrange.mjs   (Linux: xvfb-run -a; SHOT_DIR=… saves screenshots)
//
// Starts from the church's imported setup with the LED upside down (wall on top, lyric strip below, on DeckLink Duo
// ports 1 and 3 — simulated with REACH_FAKE_DECKLINK), then: swap the screens, drag one, make a "Lyrics" look,
// and check a 1080 song goes live with the words on the strip and the background media on the wall only.
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')

const dir = mkdtempSync(join(tmpdir(), 'reach-e2e-arrange-'))
const shot = process.env.SHOT_DIR
const fake = [{ id: 1, label: 'Built-in Retina Display', bounds: { x: 0, y: 0, width: 1512, height: 982 }, scaleFactor: 2, internal: true, primary: true }]
const env = { ...process.env, REACH_USER_DATA: join(dir, 'user'), REACH_WORKSPACE: join(dir, 'ws'), REACH_PORT: process.env.REACH_PORT ?? '4806', REACH_FAKE_DISPLAYS: JSON.stringify(fake), REACH_FAKE_DECKLINK: '1', REACH_NO_MDNS: '1', NODE_OPTIONS: '' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let step = ''
const check = (cond, msg) => { if (!cond) throw new Error(`[${step}] ${msg}`); console.log('  ✓', msg) }

const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], env })
const logs = []
app.process().stdout.on('data', (d) => logs.push(String(d)))
app.process().stderr.on('data', (d) => logs.push(String(d)))
try {
  const win = await app.firstWindow()
  await win.setViewportSize({ width: 1480, height: 900 })
  const errors = []
  win.on('pageerror', (e) => errors.push(String(e)))
  const inv = (m, p) => win.evaluate(([m, p]) => window.reachBridge.invoke(m, p), [m, p])
  const until = async (fn, msg, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await sleep(150) } throw new Error(`[${step}] timed out: ${msg}`) }
  const snap = async (name) => { if (shot) await win.screenshot({ path: join(shot, `arrange-${name}.png`) }) }
  const front = async () => (await inv('workspace.get')).canvases.find((c) => c.id === 'front')
  const rect = async (id) => (await front()).regions.find((r) => r.id === id).rect
  await win.waitForSelector('[data-testid="service-item"]', { timeout: 20000 })

  step = 'imported setup (upside down)'
  const ports = await inv('decklink.devices')
  const duo = (n) => ports.find((p) => p.displayName === `DeckLink Duo (${n})`)
  check(!!duo(1) && !!duo(3), 'simulated DeckLink Duo 2 ports found')
  const ws = await inv('workspace.get')
  await inv('workspace.update', { canvases: [...ws.canvases, { id: 'front', name: 'Front LED', kind: 'audience', width: 1920, height: 1200, color: '#E6A20F', regions: [
    { id: 'wall', name: 'LED Wall', rect: { x: 0, y: 0, w: 1920, h: 880 } },
    { id: 'lyrics', name: 'LED Lyrics', rect: { x: 0, y: 880, w: 1920, h: 320 } }
  ] }] })
  await inv('outputs.save', { output: { id: 'o-wall', name: 'LED Wall', canvasId: 'front', regionId: 'wall', target: { type: 'decklink', device: duo(1).key, mode: 'Hp29', keying: 'none' }, enabled: true, placement: { x: 0, y: 0, w: 1920, h: 880 } } })
  await inv('outputs.save', { output: { id: 'o-lyr', name: 'LED Lyrics', canvasId: 'front', regionId: 'lyrics', target: { type: 'decklink', device: duo(3).key, mode: 'Hp29', keying: 'none' }, enabled: true, placement: { x: 0, y: 0, w: 1920, h: 320 } } })

  step = 'arrangement view'
  await win.click('.nav-item:has-text("Displays")')
  await win.click('[data-page="screens"]')
  await win.click('[data-screen="front:"]')
  await win.waitForSelector('[data-arrangement="front"]')
  check(await win.locator('[data-arrangement="front"] [data-arr-screen]').count() === 2, 'Front LED shows its two screens')
  check((await win.locator('[data-arr-screen="LED Wall"]').innerText()).includes('DeckLink Duo (1)'), 'each screen says which output feeds it')
  await snap('1-upside-down')

  step = 'swap top / bottom'
  await win.click('[data-arr-swap]')
  await until(async () => (await rect('lyrics')).y === 0, 'lyrics on top')
  check((await rect('wall')).y === 320, 'the wall moves under the 320px strip; canvas stays 1920×1200')
  check((await front()).height === 1200, 'canvas height unchanged')
  check((await inv('outputs.list')).find((o) => o.id === 'o-lyr').regionId === 'lyrics', 'outputs stay with their screen')
  await sleep(300)
  await snap('2-lyrics-on-top')

  step = 'drag a screen'
  // Drag the strip down below the wall (it snaps flush), then back on top with the swap button.
  const strip = win.locator('[data-arr-screen="LED Lyrics"]')
  const wallBox = await win.locator('[data-arr-screen="LED Wall"]').boundingBox()
  const sb = await strip.boundingBox()
  await win.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
  await win.mouse.down()
  await win.mouse.move(sb.x + sb.width / 2 + 3, wallBox.y + wallBox.height + sb.height / 2 + 4, { steps: 12 })
  await win.mouse.up()
  await until(async () => (await rect('lyrics')).y === 880, 'strip dropped under the wall')
  check((await rect('lyrics')).x === 0 && (await rect('wall')).y === 0, 'dragged screen snapped flush and aligned')
  // Dropping it on top of the wall is refused.
  const sb2 = await strip.boundingBox()
  await win.mouse.move(sb2.x + sb2.width / 2, sb2.y + sb2.height / 2)
  await win.mouse.down()
  await win.mouse.move(sb2.x + sb2.width / 2, wallBox.y + wallBox.height / 2, { steps: 8 })
  await win.mouse.up()
  await sleep(400)
  check((await rect('lyrics')).y === 880, 'a screen can’t be dropped over another')
  await win.click('[data-arr-swap]')
  await until(async () => (await rect('lyrics')).y === 0, 'back on top')
  check(true, 'swapped back: lyrics strip on top')

  step = 'screen size pushes neighbours'
  await win.locator('[data-arr-screen="LED Lyrics"]').click()
  await win.waitForSelector('[data-screen-editor="front:lyrics"]')
  const h = win.locator('[aria-label="Screen height"]')
  await h.fill('380')
  await h.press('Enter')
  await until(async () => (await rect('wall')).y === 380, 'wall pushed down')
  check((await front()).height === 1260, 'taller strip: canvas grows to 1260, wall moved down, no overlap')
  await h.fill('320')
  await h.press('Enter')
  await until(async () => (await rect('wall')).y === 320, 'back to 320')

  step = 'lyrics look'
  await win.click('[data-arr-lyrics]')
  check(await win.locator('[data-lyrics-region]').inputValue() === 'lyrics', 'lyrics default to the strip')
  check(await win.locator('[data-media-region]').inputValue() === 'wall', 'media defaults to the wall')
  await snap('3-lyrics-look-dialog')
  await win.click('[data-lyrics-create-edit]')
  await win.waitForSelector('[data-testid="media-region-hint"]', { timeout: 10000 })
  const looks = (await inv('workspace.get')).looks
  const look = looks.find((l) => l.name === 'Lyrics')
  check(!!look && !!look.themes?.front, '“Lyrics” look created with a theme for Front LED')
  const themes = await inv('workspace.readDoc', { name: 'themes' })
  const theme = themes.find((t) => t.id === look.themes.front)
  check(theme.templates[0].slide.variants.front.mediaRegionId === 'wall', 'theme keeps media on the wall')
  check(await win.locator('[data-testid="media-region"]').inputValue() === 'wall', 'Edit shows “Media on: LED Wall” for the theme’s Front LED layout')
  check(await win.locator('[data-testid="ctab-arrangement"]').count() >= 1, 'Front LED tab shows a picture of its screens')
  await snap('4-theme-in-edit')

  step = 'song goes live under the look'
  await inv('looks.set', { id: look.id })
  const songs = await inv('library.list')
  const song = await inv('library.get', { id: songs.find((s) => s.kind === 'song' || /grace/i.test(s.title)).id })
  await inv('live.goToSlide', { presentationId: song.id, slideId: song.slides[0].id })
  await inv('live.setMedia', { layer: 'background', media: { kind: 'image', src: 'https://example.invalid/bg.jpg', name: 'Motion loop' } })
  await win.click('.nav-item:has-text("Show")')
  const preview = win.locator('[data-testid="live-preview"]:has([data-canvas="front"])').first()
  await preview.waitFor({ timeout: 10000 })
  const bg = await preview.locator('[data-layer="background"]').evaluate((el) => ({ top: el.style.top, height: el.style.height }))
  check(bg.top.startsWith('26.66') && bg.height.startsWith('73.33'), `background media only on the wall (top ${bg.top}, height ${bg.height})`)
  const textTop = await preview.locator('[data-layer="slide"]').evaluate((el) => {
    const host = el.getBoundingClientRect()
    const t = [...el.querySelectorAll('*')].find((n) => n.children.length === 0 && n.textContent?.trim())
    const r = t.getBoundingClientRect()
    return (r.bottom - host.top) / host.height
  })
  check(textTop <= 320 / 1200 + 0.01, `lyrics sit in the top strip (bottom at ${(textTop * 100).toFixed(1)}% of the canvas)`)
  await snap('5-show-live')

  step = 'look off: media everywhere again'
  await inv('looks.set', { id: null })
  await until(async () => (await preview.locator('[data-layer="background"]').evaluate((el) => el.style.inset || el.style.top)) !== bg.top, 'media full canvas')
  check(true, 'without the look, media fills the whole LED again')

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
  console.log('E2E ARRANGE OK')
} catch (e) {
  console.error(e)
  console.error(logs.slice(-30).join(''))
  process.exitCode = 1
} finally {
  // Simulated SDI outputs can keep Electron from quitting on macOS: don't let that hang the run.
  await Promise.race([app.close(), sleep(5000)])
  try { app.process().kill('SIGKILL') } catch { /* already gone */ }
}
