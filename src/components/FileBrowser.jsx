import React, { useState, useEffect, useRef, useCallback } from 'react';
import { isTextFile } from './TextEditor';

export default function FileBrowser({ ptyId, tabColor, isActive, onCwdChange, onOpenFile }) {
  const [browsePath, setBrowsePath] = useState(null);
  const [entries, setEntries] = useState([]);
  const [isManualNav, setIsManualNav] = useState(false);
  const [homeDir, setHomeDir] = useState('');
  const [hoveredEntry, setHoveredEntry] = useState(null);
  const [contextMenu, setContextMenu] = useState(null); // { entry | null, x, y }
  const [clipboard, setClipboard] = useState(null); // { path, mode: 'copy' | 'cut' }
  const [renamingEntry, setRenamingEntry] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const isManualNavRef = useRef(false);
  const menuRef = useRef(null);
  const renameInputRef = useRef(null);

  useEffect(() => {
    window.electronAPI.getHomeDir().then(setHomeDir);
  }, []);

  const loadDir = useCallback(async (dirPath) => {
    const result = await window.electronAPI.readDir(dirPath);
    setEntries(result);
    setBrowsePath(dirPath);
  }, []);

  const syncToTerm = useCallback(async () => {
    if (!ptyId) return;
    const cwd = await window.electronAPI.getCwd(ptyId);
    if (cwd) {
      isManualNavRef.current = false;
      setIsManualNav(false);
      onCwdChange?.(cwd);
      await loadDir(cwd);
    }
  }, [ptyId, loadDir, onCwdChange]);

  useEffect(() => {
    if (!ptyId) return;
    syncToTerm();
    const unsub = window.electronAPI.onPtyCwd(({ ptyId: id, cwd }) => {
      if (id !== ptyId) return;
      onCwdChange?.(cwd);
      if (!isManualNavRef.current) loadDir(cwd);
    });
    return unsub;
  }, [ptyId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close context menu on outside click
  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setContextMenu(null);
    };
    if (contextMenu) window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [contextMenu]);

  // Focus rename input when renaming starts
  useEffect(() => {
    if (renamingEntry && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingEntry]);

  const navigateTo = (dirPath) => {
    isManualNavRef.current = true;
    setIsManualNav(true);
    loadDir(dirPath);
  };

  const navigateUp = async () => {
    if (!browsePath) return;
    const parent = await window.electronAPI.pathDirname(browsePath);
    if (parent !== browsePath) navigateTo(parent);
  };

  const handleEntryClick = async (entry) => {
    if (renamingEntry === entry.name) return;
    const fullPath = await window.electronAPI.pathJoin(browsePath, entry.name);
    if (entry.isDir) {
      navigateTo(fullPath);
    } else if (onOpenFile && isTextFile(entry.name)) {
      onOpenFile(fullPath);
    } else {
      window.electronAPI.openFile(fullPath);
    }
  };

  const handleEntryContextMenu = async (e, entry) => {
    e.preventDefault();
    e.stopPropagation();
    const fullPath = await window.electronAPI.pathJoin(browsePath, entry.name);
    setContextMenu({ entry: { ...entry, fullPath }, x: e.clientX, y: e.clientY });
  };

  const handleBgContextMenu = (e) => {
    e.preventDefault();
    if (clipboard) setContextMenu({ entry: null, x: e.clientX, y: e.clientY });
  };

  const handleCopy = (fullPath) => {
    setClipboard({ path: fullPath, mode: 'copy' });
    setContextMenu(null);
  };

  const handleCut = (fullPath) => {
    setClipboard({ path: fullPath, mode: 'cut' });
    setContextMenu(null);
  };

  const handlePaste = async () => {
    if (!clipboard || !browsePath) return;
    setContextMenu(null);
    const baseName = clipboard.path.split('/').pop();
    const dst = await window.electronAPI.pathJoin(browsePath, baseName);
    if (dst === clipboard.path) return;
    try {
      if (clipboard.mode === 'cut') {
        await window.electronAPI.moveItem(clipboard.path, dst);
        setClipboard(null);
      } else {
        await window.electronAPI.copyItem(clipboard.path, dst);
      }
      await loadDir(browsePath);
    } catch (err) {
      console.error('Paste failed:', err);
    }
  };

  const handleDelete = async (fullPath) => {
    setContextMenu(null);
    try {
      await window.electronAPI.deleteItem(fullPath);
      await loadDir(browsePath);
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  const startRename = (entryName) => {
    setContextMenu(null);
    setRenamingEntry(entryName);
    setRenameValue(entryName);
  };

  const confirmRename = async () => {
    if (!renamingEntry || !browsePath) { setRenamingEntry(null); return; }
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== renamingEntry) {
      const src = await window.electronAPI.pathJoin(browsePath, renamingEntry);
      const dst = await window.electronAPI.pathJoin(browsePath, trimmed);
      try {
        await window.electronAPI.moveItem(src, dst);
        await loadDir(browsePath);
      } catch (err) {
        console.error('Rename failed:', err);
      }
    }
    setRenamingEntry(null);
  };

  const formatPath = (p) => {
    if (!p) return '...';
    if (homeDir && p.startsWith(homeDir)) return '~' + p.slice(homeDir.length);
    return p;
  };

  const accent = tabColor || '#4fc3f7';

  return (
    <div
      style={styles.container}
      onContextMenu={handleBgContextMenu}
    >
      <div style={styles.header}>
        <span
          style={{ ...styles.pathText, borderLeftColor: accent }}
          title={browsePath || ''}
        >
          {formatPath(browsePath)}
        </span>
        <div style={styles.headerBtns}>
          <button style={styles.iconBtn} onClick={navigateUp} title="Go up (..)">↑</button>
          <button
            style={{ ...styles.iconBtn, color: isManualNav ? accent : '#555' }}
            onClick={syncToTerm}
            title="Sync to terminal's current directory"
          >
            ⟳
          </button>
        </div>
      </div>

      <div style={styles.list}>
        {entries.map((entry) => {
          const isHovered = hoveredEntry === entry.name;
          const isRenaming = renamingEntry === entry.name;
          const isCut = clipboard?.mode === 'cut' && clipboard.path.endsWith('/' + entry.name);
          return (
            <div
              key={entry.name}
              style={{
                ...styles.entry,
                background: isHovered ? 'rgba(255,255,255,0.05)' : 'transparent',
                cursor: 'pointer',
                opacity: isCut ? 0.45 : 1,
              }}
              onClick={() => handleEntryClick(entry)}
              onContextMenu={(e) => handleEntryContextMenu(e, entry)}
              onMouseEnter={() => setHoveredEntry(entry.name)}
              onMouseLeave={() => setHoveredEntry(null)}
              title={entry.isDir ? `Open folder: ${entry.name}` : `Open file: ${entry.name}`}
            >
              <span style={{ ...styles.icon, color: entry.isDir ? accent : '#555' }}>
                {entry.isDir ? '▸' : '·'}
              </span>
              {isRenaming ? (
                <input
                  ref={renameInputRef}
                  style={styles.renameInput}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={confirmRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') confirmRename();
                    if (e.key === 'Escape') setRenamingEntry(null);
                    e.stopPropagation();
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span style={{
                  ...styles.name,
                  color: isHovered ? (entry.isDir ? '#fff' : '#aaa') : (entry.isDir ? '#ccc' : '#777'),
                }}>
                  {entry.name}
                </span>
              )}
            </div>
          );
        })}
        {entries.length === 0 && browsePath && (
          <div style={styles.empty}>empty</div>
        )}
      </div>

      {contextMenu && (
        <div
          ref={menuRef}
          style={{ ...styles.contextMenu, left: contextMenu.x, top: contextMenu.y }}
        >
          {contextMenu.entry ? (
            <>
              <button style={styles.menuItem} onClick={() => handleCopy(contextMenu.entry.fullPath)}>
                Copy
              </button>
              <button style={styles.menuItem} onClick={() => handleCut(contextMenu.entry.fullPath)}>
                Cut
              </button>
              {clipboard && (
                <button style={styles.menuItem} onClick={handlePaste}>
                  Paste
                </button>
              )}
              <div style={styles.menuDivider} />
              <button style={styles.menuItem} onClick={() => startRename(contextMenu.entry.name)}>
                Rename
              </button>
              <button
                style={{ ...styles.menuItem, color: '#ff5f57' }}
                onClick={() => handleDelete(contextMenu.entry.fullPath)}
              >
                Delete
              </button>
            </>
          ) : (
            <button style={styles.menuItem} onClick={handlePaste}>
              Paste
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    width: '220px',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    background: '#161616',
    borderRight: '1px solid #2a2a2a',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    padding: '5px 6px 5px 8px',
    borderBottom: '1px solid #2a2a2a',
    gap: '4px',
    flexShrink: 0,
    minHeight: '32px',
  },
  pathText: {
    fontSize: '11px',
    color: '#888',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flex: 1,
    borderLeft: '2px solid #666',
    paddingLeft: '6px',
    fontFamily: 'monospace',
  },
  headerBtns: { display: 'flex', gap: '1px', flexShrink: 0 },
  iconBtn: {
    background: 'none',
    border: 'none',
    color: '#555',
    cursor: 'pointer',
    fontSize: '13px',
    padding: '2px 5px',
    borderRadius: '3px',
    lineHeight: 1,
  },
  list: { flex: 1, overflowY: 'auto', padding: '3px 0' },
  entry: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    padding: '3px 8px',
    fontSize: '12px',
    userSelect: 'none',
    borderRadius: '3px',
    margin: '0 3px',
    transition: 'background 0.08s',
  },
  icon: { fontSize: '10px', flexShrink: 0, width: '10px', textAlign: 'center' },
  name: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontFamily: 'monospace',
    transition: 'color 0.08s',
  },
  renameInput: {
    flex: 1,
    background: '#2a2a2a',
    border: '1px solid #555',
    borderRadius: '3px',
    color: '#e0e0e0',
    fontSize: '11px',
    fontFamily: 'monospace',
    padding: '1px 4px',
    outline: 'none',
    minWidth: 0,
  },
  empty: { fontSize: '11px', color: '#444', padding: '8px 10px', fontStyle: 'italic' },
  contextMenu: {
    position: 'fixed',
    background: '#2d2d2d',
    border: '1px solid #444',
    borderRadius: '7px',
    padding: '5px',
    zIndex: 1000,
    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
    minWidth: '130px',
  },
  menuItem: {
    display: 'block',
    background: 'none',
    border: 'none',
    color: '#ccc',
    cursor: 'pointer',
    fontSize: '12px',
    padding: '5px 8px',
    width: '100%',
    textAlign: 'left',
    borderRadius: '4px',
    transition: 'background 0.1s',
  },
  menuDivider: {
    height: '1px',
    background: '#3a3a3a',
    margin: '4px 0',
  },
};
