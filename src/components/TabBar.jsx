import React, { useState, useRef, useEffect } from 'react';

function MemoryWidget() {
  const [mem, setMem] = useState(null);

  useEffect(() => {
    const poll = async () => {
      const m = await window.electronAPI.getMemory();
      setMem(m);
    };
    poll();
    const interval = setInterval(poll, 10000);
    return () => clearInterval(interval);
  }, []);

  if (!mem) return null;

  const heapMB = Math.round(mem.heapUsed / 1024 / 1024);
  const totalMB = Math.round((mem.totalPrivateBytes || mem.rss) / 1024 / 1024);
  const heapPct = mem.heapUsed / mem.heapTotal;

  const color = totalMB > 800 ? '#ff5f57' : totalMB > 400 ? '#ffb74d' : '#555';

  const tooltip = [
    `Total (all processes): ${totalMB}MB`,
    `JS heap: ${heapMB}MB / ${Math.round(mem.heapTotal / 1024 / 1024)}MB`,
    `Main RSS: ${Math.round(mem.rss / 1024 / 1024)}MB`,
    `Includes: renderer, GPU, helpers`,
  ].join('\n');

  return (
    <div style={memStyles.container} title={tooltip}>
      <div style={{ ...memStyles.bar, width: `${Math.round(heapPct * 24)}px`, background: color }} />
      <span style={{ ...memStyles.label, color }}>
        {totalMB}MB
      </span>
      <span style={memStyles.rss}>total</span>
    </div>
  );
}

const memStyles = {
  container: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    padding: '0 12px 0 8px',
    flexShrink: 0,
    cursor: 'default',
    WebkitAppRegion: 'no-drag',
  },
  bar: {
    height: '3px',
    borderRadius: '2px',
    maxWidth: '28px',
    minWidth: '2px',
    background: '#555',
    transition: 'width 0.5s, background 0.5s',
  },
  label: {
    fontSize: '11px',
    fontFamily: 'monospace',
    transition: 'color 0.5s',
  },
  rss: {
    fontSize: '11px',
    fontFamily: 'monospace',
    color: '#3a3a3a',
  },
};

export default function TabBar({ tabs, activeTabId, onSelectTab, onCloseTab, onNewTab, onColorChange, onRenameTab, onToggleWatch, tabColors }) {
  const [contextMenu, setContextMenu] = useState(null); // { tabId, x, y }
  const [editingTabId, setEditingTabId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const menuRef = useRef(null);
  const editInputRef = useRef(null);

  // Close context menu on outside click
  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setContextMenu(null);
      }
    };
    if (contextMenu) window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [contextMenu]);

  // Focus + select input when editing starts
  useEffect(() => {
    if (editingTabId !== null && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingTabId]);

  const handleTabContextMenu = (e, tabId) => {
    e.preventDefault();
    setContextMenu({ tabId, x: e.clientX, y: e.clientY });
  };

  const handleColorSelect = (color) => {
    if (contextMenu) {
      onColorChange(contextMenu.tabId, color);
      setContextMenu(null);
    }
  };

  const handleCloseTab = (e, tabId) => {
    e.stopPropagation();
    onCloseTab(tabId);
  };

  const startRename = (e, tabId, currentTitle) => {
    e.stopPropagation();
    setEditingTabId(tabId);
    setEditingTitle(currentTitle);
  };

  const confirmRename = () => {
    if (editingTabId !== null) {
      onRenameTab(editingTabId, editingTitle.trim() || 'Terminal');
      setEditingTabId(null);
    }
  };

  const handleRenameKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') confirmRename();
    if (e.key === 'Escape') setEditingTabId(null);
  };

  return (
    <div style={styles.tabBar}>
      <div style={styles.tabsContainer}>
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isEditing = tab.id === editingTabId;
          return (
            <div
              key={tab.id}
              style={{
                ...styles.tab,
                ...(isActive ? styles.tabActive : styles.tabInactive),
                ...(tab.hasActivity ? { boxShadow: 'inset 0 0 0 1px #c9a227' } : {}),
              }}
              onClick={() => onSelectTab(tab.id)}
              onContextMenu={(e) => handleTabContextMenu(e, tab.id)}
            >
              <span
                style={{
                  ...styles.colorDot,
                  backgroundColor: tab.color,
                  boxShadow: tab.watched
                    ? `0 0 0 2px ${tab.color}66, 0 0 8px ${tab.color}88`
                    : isActive ? `0 0 6px ${tab.color}88` : 'none',
                }}
                title={tab.watched ? 'Watching for quiet (right-click to disable)' : undefined}
              />
              {isEditing ? (
                <input
                  ref={editInputRef}
                  style={styles.renameInput}
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onBlur={confirmRename}
                  onKeyDown={handleRenameKeyDown}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span
                  style={styles.tabTitle}
                  onDoubleClick={(e) => startRename(e, tab.id, tab.title)}
                  title="Double-click to rename"
                >
                  {tab.title}
                </span>
              )}
              <button
                style={styles.closeBtn}
                onClick={(e) => handleCloseTab(e, tab.id)}
                title="Close tab (Cmd+W)"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      <button
        style={styles.newTabBtn}
        onClick={onNewTab}
        title="New terminal (Cmd+T)"
      >
        +
      </button>

      <MemoryWidget />

      {/* Context menu for color picker */}
      {contextMenu && (
        <div
          ref={menuRef}
          style={{
            ...styles.contextMenu,
            left: contextMenu.x,
            top: contextMenu.y,
          }}
        >
          <div style={styles.contextMenuTitle}>Tab Color</div>
          <div style={styles.colorGrid}>
            {tabColors.map((color) => (
              <button
                key={color}
                style={{ ...styles.colorSwatch, backgroundColor: color }}
                onClick={() => handleColorSelect(color)}
                title={color}
              />
            ))}
          </div>
          {tabs.find(t => t.id === contextMenu?.tabId)?.type !== 'editor' && (<>
          <div style={styles.contextMenuDivider} />
          <button
            style={styles.contextMenuAction}
            onClick={() => {
              const tab = tabs.find(t => t.id === contextMenu.tabId);
              if (tab) onToggleWatch(tab.id);
              setContextMenu(null);
            }}
          >
            {tabs.find(t => t.id === contextMenu?.tabId)?.watched
              ? '◉ Stop watching'
              : '◎ Watch for quiet'}
          </button>
          </>)}
          <button
            style={styles.contextMenuAction}
            onClick={() => {
              const tab = tabs.find(t => t.id === contextMenu.tabId);
              if (tab) {
                setContextMenu(null);
                setEditingTabId(tab.id);
                setEditingTitle(tab.title);
              }
            }}
          >
            Rename tab
          </button>
        </div>
      )}
    </div>
  );
}

