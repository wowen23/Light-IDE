import React, { useState, useRef, useEffect } from 'react';

export default function ProjectSidebar({
  projects,
  activeProjectId,
  onSelectProject,
  onAddProject,
  onRenameProject,
  onDeleteProject,
  onColorChange,
  colors,
}) {
  const [contextMenu, setContextMenu] = useState(null); // { id, x, y }
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');
  const menuRef = useRef(null);
  const editInputRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setContextMenu(null);
    };
    if (contextMenu) window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [contextMenu]);

  useEffect(() => {
    if (editingId !== null && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  const startRename = (id, name) => {
    setContextMenu(null);
    setEditingId(id);
    setEditingName(name);
  };

  const confirmRename = () => {
    if (editingId !== null) {
      onRenameProject(editingId, editingName.trim() || 'Project');
      setEditingId(null);
    }
  };

  return (
    <div style={styles.sidebar}>
      {/* macOS traffic light spacer */}
      <div style={styles.trafficArea} />

      <div style={styles.sectionLabel}>PROJECTS</div>

      <div style={styles.list}>
        {projects.map((project) => {
          const isActive = project.id === activeProjectId;
          const isEditing = project.id === editingId;
          return (
            <div
              key={project.id}
              style={{
                ...styles.item,
                ...(isActive ? styles.itemActive : styles.itemInactive),
                borderLeftColor: isActive ? project.color : 'transparent',
                ...(project.hasActivity ? { boxShadow: 'inset 0 0 0 1px #c9a227' } : {}),
              }}
              onClick={() => onSelectProject(project.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setContextMenu({ id: project.id, x: e.clientX, y: e.clientY });
              }}
            >
              <span style={{ ...styles.dot, backgroundColor: project.color }} />
              {isEditing ? (
                <input
                  ref={editInputRef}
                  style={styles.renameInput}
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onBlur={confirmRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') confirmRename();
                    if (e.key === 'Escape') setEditingId(null);
                    e.stopPropagation();
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span
                  style={styles.name}
                  onDoubleClick={(e) => { e.stopPropagation(); startRename(project.id, project.name); }}
                >
                  {project.name}
                </span>
              )}
              <span style={styles.badge}>{project.tabs.length}</span>
            </div>
          );
        })}
      </div>

      <button
        style={styles.addBtn}
        onClick={onAddProject}
        title="New project (Cmd+Shift+N)"
      >
        + New Project
      </button>

      {contextMenu && (
        <div
          ref={menuRef}
          style={{ ...styles.contextMenu, left: contextMenu.x, top: contextMenu.y }}
        >
          <div style={styles.menuLabel}>Project Color</div>
          <div style={styles.colorGrid}>
            {colors.map((color) => (
              <button
                key={color}
                style={{ ...styles.colorSwatch, backgroundColor: color }}
                onClick={() => { onColorChange(contextMenu.id, color); setContextMenu(null); }}
              />
            ))}
          </div>
          <div style={styles.divider} />
          <button
            style={styles.menuAction}
            onClick={() => {
              const p = projects.find((p) => p.id === contextMenu.id);
              if (p) startRename(p.id, p.name);
            }}
          >
            Rename
          </button>
          <button
            style={{ ...styles.menuAction, color: '#ff5f57' }}
            onClick={() => { onDeleteProject(contextMenu.id); setContextMenu(null); }}
          >
            Delete project
          </button>
        </div>
      )}
    </div>
  );
}

const styles = {
  sidebar: {
    width: '160px',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    background: '#111',
    borderRight: '1px solid #222',
    overflow: 'hidden',
    userSelect: 'none',
    WebkitAppRegion: 'drag',
  },
  trafficArea: {
    height: '52px',
    flexShrink: 0,
  },
  sectionLabel: {
    fontSize: '10px',
    color: '#444',
    fontWeight: '700',
    letterSpacing: '0.8px',
    padding: '0 12px 8px',
    flexShrink: 0,
  },
  list: {
    flex: 1,
    overflowY: 'auto',
    WebkitAppRegion: 'no-drag',
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    padding: '7px 10px 7px 9px',
    cursor: 'pointer',
    fontSize: '12px',
    fontWeight: '500',
    borderLeft: '3px solid transparent',
    transition: 'background 0.1s, border-color 0.15s',
  },
  itemActive: {
    background: '#1e1e1e',
    color: '#e0e0e0',
  },
  itemInactive: {
    background: 'transparent',
    color: '#666',
  },
  dot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    flexShrink: 0,
  },
  name: {
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  badge: {
    fontSize: '10px',
    color: '#555',
    flexShrink: 0,
    minWidth: '14px',
    textAlign: 'right',
  },
  renameInput: {
    flex: 1,
    background: '#2a2a2a',
    border: '1px solid #555',
    borderRadius: '3px',
    color: '#e0e0e0',
    fontSize: '12px',
    padding: '1px 4px',
    outline: 'none',
    minWidth: 0,
  },
  addBtn: {
    background: 'none',
    border: 'none',
    color: '#555',
    cursor: 'pointer',
    fontSize: '11px',
    padding: '10px 12px',
    textAlign: 'left',
    transition: 'color 0.1s',
    flexShrink: 0,
    WebkitAppRegion: 'no-drag',
    borderTop: '1px solid #1a1a1a',
  },
  contextMenu: {
    position: 'fixed',
    background: '#2d2d2d',
    border: '1px solid #444',
    borderRadius: '8px',
    padding: '10px',
    zIndex: 1000,
    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
    minWidth: '150px',
  },
  menuLabel: {
    fontSize: '10px',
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
  },
  divider: {
    height: '1px',
    background: '#3a3a3a',
    margin: '4px -10px 8px',
  },
  menuAction: {
    display: 'block',
    background: 'none',
    border: 'none',
    color: '#ccc',
    cursor: 'pointer',
    fontSize: '12px',
    padding: '5px 6px',
    width: '100%',
    textAlign: 'left',
    borderRadius: '4px',
    transition: 'background 0.1s',
  },
};
