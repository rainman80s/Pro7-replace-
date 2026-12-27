import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { basename, join } from 'node:path'
import { hostname } from 'node:os'
import { api } from './core/api'
import { local } from './core/local'
import { workspace, registerWorkspaceApi } from './core/workspace'
import { library, registerLibraryApi } from './core/library'
import { live, registerLiveApi } from './core/live'
import { server } from './core/server'
import type { Service, ServiceContext } from './core/service'
import { seedIfEmpty } from './core/seed'
import { damagedFiles, writesSettled } from './core/files'

if (process.env.REACH_USER_DATA) app.setPath('userData', process.env.REACH_USER_DATA)
// Outputs must keep animating/playing video when not focused or occluded.
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Never let a stray socket/stream/promise error become Electron's "Uncaught Exception" dialog:
// log it and tell the operator in a toast instead.
let lastNotify = 0
function reportBackgroundError(kind: string, e: unknown): void {
  const msg = e instanceof Error ? `${(e as NodeJS.ErrnoException).code ? `${(e as NodeJS.ErrnoException).code}: ` : ''}${e.message}` : String(e)
  console.error(`[reach] ${kind}:`, e)
  if (Date.now() - lastNotify < 5000) return // a repeating error must not spam toasts
  lastNotify = Date.now()
  try { api.emit('ui.notify', { level: 'warning', title: 'A background task had a problem', detail: msg }) } catch { /* nothing else to do */ }
}
process.on('uncaughtException', (e) => reportBackgroundError('uncaughtException', e))
process.on('unhandledRejection', (e) => reportBackgroundError('unhandledRejection', e))

let mainWindow: BrowserWindow | null = null
const services: Service[] = []

async function loadPage(win: BrowserWindow, page: 'index' | 'output', query: Record<string, string> = {}): Promise<void> {
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev) {
    const qs = new URLSearchParams(query).toString()
    await win.loadURL(`${dev}/${page}.html${qs ? `?${qs}` : ''}`)
  } else {
    await win.loadFile(join(__dirname, `../renderer/${page}.html`), { query })
  }
}

function createMainWindow(): void {
  const bounds = local.get<{ width: number; height: number; x?: number; y?: number }>('mainWindow', { width: 1480, height: 920 })
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: 'Reach Presenter',
    backgroundColor: '#1f1f1f',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false, backgroundThrottling: false }
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('close', () => { if (mainWindow) local.set('mainWindow', mainWindow.getBounds()) })
  mainWindow.on('closed', () => { mainWindow = null; if (process.platform !== 'darwin') app.quit() })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => { void shell.openExternal(url); return { action: 'deny' } })
  void loadPage(mainWindow, 'index')
}

function registerSystemApi(): void {
  api.handle('system.info', () => ({
    version: app.getVersion(), platform: process.platform, hostname: hostname(),
    workspacePath: workspace.root, serverUrls: server.urls(), serverPort: server.port
  }), 'public')
  api.handle('system.openPath', async ({ path }) => { await shell.openPath(path) }, 'local')
  api.handle('system.pickFiles', async ({ title, filters, multi, directory }) => {
    const r = await dialog.showOpenDialog(mainWindow!, {
      title, filters,
      properties: [directory ? 'openDirectory' : 'openFile', ...(multi ? (['multiSelections'] as const) : [])]
    })
    return r.canceled ? [] : r.filePaths
  }, 'local')
  api.handle('system.pickSave', async ({ title, defaultPath, filters }) => {
    const r = await dialog.showSaveDialog(mainWindow!, { title, defaultPath, filters })
    return r.canceled ? null : (r.filePath ?? null)
  }, 'local')
}

async function boot(): Promise<void> {
  const tBoot = Date.now()
  local.init()
  await workspace.init()
  api.bindIpc()
  registerSystemApi()
  registerWorkspaceApi()
  // The built-in server is cheap and the preload needs its address synchronously, so it starts before the window.
  await server.start(join(__dirname, '../renderer'), process.env.ELECTRON_RENDERER_URL)
  ipcMain.on('reach:mediaBase', (e) => { e.returnValue = server.localBase })

  // Show the window (boot spinner) NOW. Everything below used to run before the window existed, so a big
  // workspace meant a frozen, beach-balling app; calls the renderer makes meanwhile wait in api.call until ready.
  if (!process.env.REACH_HEADLESS) createMainWindow()
  console.log(`[reach] window requested after ${Date.now() - tBoot}ms`)
  try {
    const t0 = Date.now()
    await library.init()
    console.log(`[library] init ${Date.now() - t0}ms, ${library.summaries().length} presentations listed`)
    registerLibraryApi()
    registerLiveApi()
    await seedIfEmpty()

    const ctx: ServiceContext = { api, live, library, workspace, local, server, loadPage, mainWindow: () => mainWindow }
    const mods = import.meta.glob<{ default: Service }>('./services/*/index.ts', { eager: true })
    for (const m of Object.values(mods)) if (m.default) services.push(m.default)
    services.sort((a, b) => (a.order ?? 100) - (b.order ?? 100))
    for (const s of services) {
      try {
        await s.setup(ctx)
        console.log(`[service] ${s.name} ready`)
      } catch (e) {
        console.error(`[service] ${s.name} failed to start`, e)
      }
    }
  } finally {
    api.setReady()
  }
  // Something couldn't be read and was set aside: say so once the window is up, with the place to find it.
  setInterval(() => {
    for (const d of damagedFiles.splice(0)) api.emit('ui.notify', { level: 'warning', title: `${basename(d.path)} was damaged`, detail: `Reach carried on without it. The old file is kept at ${d.keptAs}` })
  }, 4000).unref()
  console.log(`[reach] ready after ${Date.now() - tBoot}ms — workspace ${workspace.root} — server ${server.urls().join(', ')} — pin ${server.pin}`)
}

const gotLock = process.env.REACH_USER_DATA ? true : app.requestSingleInstanceLock()
if (!gotLock) app.quit()
else {
  app.on('second-instance', () => { mainWindow?.show(); mainWindow?.focus() })
  void app.whenReady().then(boot)
  app.on('activate', () => { if (!mainWindow && app.isReady()) createMainWindow() })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  // Closing the window sends the editor's last unsaved words; wait for them to reach the disk before going away.
  app.on('will-quit', (e) => {
    e.preventDefault()
    void writesSettled().finally(() => app.exit())
  })
  app.on('before-quit', async () => {
    for (const s of services) await s.dispose?.()
    server.stop()
    workspace.close()
  })
}
