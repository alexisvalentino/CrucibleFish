// Electron main process. Starts the local server (MCP + UI API), then opens the window.
// The window gets the port and token through the preload script, never through the page URL.
import { app, BrowserWindow, shell, ipcMain, Menu } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { startAppServer, type AppServer } from '../src/server/app-server'

const ROOT = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..')
// Unpackaged (npm run electron): keep data in <project>/data so scripts/sc.mjs and the seed find the same files.
const DATA = process.env.SIMULATECRUCIBLE_DATA ?? (app.isPackaged ? path.join(app.getPath('userData'), 'data') : path.join(ROOT, 'data'))
const REFERENCE = path.join(ROOT, 'data', 'reference', 'cases.json')
const PORT = Number(process.env.SIMULATECRUCIBLE_PORT ?? 47321)

let server: AppServer | null = null
let win: BrowserWindow | null = null

/** Writes where the app is listening, so the Harness bundle and you can find the endpoint and token. */
function writeConnection(s: AppServer) {
  const f = path.join(DATA, 'connection.json')
  fs.mkdirSync(DATA, { recursive: true })
  fs.writeFileSync(f, JSON.stringify({ mcpUrl: `${s.url}/mcp`, apiUrl: `${s.url}/api`, token: s.token, pid: process.pid, startedAt: new Date().toISOString() }, null, 2), { mode: 0o600 })
}

async function createWindow() {
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    icon: path.join(ROOT, 'dist-ui', 'favicon.svg'),
    width: 1440, height: 920, minWidth: 980, minHeight: 640, backgroundColor: '#ffffff', title: 'Crucible Fish', autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  win.once('ready-to-show', () => win?.show())
  // Links in the UI open in the system browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://') && !url.startsWith('http://127.0.0.1')) e.preventDefault() })
  const dev = process.env.SIMULATECRUCIBLE_DEV_URL
  if (dev) await win.loadURL(dev)
  else await win.loadFile(path.join(ROOT, 'dist-ui', 'index.html'), { hash: process.env.SIMULATECRUCIBLE_TAB })
}

const single = app.requestSingleInstanceLock()
if (!single) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(async () => {
    server = await startAppServer({ dataDir: DATA, referenceFile: REFERENCE, port: PORT })
    writeConnection(server)
    ipcMain.handle('connection', () => ({ apiUrl: `${server!.url}/api`, token: server!.token, mcpUrl: `${server!.url}/mcp` }))
    await createWindow()
    if (process.env.SIMULATECRUCIBLE_SHOT) {
      // Test hook: wait, save a screenshot of the window, quit.
      const out = process.env.SIMULATECRUCIBLE_SHOT
      setTimeout(async () => {
        const img = await win!.webContents.capturePage()
        fs.writeFileSync(out, img.toPNG())
        app.quit()
      }, Number(process.env.SIMULATECRUCIBLE_SHOT_DELAY ?? 4000))
    }
  })
  app.on('window-all-closed', async () => { await server?.close(); app.quit() })
}

