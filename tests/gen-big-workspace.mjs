// Synthetic workspace at real-world scale: 900 presentations (~8 KB each) + a media bin of 1800 items
// (1761 images, 39 videos) whose inline JPEG data-URL thumbnails make media/index.json ~4 MB.
// Usage: node tests/gen-big-workspace.mjs <dir> [--no-thumbs-inline]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

const dir = process.argv[2]
if (!dir) throw new Error('usage: gen-big-workspace.mjs <dir>')
const id = () => randomBytes(8).toString('hex')
for (const d of ['library', 'playlists', 'media', 'docs']) mkdirSync(join(dir, d), { recursive: true })
writeFileSync(join(dir, 'workspace.json'), JSON.stringify({ version: 1, name: 'Big', defaultSize: { width: 1920, height: 1080 }, canvases: [
  { id: 'main', name: 'Main Screen', kind: 'audience', width: 1920, height: 1080, regions: [], color: '#3886CE' },
  { id: 'stage', name: 'Stage Display', kind: 'stage', width: 1920, height: 1080, regions: [], color: '#E6A20F' }] }))
const words = 'grace mercy love light hope praise glory heaven king savior cross river mountain fire spirit holy worthy sing worship'.split(' ')
const line = (n) => Array.from({ length: n }, (_, i) => words[(i * 7 + n * 3) % words.length]).join(' ')
const ids = []
for (let i = 0; i < 900; i++) {
  const pid = id(); ids.push(pid)
  const slides = Array.from({ length: 8 }, (_, s) => ({ id: id(), elements: [{
    id: id(), type: 'text', role: 'lyrics', name: 'Lyrics', frame: { x: 150, y: 100, w: 1620, h: 860 },
    paragraphs: [{ runs: [{ text: `${line(6)} ${i}-${s}\n${line(7)}` }] }], align: 'center', verticalAlign: 'middle', autoFit: true,
    style: { fontFamily: 'Reach Sans', fontSize: 92, fontWeight: 600, color: '#FFFFFF', lineHeight: 1.2 } }] }))
  writeFileSync(join(dir, 'library', `${pid}.reach`), JSON.stringify({ id: pid, title: `Song ${String(i).padStart(3, '0')} ${line(2)}`, kind: 'song',
    size: { width: 1920, height: 1080 }, slides, groups: [], arrangements: [], meta: { category: 'Imported', artist: 'Artist ' + (i % 40) },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, null, 2))
}
writeFileSync(join(dir, 'playlists', 'p1.json'), JSON.stringify({ id: 'p1', name: 'Sunday', updatedAt: new Date().toISOString(), items: ids.slice(0, 5).map((p) => ({ id: id(), type: 'presentation', presentationId: p })) }))
const inline = !process.argv.includes('--no-thumbs-inline')
const jpeg = randomBytes(1400).toString('base64') // ~1.9 KB "thumbnail"
const media = Array.from({ length: 1800 }, (_, i) => ({
  id: id(), kind: i % 46 === 0 ? 'video' : 'image', src: `workspace:Imported/file-${i}.${i % 46 === 0 ? 'mp4' : 'jpg'}`, name: `file-${i}`, folder: `Bin ${i % 12}`,
  behavior: 'background', width: 1920, height: 1080, addedAt: new Date().toISOString(),
  thumbnail: inline ? 'data:image/jpeg;base64,' + (i === 7 ? randomBytes(28000).toString('base64') : jpeg) : undefined }))
writeFileSync(join(dir, 'media', 'index.json'), JSON.stringify(media, null, 2))
console.log('generated', dir)
