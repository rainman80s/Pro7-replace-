/**
 * Runs the real main-process core (library, live, workspace, files) against a throw-away folder.
 * Test files must mock electron first:  vi.mock('electron', () => electronMock())
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Presentation } from '../../src/shared/model'

const state = { userData: '' }
export const electronMock = (): Record<string, unknown> => ({
  app: { getPath: () => state.userData, getVersion: () => '0', on: () => undefined },
  ipcMain: { handle: () => undefined, on: () => undefined },
  webContents: { getAllWebContents: () => [] },
  safeStorage: { isEncryptionAvailable: () => false }
})

export function tempDir(prefix = 'reach-core-'): { dir: string; remove(): void } {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  state.userData = join(dir, 'user')
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

/** A song with `n` one-line slides. */
export function song(id: string, n = 3, extra: Partial<Presentation> = {}): Presentation {
  return {
    id, title: `Song ${id}`, kind: 'song', size: { width: 1920, height: 1080 }, groups: [], arrangements: [], meta: {}, createdAt: '', updatedAt: '',
    slides: Array.from({ length: n }, (_, i) => ({ id: `${id}-${i}`, elements: [] })), ...extra
  }
}
