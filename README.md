# Light IDE

A lightweight tab-based terminal IDE built with Electron, React, and xterm.js. Supports multiple projects, each with their own set of terminal tabs, a file browser that tracks your current directory automatically, and a built-in file viewer.

![screenshot placeholder]

## Requirements

- [Node.js](https://nodejs.org) v18 or later
- npm (comes with Node.js)

On **macOS/Linux**, your default shell (zsh or bash) is used automatically.  
On **Windows**, PowerShell is used. The file browser won't auto-sync your current directory, but everything else works.

## Getting started

```bash
git clone https://github.com/wowen23/Light-IDE.git
cd Light-IDE
npm install
npm start
```

That's it — the app opens and your settings are saved automatically.

> **Note:** Settings (open tabs, projects, terminal history) are stored in your OS user data folder and persist between launches. You don't need to open the app from any specific directory.
>
> - macOS: `~/Library/Application Support/light-ide/`
> - Windows: `%APPDATA%\light-ide\`
> - Linux: `~/.config/light-ide/`

## Building a distributable

```bash
npm run make
```

Output goes to `out/`. On macOS this produces a `.dmg`, on Windows a `.exe` installer, on Linux `.deb`/`.rpm`.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| Cmd/Ctrl+T | New terminal tab |
| Cmd/Ctrl+W | Close active tab |
| Cmd/Ctrl+1–9 | Switch to tab by index |
| Cmd/Ctrl+Shift+N | New project |
| Cmd/Ctrl+[ / ] | Previous / next project |
| Cmd/Ctrl+End or Cmd/Ctrl+↓ | Scroll terminal to bottom |
