const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Create a new PTY process, returns ptyId
  createPty: (opts) => ipcRenderer.invoke('pty:create', opts),

  // Write data to a PTY
  writePty: (ptyId, data) => ipcRenderer.send('pty:write', { ptyId, data }),

  // Resize a PTY
  resizePty: (ptyId, cols, rows) => ipcRenderer.send('pty:resize', { ptyId, cols, rows }),

  // Kill a PTY
  killPty: (ptyId) => ipcRenderer.send('pty:kill', { ptyId }),

  // Get CWD of a PTY's shell process
  getCwd: (ptyId) => ipcRenderer.invoke('pty:getCwd', { ptyId }),

  // Read directory contents
  readDir: (dirPath) => ipcRenderer.invoke('fs:readdir', { dirPath }),

  // Read file contents (text)
  readFile: (filePath) => ipcRenderer.invoke('fs:readFile', { filePath }),

  // File operations
  copyItem: (src, dst) => ipcRenderer.invoke('fs:copyItem', { src, dst }),
  moveItem: (src, dst) => ipcRenderer.invoke('fs:moveItem', { src, dst }),
  deleteItem: (itemPath) => ipcRenderer.invoke('fs:deleteItem', { itemPath }),

  // App memory usage
  getMemory: () => ipcRenderer.invoke('app:memory'),

  // OS notification
  showNotification: (title, body) => ipcRenderer.send('notification:show', { title, body }),

  // Open file with default OS app
  openFile: (filePath) => ipcRenderer.invoke('shell:open', { filePath }),

  // Persist/restore state
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),

  // Path / env helpers (handled in main process)
  pathJoin: (...parts) => ipcRenderer.invoke('path:join', parts),
  pathDirname: (p) => ipcRenderer.invoke('path:dirname', p),
  getHomeDir: () => ipcRenderer.invoke('path:homedir'),

  // Listen for PTY CWD changes (from shell OSC 7 integration)
  onPtyCwd: (callback) => {
    const handler = (event, payload) => callback(payload);
    ipcRenderer.on('pty:cwd', handler);
    return () => ipcRenderer.removeListener('pty:cwd', handler);
  },

  // Listen for PTY data
  onPtyData: (callback) => {
    const handler = (event, payload) => callback(payload);
    ipcRenderer.on('pty:data', handler);
    return () => ipcRenderer.removeListener('pty:data', handler);
  },

  // Listen for PTY exit
  onPtyExit: (callback) => {
    const handler = (event, payload) => callback(payload);
    ipcRenderer.on('pty:exit', handler);
    return () => ipcRenderer.removeListener('pty:exit', handler);
  },
});