const styles = {
  tabBar: {
    display: 'flex',
    alignItems: 'center',
    height: '38px',
    background: '#252525',
    borderBottom: '1px solid #333',
    userSelect: 'none',
    WebkitAppRegion: 'drag',
    flexShrink: 0,
    position: 'relative',
    zIndex: 10,
  },
  tabsContainer: {
    display: 'flex',
    alignItems: 'center',
    flex: 1,
    overflow: 'hidden',
    height: '100%',
    WebkitAppRegion: 'no-drag',
  },
  tab: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '0 10px',
    height: '100%',
    cursor: 'pointer',
    fontSize: '12px',
    fontWeight: '500',
    transition: 'background 0.1s',
    position: 'relative',
    minWidth: '120px',
    maxWidth: '200px',
    flexShrink: 0,
    WebkitAppRegion: 'no-drag',
  },
  tabActive: {
    background: '#1a1a1a',
    color: '#e0e0e0',
    borderBottom: '2px solid transparent',
  },
  tabInactive: {
    background: 'transparent',
    color: '#888',
    borderBottom: '2px solid transparent',
  },
  colorDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    flexShrink: 0,
    transition: 'box-shadow 0.2s',
  },
  tabTitle: {
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  renameInput: {
    flex: 1,
    background: '#333',
    border: '1px solid #555',
    borderRadius: '3px',
    color: '#e0e0e0',
    fontSize: '12px',
    padding: '1px 4px',
    outline: 'none',
    minWidth: 0,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#666',
    cursor: 'pointer',
    fontSize: '16px',
    lineHeight: '1',
    padding: '0 2px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '3px',
    flexShrink: 0,
    transition: 'color 0.1s, background 0.1s',
  },
  newTabBtn: {
    background: 'none',
    border: 'none',
    color: '#888',
    cursor: 'pointer',
    fontSize: '18px',
    lineHeight: '1',
    padding: '0 12px',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'color 0.1s',
    flexShrink: 0,
    WebkitAppRegion: 'no-drag',
  },
  contextMenu: {
    position: 'fixed',
    background: '#2d2d2d',
    border: '1px solid #444',
    borderRadius: '8px',
    padding: '10px',
    zIndex: 1000,
    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
    minWidth: '140px',
  },
  contextMenuTitle: {
    fontSize: '11px',
    color: '#888',
    marginBottom: '8px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    fontWeight: '600',
  },
  colorGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '6px',
    marginBottom: '8px',
  },
  colorSwatch: {
    width: '24px',
    height: '24px',
    borderRadius: '50%',
    border: '2px solid transparent',
    cursor: 'pointer',
    transition: 'transform 0.1s, border-color 0.1s',
  },
  contextMenuDivider: {
    height: '1px',
    background: '#444',
    margin: '4px -10px 8px',
  },
  contextMenuAction: {
    background: 'none',
    border: 'none',
    color: '#ccc',
    cursor: 'pointer',
    fontSize: '12px',
    padding: '4px 6px',
    width: '100%',
    textAlign: 'left',
    borderRadius: '4px',
    transition: 'background 0.1s',
  },
};
