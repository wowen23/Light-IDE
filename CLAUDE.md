# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm start          # Run in development mode (Electron + webpack dev server on port 4200)
npm run package    # Package the app (no installer)
npm run make       # Build distributable installers
npm run rebuild    # Rebuild native modules (node-pty) after Electron version changes
```

There is no test suite and no linter configured.

After changing native dependencies or upgrading Electron, run `npm run rebuild` to recompile `node-pty` against the correct Electron ABI.

## Architecture

This is an **Electron + React** desktop app — a tab-based terminal IDE.

### Process boundary

The app follows standard Electron architecture with a strict security boundary:

- **Main process** (`src/main.js`): Node.js / Electron. Owns all privileged operations — PTY management via `node-pty`, filesystem I/O, OS notifications, state persistence to `app.getPath('userData')/ide-state.json`. Communicates with the renderer via IPC (`ipcMain.handle` / `ipcMain.on`).
- **Preload** (`src/preload.js`): Bridge that exposes a safe `window.electronAPI` object to the renderer using `contextBridge`. All renderer↔main communication goes through this surface.
- **Renderer process** (`src/renderer.js` → `src/App.jsx` + components): React UI. Has no direct Node.js access — everything goes through `window.electronAPI`.

Webpack (via `@electron-forge/plugin-webpack`) bundles both main and renderer separately. Entry points: `src/main.js` (main), `src/renderer.js` → `src/index.html` (renderer).

### State model

`App.jsx` owns all application state. The data model is:

```
projects[]
  id, name, color
  tabs[]
    id, title, color, ptyId, cwd, watched, hasActivity
  activeTabId

activeProjectId
```

State is debounce-saved (500 ms) to disk via `window.electronAPI.saveState`. On restore, `ptyId` is stripped — PTY processes are always fresh on launch, but `cwd` is preserved so terminals reopen in their last directory.

### CWD tracking (shell integration)

Rather than polling `lsof`, the main process writes temporary shell rc files to `os.tmpdir()/terminal-ide-shell/` at startup. These inject an OSC 7 (`\x1b]7;file://...`) `precmd` hook for zsh and a `PROMPT_COMMAND` addition for bash. The renderer subscribes to `pty:cwd` IPC events and updates the FileBrowser automatically. `lsof` is only used as a one-time fallback before the first prompt.

### Component responsibilities

- **`ProjectSidebar`** — left column; lists projects, handles rename/delete/color via context menu. Uses `WebkitAppRegion: drag` for macOS title bar dragging.
- **`TabBar`** — top bar per project; tab CRUD, color picker, "watch for quiet" toggle, inline rename (double-click). Includes a `MemoryWidget` (polls `app.getAppMetrics()` every 10 s).
- **`Terminal`** — wraps `xterm.js` + `FitAddon`. Created once on mount; PTY lifecycle tied to component lifecycle. Tracks scroll position to show a "↓ bottom" button. Implements "quiet watch": sends an OS notification when a watched tab goes silent for 4 s while not focused.
- **`FileBrowser`** — 220 px left panel showing the terminal's CWD. Syncs automatically via OSC 7 events; can be manually decoupled with the up/sync buttons. Supports copy/cut/paste/rename/delete via context menu.

### IPC surface (`window.electronAPI`)

All renderer↔main communication goes through `src/preload.js`. The exposed API:

| Method | IPC channel | Direction |
|---|---|---|
| `createPty(opts)` | `pty:create` | invoke |
| `writePty(ptyId, data)` | `pty:write` | send |
| `resizePty(ptyId, cols, rows)` | `pty:resize` | send |
| `killPty(ptyId)` | `pty:kill` | send |
| `getCwd(ptyId)` | `pty:getCwd` | invoke |
| `readDir(dirPath)` | `fs:readdir` | invoke |
| `copyItem/moveItem/deleteItem` | `fs:*` | invoke |
| `getMemory()` | `app:memory` | invoke |
| `showNotification(title, body)` | `notification:show` | send |
| `openFile(filePath)` | `shell:open` | invoke |
| `loadState/saveState` | `state:load/save` | invoke |
| `pathJoin/pathDirname/getHomeDir` | `path:*` | invoke |
| `onPtyCwd/onPtyData/onPtyExit` | `pty:cwd/data/exit` | listen (returns unsub fn) |

When adding a new IPC channel: add `ipcMain.handle`/`ipcMain.on` in `src/main.js`, expose it in `src/preload.js`, then consume via `window.electronAPI` in the renderer.

### Keyboard shortcuts (global, handled in `App.jsx`)

| Shortcut | Action |
|---|---|
| Cmd+T | New terminal tab |
| Cmd+W | Close active tab |
| Cmd+1–9 | Switch to tab by index |
| Cmd+Shift+N | New project |
| Cmd+[ / Cmd+] | Previous/next project |
| Cmd+End or Cmd+↓ | Scroll terminal to bottom |
