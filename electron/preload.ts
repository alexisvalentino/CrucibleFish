import { contextBridge, ipcRenderer } from 'electron'

// The page gets one function: where the local server is and the token. No Node, no file access.
contextBridge.exposeInMainWorld('simulatecrucible', {
  connection: (): Promise<{ apiUrl: string; token: string; mcpUrl: string }> => ipcRenderer.invoke('connection'),
})
