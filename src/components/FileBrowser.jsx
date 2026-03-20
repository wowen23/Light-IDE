import React, { useState, useEffect, useRef, useCallback } from 'react';

export default function FileBrowser({ ptyId, tabColor, isActive, onCwdChange }) {
  const [browsePath, setBrowsePath] = useState(null);
  const [entries, setEntries] = useState([]);
  const [isManualNav, setIsManualNav] = useState(false);
  const [homeDir, setHomeDir] = useState('');
  const prevTermCwdRef = useRef(null);

  // Get home dir once on mount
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
      setIsManualNav(false);
      prevTermCwdRef.current = cwd;
      onCwdChange?.(cwd);
      await loadDir(cwd);
    }
  }, [ptyId, loadDir, onCwdChange]);

  // Sync on ptyId available
  useEffect(() => {
    if (ptyId) syncToTerm();
  }, [ptyId, syncToTerm]);

  // Poll terminal CWD when active
  useEffect(() => {
    if (!ptyId || !isActive) return;
    const poll = async () => {
      const cwd = await window.electronAPI.getCwd(ptyId);
      if (cwd && cwd !== prevTermCwdRef.current) {
        prevTermCwdRef.current = cwd;
        onCwdChange?.(cwd);
        if (!isManualNav) await loadDir(cwd);
      }
    };
    const interval = setInterval(poll, 2000);
    return () => clearInterval(interval);
  }, [ptyId, isActive, isManualNav, loadDir]);

  const navigateTo = (dirPath) => {
    setIsManualNav(true);
    loadDir(dirPath);
  };

  const navigateUp = async () => {
    if (!browsePath) return;
    const parent = await window.electronAPI.pathDirname(browsePath);
    if (parent !== browsePath) navigateTo(parent);
  };

  const handleEntryClick = async (entry) => {
    if (!entry.isDir) return;
    const newPath = await window.electronAPI.pathJoin(browsePath, entry.name);
    navigateTo(newPath);
  };

  const formatPath = (p) => {
    if (!p) return '...';
    if (homeDir && p.startsWith(homeDir)) return '~' + p.slice(homeDir.length);
    return p;
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <span
          style={{ ...styles.pathText, borderLeftColor: tabColor || '#666' }}
          title={browsePath || ''}
        >
          {formatPath(browsePath)}
        </span>
        <div style={styles.headerBtns}>
          <button style={styles.iconBtn} onClick={navigateUp} title="Go up (..)">
            ↑
          </button>
          <button
            style={{ ...styles.iconBtn, color: isManualNav ? (tabColor || '#4fc3f7') : '#555' }}
            onClick={syncToTerm}
            title="Sync to terminal's current directory"
          >
            ⟳
          </button>
        </div>
      </div>

      <div style={styles.list}>
        {entries.map((entry) => (
          <div
            key={entry.name}
            style={{ ...styles.entry, cursor: entry.isDir ? 'pointer' : 'default' }}
            onClick={() => handleEntryClick(entry)}
            title={entry.name}
          >
            <span style={{ ...styles.icon, color: entry.isDir ? (tabColor || '#4fc3f7') : '#444' }}>
              {entry.isDir ? '▸' : '·'}
            </span>
            <span style={{ ...styles.name, color: entry.isDir ? '#ccc' : '#777' }}>
              {entry.name}
            </span>
          </div>
        ))}
        {entries.length === 0 && browsePath && (
          <div style={styles.empty}>empty</div>
        )}
      </div>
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
  headerBtns: {
    display: 'flex',
    gap: '1px',
    flexShrink: 0,
  },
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
  list: {
    flex: 1,
    overflowY: 'auto',
    padding: '3px 0',
  },
  entry: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    padding: '2px 8px',
    fontSize: '12px',
    userSelect: 'none',
    borderRadius: '2px',
    margin: '0 2px',
  },
  icon: {
    fontSize: '10px',
    flexShrink: 0,
    width: '10px',
    textAlign: 'center',
  },
  name: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontFamily: 'monospace',
  },
  empty: {
    fontSize: '11px',
    color: '#444',
    padding: '8px 10px',
    fontStyle: 'italic',
  },
};
