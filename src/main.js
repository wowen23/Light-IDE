const { app, BrowserWindow, ipcMain, Menu, Notification, shell } = require('electron');
const path = require('node:path');
const pty = require('node-pty');
const os = require('os');
const { execFile, spawn } = require('child_process');
const fs = require('fs').promises;

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
  app.quit();
}

// Map of ptyId -> pty process
const ptyProcesses = new Map();
let ptyCounter = 0;
let mainWindow = null;

// ── VM config (OrbStack Ubuntu) ───────────────────────────────────────────────

const VM_SSH_CONFIG = path.join(os.homedir(), '.orbstack', 'ssh', 'config');
const VM_HOST = 'ubuntu@orb';
const VM_SHELL_RC_DIR = '/tmp/terminal-ide-shell';
let vmHomeDir = null;
let vmShell = '/bin/bash';

// Escape a string for use as a single-quoted shell argument
function shellEscape(str) {
  return "'" + str.replace(/'/g, "'\\''") + "'";
}

// Run a command in the VM over SSH; resolves with trimmed stdout
function vmExec(command) {
  return new Promise((resolve, reject) => {
    execFile('ssh', [
      '-F', VM_SSH_CONFIG,
      '-o', 'BatchMode=yes',
      '-o', 'ConnectTimeout=5',
      VM_HOST,
      command,
    ], { timeout: 15000 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.trim());
    });
  });
}

// Write content to a file in the VM via SSH stdin
function vmWriteFile(remotePath, content) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ssh', [
      '-F', VM_SSH_CONFIG,
      '-o', 'BatchMode=yes',
      VM_HOST,
      `cat > ${shellEscape(remotePath)}`,
    ]);
    proc.stdin.write(content);
    proc.stdin.end();
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`vmWriteFile exit ${code}`));
    });
  });
}

// Write OSC 7 shell integration files to the VM so the file browser tracks CWD
async function setupVmShellIntegration() {
  await vmExec(`mkdir -p ${VM_SHELL_RC_DIR}`);

  await vmWriteFile(`${VM_SHELL_RC_DIR}/.bashrc`, [
    '[ -f ~/.bashrc ] && source ~/.bashrc',
    '_ide_report_cwd() { printf "\\033]7;file://%s%s\\007" "$HOSTNAME" "$PWD"; }',
    'PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND; }_ide_report_cwd"',
    '_ide_report_cwd',
  ].join('\n'));

  await vmWriteFile(`${VM_SHELL_RC_DIR}/.zshenv`,
    '[ -f "$HOME/.zshenv" ] && ZDOTDIR="$HOME" source "$HOME/.zshenv"\n'
  );

  await vmWriteFile(`${VM_SHELL_RC_DIR}/.zshrc`, [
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

  // Default to VM home; fall back to root if we haven't fetched it yet
  const startCwd = cwd || vmHomeDir || '/home/williamowen';

  // Build the remote command: cd to the saved cwd then launch the user's shell
  // with our OSC 7 integration loaded.
  const isZsh = vmShell.endsWith('zsh');
  const remoteCmd = isZsh
    ? `cd ${shellEscape(startCwd)} 2>/dev/null; ZDOTDIR=${VM_SHELL_RC_DIR} zsh`
    : `cd ${shellEscape(startCwd)} 2>/dev/null; bash --rcfile ${VM_SHELL_RC_DIR}/.bashrc`;

  const ptyProcess = pty.spawn('ssh', [
    '-F', VM_SSH_CONFIG,
    '-t',
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=5',
    VM_HOST,
    remoteCmd,
  ], {
    name: 'xterm-256color',
    cols: cols || 80,
    rows: rows || 24,
    cwd: os.homedir(), // local dir for the ssh process itself — doesn't matter
    env: {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    },
  });

  ptyProcesses.set(ptyId, ptyProcess);

  ptyProcess.onData((data) => {
    // Parse OSC 7: ESC ] 7 ; file:// [host] /path BEL-or-ST
    // This fires on every prompt — zero polling needed.
    const osc7 = data.match(/\x1b\]7;file:\/\/[^/]*(\/.+?)(?:\x07|\x1b\\)/);
    if (osc7) {
      const newCwd = decodeURIComponent(osc7[1]);
      ptyProcess.__cwd = newCwd;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pty:cwd', { ptyId, cwd: newCwd });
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

// IPC: Get CWD — OSC 7 cache only (lsof would return macOS SSH process CWD, not the VM path)
ipcMain.handle('pty:getCwd', (event, { ptyId }) => {
  const ptyProcess = ptyProcesses.get(ptyId);
  if (!ptyProcess) return vmHomeDir || os.homedir();
  return ptyProcess.__cwd || vmHomeDir || os.homedir();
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
// Return the VM home so FileBrowser formats paths as ~/... correctly
ipcMain.handle('path:homedir', () => vmHomeDir || os.homedir());

// ── Filesystem (via VM SSH) ───────────────────────────────────────────────────

ipcMain.handle('fs:copyItem', async (event, { src, dst }) => {
  await vmExec(`cp -r ${shellEscape(src)} ${shellEscape(dst)}`);
});

ipcMain.handle('fs:moveItem', async (event, { src, dst }) => {
  await vmExec(`mv ${shellEscape(src)} ${shellEscape(dst)}`);
});

ipcMain.handle('fs:deleteItem', async (event, { itemPath }) => {
  await vmExec(`rm -rf ${shellEscape(itemPath)}`);
});

ipcMain.handle('fs:readFile', async (event, { filePath }) => {
  const encoded = Buffer.from(filePath).toString('base64');
  const script = `import base64,sys; sys.stdout.buffer.write(open(base64.b64decode('${encoded}').decode(),'rb').read())`;
  return new Promise((resolve, reject) => {
    const chunks = [];
    const proc = spawn('ssh', [
      '-F', VM_SSH_CONFIG, '-o', 'BatchMode=yes', VM_HOST,
      `python3 -c ${shellEscape(script)}`,
    ]);
    proc.stdout.on('data', (d) => chunks.push(d));
    proc.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(chunks).toString('utf8'));
      else reject(new Error(`readFile exit ${code}`));
    });
  });
});

ipcMain.handle('fs:readdir', async (event, { dirPath }) => {
  try {
    // Base64-encode the path so it's safe to embed in the Python one-liner
    // regardless of spaces, quotes, or special characters.
    const encoded = Buffer.from(dirPath).toString('base64');
    const script = [
      `import os,json,base64`,
      `p=base64.b64decode('${encoded}').decode()`,
      `entries=list(os.scandir(p))`,
      `print(json.dumps([{'name':e.name,'isDir':e.is_dir(follow_symlinks=True)} for e in sorted(entries,key=lambda e:(not e.is_dir(follow_symlinks=True),e.name.lower()))]))`,
    ].join(';');
    const stdout = await vmExec(`python3 -c ${shellEscape(script)}`);
    return JSON.parse(stdout);
  } catch (e) {
    console.error('fs:readdir failed:', e.message);
    return [];
  }
});

// ── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  try {
    await setupVmShellIntegration();
    vmHomeDir = await vmExec('echo $HOME');
    vmShell = await vmExec('echo $SHELL').catch(() => '/bin/bash');
  } catch (e) {
    console.error('VM setup failed (is OrbStack running?):', e.message);
  }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
