const { app, BrowserWindow, ipcMain, Menu, Notification, shell } = require('electron');
const path = require('node:path');
const pty = require('node-pty');
const os = require('os');
const fs = require('fs').promises;
const fsSync = require('fs');

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

// Map of ptyId -> pty process
const ptyProcesses = new Map();
let ptyCounter = 0;
let mainWindow = null;

// ── Shell integration ─────────────────────────────────────────────────────────

const SHELL_RC_DIR = path.join(os.tmpdir(), 'terminal-ide-shell');

// Detect the user's preferred shell (falls back to platform default)
function getDefaultShell() {
  if (process.platform === 'win32') return 'powershell.exe';
  return process.env.SHELL || '/bin/bash';
}

// Write OSC 7 shell integration rc files so the FileBrowser tracks CWD
async function setupShellIntegration() {
  await fs.mkdir(SHELL_RC_DIR, { recursive: true });

  await fs.writeFile(path.join(SHELL_RC_DIR, '.bashrc'), [
    '[ -f ~/.bashrc ] && source ~/.bashrc',
    '_ide_report_cwd() { printf "\\033]7;file://%s%s\\007" "$HOSTNAME" "$PWD"; }',
    'PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND; }_ide_report_cwd"',
    '_ide_report_cwd',
  ].join('\n'));

  await fs.writeFile(path.join(SHELL_RC_DIR, '.zshenv'),
    '[ -f "$HOME/.zshenv" ] && ZDOTDIR="$HOME" source "$HOME/.zshenv"\n'
  );

  await fs.writeFile(path.join(SHELL_RC_DIR, '.zshrc'), [
    '[ -f "$HOME/.zshrc" ] && source "$HOME/.zshrc"',
    '_ide_report_cwd() { printf "\\033]7;file://%s%s\\007" "${HOST:-$HOSTNAME}" "$PWD"; }',
    'autoload -Uz add-zsh-hook 2>/dev/null',
    'add-zsh-hook precmd _ide_report_cwd 2>/dev/null',
    '_ide_report_cwd',
  ].join('\n'));
}

// ── Window ───────────────────────────────────────────────────────────────────

// Set dock icon (macOS dev mode — packager uses forge.config.js icon field)
if (process.platform === 'darwin' && app.dock) {
  const { nativeImage } = require('electron');
  const iconPath = path.join(app.getAppPath(), 'assets', 'icon.png');
  app.dock.setIcon(nativeImage.createFromPath(iconPath));
}

const createWindow = () => {
  const titleBarStyle = process.platform === 'darwin' ? 'hiddenInset' : 'default';

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 600,
    minHeight: 400,
    backgroundColor: '#1a1a1a',
    titleBarStyle,
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
  Menu.setApplicationMenu(null);

  mainWindow.on('closed', () => {
    for (const [id, ptyProcess] of ptyProcesses.entries()) {
      try { ptyProcess.kill(); } catch (e) {}
      ptyProcesses.delete(id);
    }
    mainWindow = null;
  });
};

// ── PTY ──────────────────────────────────────────────────────────────────────

