/**
 * Looks + stage layout switching: the "Set look" and "Set stage layout" slide/macro actions, and the RPC the
 * Show screen's pickers use. Looks live in the workspace config (shared/looks.ts has the pure logic).
 */
import type { ID, Look, StageLayout } from '@shared/model'
import { allStageLayouts } from '@shared/editor-stagelayouts'
import { activeLook, lookById } from '@shared/looks'
import { defineService } from '../../core/service'
import { api } from '../../core/api'
import { workspace } from '../../core/workspace'
import { P, defineAction, pick } from '../macros/lib'

export async function setActiveLook(ref: { id?: unknown; name?: unknown } | null): Promise<Look | null> {
  const looks = workspace.config.looks ?? []
  if (!ref || (ref.id === null || ref.id === '' || ref.id === undefined) && !ref.name) {
    await workspace.update({ activeLookId: null })
    return null
  }
  const key = String(ref.id ?? ref.name)
  const look = lookById(looks, key) ?? looks.find((l) => l.name.toLowerCase() === key.toLowerCase())
  if (!look) throw new Error(`There is no look called "${key}"`)
  await workspace.update({ activeLookId: look.id })
  return look
}

export async function setStageLayout(canvasId: ID | undefined, layoutId: ID | undefined): Promise<void> {
  const layouts = allStageLayouts(await workspace.readDoc<StageLayout[] | null>('stageLayouts', null))
  const layout = pick(layouts, { id: layoutId })
  if (!layout) throw new Error('Choose a stage layout')
  const stages = workspace.config.canvases.filter((c) => c.kind === 'stage')
  // No screen chosen = every stage screen.
  const targets = canvasId ? stages.filter((c) => c.id === canvasId || c.name.toLowerCase() === String(canvasId).toLowerCase()) : stages
  if (!targets.length) throw new Error('There is no stage screen to change')
  await workspace.update({ canvases: workspace.config.canvases.map((c) => (targets.some((t) => t.id === c.id) ? { ...c, stageLayoutId: layout.id } : c)) })
}

export default defineService({
  name: 'looks',
  order: 31,
  setup() {
    defineAction({
      type: 'look.set', label: 'Set look', category: 'Stage', description: 'Switch the audience screens to a saved look (which screens are on and what each shows).',
      params: [{ key: 'lookId', label: 'Look', kind: 'look', optional: true, hint: 'Leave empty to go back to the normal setup' }]
    }, async (p) => { await setActiveLook(p.lookId ? { id: p.lookId } : null) })

    defineAction({
      type: 'stage.layout', label: 'Set stage layout', category: 'Stage', description: 'Choose which layout a stage screen shows.',
      params: [
        { key: 'canvasId', label: 'Stage screen', kind: 'stageScreen', optional: true, hint: 'Empty = every stage screen' },
        { key: 'layoutId', label: 'Layout', kind: 'stageLayout' }
      ]
    }, (p) => setStageLayout(p.canvasId ? String(p.canvasId) : undefined, p.layoutId ? String(p.layoutId) : undefined))

    api.handle('looks.set', async ({ id }) => { await setActiveLook(id ? { id } : null); return activeLook(workspace.config)?.id ?? null }, 'control')
    api.handle('stage.setLayout', async ({ canvasId, layoutId }) => { await setStageLayout(canvasId, layoutId) }, 'control')
  }
})

declare module '@shared/api' {
  interface ApiMethods {
    /** Activate a look (null = none: screens as configured). */
    'looks.set': { req: { id: ID | null }; res: ID | null }
    /** Pick the layout a stage screen shows (no canvasId = all stage screens). */
    'stage.setLayout': { req: { canvasId?: ID; layoutId: ID }; res: void }
  }
}
