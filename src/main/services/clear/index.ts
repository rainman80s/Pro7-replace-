/**
 * Clear groups: named, user-defined "clear" buttons (workspace doc `clearGroups`).
 * Also seeds a default "Clear All" macro and the built-in groups, without touching what's there.
 */
import { clearGroupActions, findClearGroup, seedClearGroups, seedClearMacro, type ClearGroupsDoc } from '@shared/clear-groups'
import { runActionList, uid } from '@shared/control'
import type { ClearGroup } from '@shared/model'
import { api } from '../../core/api'
import { live } from '../../core/live'
import { defineService } from '../../core/service'
import { DocStore, defineAction } from '../macros/lib'
import { macrosDoc } from '../macros'

export const clearGroupsDoc = new DocStore<ClearGroupsDoc>('clearGroups', () => ({ groups: [] }), (d) => ({ ...d, groups: Array.isArray(d?.groups) ? d.groups : [] }))

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export async function runClearGroup(key: { id?: unknown; index?: unknown }): Promise<void> {
  const g = findClearGroup((await clearGroupsDoc.get()).groups, key)
  if (!g) throw new Error(`Clear group not found: ${String(key.id ?? key.index ?? '')}`)
  const timers = live.state.timers.map((t) => t.id)
  await runActionList(clearGroupActions(g, timers), {
    run: (a) => live.runAction({ ...a, delay: undefined }), sleep, macros: () => macrosDoc.current,
    onError: (a, e) => api.emit('ui.notify', { level: 'error', title: `Clear "${g.name}": a step failed`, detail: `${a.type}: ${e instanceof Error ? e.message : String(e)}` })
  })
}

/** Add the built-in groups + "Clear All" macro to this workspace if it hasn't had them yet. */
export async function seedDefaults(): Promise<void> {
  const raw = await clearGroupsDoc.get()
  const g = seedClearGroups(raw.groups.length || raw.seeded ? raw : null)
  const m = seedClearMacro(await macrosDoc.get(), g.doc.seeded)
  if (m.changed) { g.doc.seeded = m.seeded; g.changed = true }
  if (m.macros !== macrosDoc.current) await macrosDoc.set(m.macros)
  if (g.changed) await clearGroupsDoc.set(g.doc)
}

export default defineService({
  name: 'clear-groups',
  order: 35,
  async setup() {
    await seedDefaults()
    defineAction({
      type: 'clear.group', label: 'Run clear group', category: 'Clear', description: 'Run one of your clear groups (Settings → Clear groups).',
      params: [{ key: 'id', label: 'Clear group', kind: 'clearGroup' }]
    }, (p) => runClearGroup(p))
    api.handle('clearGroups.list', async () => (await clearGroupsDoc.get()).groups, 'control')
    api.handle('clearGroups.save', async ({ group }) => {
      const g: ClearGroup = { layers: [], ...group, id: group.id || uid('clr') }
      await clearGroupsDoc.update((d) => {
        const i = d.groups.findIndex((x) => x.id === g.id)
        if (i >= 0) d.groups[i] = g; else d.groups.push(g)
      })
      return g
    })
    api.handle('clearGroups.remove', async ({ id }) => { await clearGroupsDoc.update((d) => { d.groups = d.groups.filter((g) => g.id !== id) }) })
    api.handle('clearGroups.run', ({ id }) => runClearGroup({ id }), 'control')
  }
})