ipcMain.handle('pty:create', (event, { cols, rows, cwd }) => {
  const ptyId = ++ptyCounter;
  const startCwd = cwd || os.homedir();
  const shellExe = getDefaultShell();
  const isZsh = shellExe.endsWith('zsh');
  const isBash = shellExe.endsWith('bash');
  const isWindows = process.platform === 'win32';

  let shellArgs = [];
  let env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' };

  if (isZsh) {
    env = { ...env, ZDOTDIR: SHELL_RC_DIR };
  } else if (isBash) {
    shellArgs = ['--rcfile', path.join(SHELL_RC_DIR, '.bashrc')];
  }

  const ptyProcess = pty.spawn(shellExe, shellArgs, {
    name: 'xterm-256color',
    cols: cols || 80,
    rows: rows || 24,
    cwd: startCwd,
    env,
  });

  ptyProcesses.set(ptyId, ptyProcess);

  ptyProcess.onData((data) => {
    // Parse OSC 7: ESC ] 7 ; file:// [host] /path BEL-or-ST
    // Fires on every prompt — zero polling needed.
    if (!isWindows) {
      const osc7 = data.match(/\x1b\]7;file:\/\/[^/]*(\/.+?)(?:\x07|\x1b\\)/);
      if (osc7) {
        const newCwd = decodeURIComponent(osc7[1]);
        ptyProcess.__cwd = newCwd;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('pty:cwd', { ptyId, cwd: newCwd });
        }
      }
    }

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

ipcMain.on('pty:write', (event, { ptyId, data }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (ptyProcess) ptyProcess.write(data);
});

ipcMain.on('pty:resize', (event, { ptyId, cols, rows }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (ptyProcess) {
    try { ptyProcess.resize(cols, rows); } catch (e) {}
  }
});

ipcMain.on('pty:kill', (event, { ptyId }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (ptyProcess) {
    try { ptyProcess.kill(); } catch (e) {}
    ptyProcesses.delete(ptyId);
  }
});

ipcMain.handle('pty:getCwd', (event, { ptyId }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  return (ptyProcess && ptyProcess.__cwd) || os.homedir();
});

// ── State ────────────────────────────────────────────────────────────────────

ipcMain.handle('state:load', async () => {
  try {
    const data = await fs.readFile(path.join(app.getPath('userData'), 'ide-state.json'), 'utf8');
    return JSON.parse(data);
  } catch (e) { return null; }
});

ipcMain.handle('state:save', async (event, state) => {
  try {
    await fs.writeFile(path.join(app.getPath('userData'), 'ide-state.json'), JSON.stringify(state, null, 2), 'utf8');
  } catch (e) { console.error('Failed to save state:', e); }
});

// ── Memory ───────────────────────────────────────────────────────────────────

ipcMain.handle('app:memory', () => {
  const m = process.memoryUsage();
  let totalPrivateBytes = 0;
  try {
    for (const metric of app.getAppMetrics()) {
      totalPrivateBytes += metric.memory?.privateBytes ?? 0;
    }
  } catch (e) {}
  return { heapUsed: m.heapUsed, heapTotal: m.heapTotal, rss: m.rss, totalPrivateBytes };
});

// ── Misc IPC ─────────────────────────────────────────────────────────────────

ipcMain.on('notification:show', (event, { title, body }) => {
  if (Notification.isSupported()) new Notification({ title, body }).show();
});

ipcMain.handle('shell:open', (event, { filePath }) => shell.openPath(filePath));
ipcMain.handle('path:join', (event, parts) => path.join(...parts));
ipcMain.handle('path:dirname', (event, p) => path.dirname(p));
ipcMain.handle('path:homedir', () => os.homedir());

// ── Filesystem ───────────────────────────────────────────────────────────────

ipcMain.handle('fs:copyItem', async (event, { src, dst }) => {
  await fsCopyRecursive(src, dst);
});

ipcMain.handle('fs:moveItem', async (event, { src, dst }) => {
  await fs.rename(src, dst);
});

ipcMain.handle('fs:deleteItem', async (event, { itemPath }) => {
  await fs.rm(itemPath, { recursive: true, force: true });
});

ipcMain.handle('fs:readFile', async (event, { filePath }) => {
  return fs.readFile(filePath, 'utf8');
});

ipcMain.handle('fs:readdir', async (event, { dirPath }) => {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    return entries
      .map(e => ({ name: e.name, isDir: e.isDirectory() }))
      .sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      });
  } catch (e) {
    console.error('fs:readdir failed:', e.message);
    return [];
  }
});

// Recursive copy using Node.js fs (handles files and directories)
async function fsCopyRecursive(src, dst) {
  const stat = await fs.stat(src);
  if (stat.isDirectory()) {
    await fs.mkdir(dst, { recursive: true });
    for (const entry of await fs.readdir(src)) {
      await fsCopyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    await fs.copyFile(src, dst);
  }
}

// ── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  if (process.platform !== 'win32') {
    try {
      await setupShellIntegration();
    } catch (e) {
      console.error('Shell integration setup failed:', e.message);
    }
  }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
