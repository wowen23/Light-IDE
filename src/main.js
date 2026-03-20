const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('node:path');
const pty = require('node-pty');
const os = require('os');
const { execFile } = require('child_process');
const fs = require('fs').promises;

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

// Map of ptyId -> pty process
const ptyProcesses = new Map();
let ptyCounter = 0;
let mainWindow = null;

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 600,
    minHeight: 400,
    backgroundColor: '#1a1a1a',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);

  // Remove default menu
  Menu.setApplicationMenu(null);

  mainWindow.on('closed', () => {
    // Kill all pty processes when the window is closed
    for (const [id, ptyProcess] of ptyProcesses.entries()) {
      try {
        ptyProcess.kill();
      } catch (e) {
        // ignore
      }
      ptyProcesses.delete(id);
    }
    mainWindow = null;
  });
};

// IPC: Create a new PTY
ipcMain.handle('pty:create', (event, { cols, rows, cwd }) => {
  const shell = process.env.SHELL || (os.platform() === 'win32' ? 'cmd.exe' : 'bash');
  const ptyId = ++ptyCounter;

  // Use restored cwd if provided and valid, otherwise ~/Documents/Code, otherwise ~
  const defaultCwd = path.join(os.homedir(), 'Documents', 'Code');
  let startCwd = os.homedir();
  for (const candidate of [cwd, defaultCwd]) {
    if (!candidate) continue;
    try { require('fs').statSync(candidate); startCwd = candidate; break; } catch (e) {}
  }

  const ptyProcess = pty.spawn(shell, [], {
    name: 'xterm-256color',
    cols: cols || 80,
    rows: rows || 24,
    cwd: startCwd,
    env: {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    },
  });

  ptyProcesses.set(ptyId, ptyProcess);

  ptyProcess.onData((data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pty:data', { ptyId, data });
    }
  });

  ptyProcess.onExit(({ exitCode }) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pty:exit', { ptyId, exitCode });
    }
    ptyProcesses.delete(ptyId);
  });

  return ptyId;
});

// IPC: Write data to PTY
ipcMain.on('pty:write', (event, { ptyId, data }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (ptyProcess) {
    ptyProcess.write(data);
  }
});

// IPC: Resize PTY
ipcMain.on('pty:resize', (event, { ptyId, cols, rows }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (ptyProcess) {
    try {
      ptyProcess.resize(cols, rows);
    } catch (e) {
      // ignore resize errors
    }
  }
});

// IPC: Kill PTY
ipcMain.on('pty:kill', (event, { ptyId }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (ptyProcess) {
    try {
      ptyProcess.kill();
    } catch (e) {
      // ignore
    }
    ptyProcesses.delete(ptyId);
  }
});

// IPC: Persist/restore app state
ipcMain.handle('state:load', async () => {
  try {
    const statePath = path.join(app.getPath('userData'), 'ide-state.json');
    const data = await fs.readFile(statePath, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    return null;
  }
});

ipcMain.handle('state:save', async (event, state) => {
  try {
    const statePath = path.join(app.getPath('userData'), 'ide-state.json');
    await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf8');
  } catch (e) {
    console.error('Failed to save state:', e);
  }
});

// IPC: Path/env helpers for renderer
ipcMain.handle('path:join', (event, parts) => path.join(...parts));
ipcMain.handle('path:dirname', (event, p) => path.dirname(p));
ipcMain.handle('path:homedir', () => os.homedir());

// IPC: Get CWD of PTY's shell process
ipcMain.handle('pty:getCwd', (event, { ptyId }) => {
  return new Promise((resolve) => {
    const ptyProcess = ptyProcesses.get(ptyId);
    if (!ptyProcess) { resolve(os.homedir()); return; }
    if (os.platform() === 'win32') { resolve(os.homedir()); return; }
    execFile('lsof', ['-a', '-d', 'cwd', '-p', String(ptyProcess.pid), '-Fn'], { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) { resolve(os.homedir()); return; }
      const line = stdout.split('\n').find(l => l.startsWith('n'));
      resolve(line ? line.slice(1) : os.homedir());
    });
  });
});

// IPC: Read directory contents
ipcMain.handle('fs:readdir', async (event, { dirPath }) => {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const result = await Promise.all(entries.map(async (entry) => {
      let isDir = entry.isDirectory();
      if (entry.isSymbolicLink()) {
        try {
          const stat = await fs.stat(path.join(dirPath, entry.name));
          isDir = stat.isDirectory();
        } catch (e) { isDir = false; }
      }
      return { name: entry.name, isDir };
    }));
    return result.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  } catch (e) {
    return [];
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
