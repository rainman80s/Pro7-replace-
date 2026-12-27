// Runs the end-to-end scripts, several at a time, each on its own port with its own temp folders.
//   npm run build && npm run test:e2e              all of them, 3 at a time
//   npm run test:e2e -- show editor                only scripts whose name contains a word
//   SHARD=1/3 JOBS=2 npm run test:e2e              one third of them (CI splits the work this way)
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const only = process.argv.slice(2)
const [shard, shards] = (process.env.SHARD ?? '1/1').split('/').map(Number)
const jobs = Number(process.env.JOBS ?? 3)
const limit = Number(process.env.LIMIT_S ?? 150) * 1000

// Longest first, so the last script to finish isn't a long one that started late. Unlisted scripts go in the middle.
const SLOW = ['integrations', 'displays', 'editor', 'show', 'arrange', 'decklink']
const rank = (f) => { const i = SLOW.findIndex((s) => f.includes(s)); return i < 0 ? SLOW.length : i }
const all = ['smoke.mjs', ...readdirSync(join(root, 'tests')).filter((f) => /^e2e-.*\.mjs$/.test(f))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
const files = all.filter((f) => !only.length || only.some((o) => f.includes(o))).filter((_, i) => i % shards === shard - 1)
if (!files.length) { console.error('No end-to-end scripts match.'); process.exit(1) }

let port = Number(process.env.E2E_BASE_PORT ?? 5100)
let failed = 0
const run = (f) => new Promise((done) => {
  const t0 = Date.now()
  port += 10
  let out = ''
  const child = spawn(process.execPath, ['tests/' + f], { cwd: root, env: { ...process.env, REACH_PORT: String(port) }, detached: true })
  const stop = () => { try { process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ } }
  child.stdout.on('data', (d) => (out += d))
  child.stderr.on('data', (d) => (out += d))
  const timer = setTimeout(() => { out += `\nStopped after ${limit / 1000} s.`; stop() }, limit)
  child.on('exit', (code) => {
    clearTimeout(timer)
    stop()
    const s = ((Date.now() - t0) / 1000).toFixed(1).padStart(5)
    console.log(`${code === 0 ? 'pass' : 'FAIL'} ${s}s  ${f}`)
    if (code !== 0) { failed++; console.log(out.replace(/^/gm, '    ')) }
    done()
  })
})
const started = Date.now()
const queue = [...files]
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await run(queue.shift()) }))
console.log(`${files.length - failed} of ${files.length} passed in ${((Date.now() - started) / 1000).toFixed(1)} s`)
process.exit(failed ? 1 : 0)
