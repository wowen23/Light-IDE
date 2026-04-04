import React, { useState, useEffect, useCallback, useRef } from 'react';
import TabBar from './components/TabBar';
import Terminal from './components/Terminal';
import TextEditor from './components/TextEditor';
import FileBrowser from './components/FileBrowser';
import ProjectSidebar from './components/ProjectSidebar';

export const COLORS = [
  '#4fc3f7', // blue
  '#81c784', // green
  '#ffb74d', // orange
  '#f06292', // pink
  '#ce93d8', // purple
  '#4dd0e1', // cyan
  '#fff176', // yellow
  '#ff8a65', // deep orange
];

let projectIdCounter = 0;
let tabIdCounter = 0;

function makeTab(color) {
  tabIdCounter++;
  return { id: tabIdCounter, title: `Terminal ${tabIdCounter}`, type: 'terminal', ptyId: null, color: color || COLORS[0], watched: false, hasActivity: false };
}

function makeEditorTab(filePath, color) {
  tabIdCounter++;
  const fileName = filePath.split('/').pop();
  return { id: tabIdCounter, title: fileName, type: 'editor', filePath, ptyId: null, color: color || COLORS[0], watched: false, hasActivity: false };
}

function makeProject(name, color) {
  projectIdCounter++;
  const col = color || COLORS[(projectIdCounter - 1) % COLORS.length];
  const tab = makeTab(col);
  return {
    id: projectIdCounter,
    name: name || `Project ${projectIdCounter}`,
    color: col,
    tabs: [tab],
    activeTabId: tab.id,
  };
}

export default function App() {
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [visitedProjects, setVisitedProjects] = useState(new Set());
  const initializedRef = useRef(false);
  const saveTimerRef = useRef(null);

  const activeProject = projects.find(p => p.id === activeProjectId) ?? null;

  // ── Project operations ──────────────────────────────────────────────────────

  const addProject = useCallback((name, color) => {
    const p = makeProject(name, color);
    setProjects(prev => [...prev, p]);
    setActiveProjectId(p.id);
    setVisitedProjects(prev => new Set([...prev, p.id]));
    return p.id;
  }, []);

  const deleteProject = useCallback((projectId) => {
    setProjects(prev => prev.filter(p => p.id !== projectId));
    // activeProjectId fallback handled by useEffect below
  }, []);

  const renameProject = useCallback((projectId, name) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, name } : p));
  }, []);

  const updateProjectColor = useCallback((projectId, color) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, color } : p));
  }, []);

  // Keep activeProjectId valid when projects change
  useEffect(() => {
    if (projects.length === 0) { setActiveProjectId(null); return; }
    if (!projects.find(p => p.id === activeProjectId)) {
      setActiveProjectId(projects[projects.length - 1].id);
    }
  }, [projects, activeProjectId]);

  // ── Tab operations (scoped to a specific project) ───────────────────────────

  const addTab = useCallback((color) => {
    setActiveProjectId(current => {
      const pid = current;
      if (!pid) return current;
      const tab = makeTab(color || COLORS[tabIdCounter % COLORS.length]);
      setProjects(prev => prev.map(p =>
        p.id !== pid ? p : { ...p, tabs: [...p.tabs, tab], activeTabId: tab.id }
      ));
      return current;
    });
  }, []);

  const closeTab = useCallback((tabId) => {
    setActiveProjectId(current => {
      if (!current) return current;
      setProjects(prev => prev.map(p => {
        if (p.id !== current) return p;
        const newTabs = p.tabs.filter(t => t.id !== tabId);
        let newActive = p.activeTabId;
        if (p.activeTabId === tabId) {
          const idx = p.tabs.findIndex(t => t.id === tabId);
          const rem = p.tabs.filter(t => t.id !== tabId);
          newActive = rem.length > 0 ? rem[Math.min(idx, rem.length - 1)].id : null;
        }
        return { ...p, tabs: newTabs, activeTabId: newActive };
      }));
      return current;
    });
  }, []);

  const switchTab = useCallback((tabId) => {
    setActiveProjectId(current => {
      if (!current) return current;
      setProjects(prev => prev.map(p =>
        p.id !== current ? p : {
          ...p,
          activeTabId: tabId,
          tabs: p.tabs.map(t => t.id === tabId ? { ...t, hasActivity: false } : t),
        }
      ));
      return current;
    });
  }, []);

  const setTabActivity = useCallback((projectId, tabId) => {
    setProjects(prev => prev.map(p =>
      p.id !== projectId ? p : {
        ...p,
        tabs: p.tabs.map(t => t.id === tabId ? { ...t, hasActivity: true } : t),
      }
    ));
  }, []);

  const renameTab = useCallback((tabId, title) => {
    setActiveProjectId(current => {
      if (!current) return current;
      setProjects(prev => prev.map(p =>
        p.id !== current ? p : {
          ...p, tabs: p.tabs.map(t => t.id === tabId ? { ...t, title } : t)
        }
      ));
      return current;
    });
  }, []);

  const updateTabColor = useCallback((tabId, color) => {
    setActiveProjectId(current => {
      if (!current) return current;
      setProjects(prev => prev.map(p =>
        p.id !== current ? p : {
          ...p, tabs: p.tabs.map(t => t.id === tabId ? { ...t, color } : t)
        }
      ));
      return current;
    });
  }, []);

  const updateTabPtyId = useCallback((projectId, tabId, ptyId) => {
    setProjects(prev => prev.map(p =>
      p.id !== projectId ? p : {
        ...p, tabs: p.tabs.map(t => t.id === tabId ? { ...t, ptyId } : t)
      }
    ));
  }, []);

  const updateTabCwd = useCallback((projectId, tabId, cwd) => {
    setProjects(prev => prev.map(p =>
      p.id !== projectId ? p : {
        ...p, tabs: p.tabs.map(t => t.id === tabId ? { ...t, cwd } : t)
      }
    ));
  }, []);

  const openFileInTab = useCallback((filePath) => {
    setActiveProjectId(current => {
      const pid = current;
      if (!pid) return current;
      setProjects(prev => {
        const project = prev.find(p => p.id === pid);
        if (!project) return prev;
        // If already open in a tab in this project, just switch to it
        const existing = project.tabs.find(t => t.type === 'editor' && t.filePath === filePath);
        if (existing) {
          return prev.map(p => p.id !== pid ? p : { ...p, activeTabId: existing.id });
        }
        const tab = makeEditorTab(filePath, COLORS[tabIdCounter % COLORS.length]);
        return prev.map(p => p.id !== pid ? p : { ...p, tabs: [...p.tabs, tab], activeTabId: tab.id });
      });
      return current;
    });
  }, []);

  const toggleTabWatch = useCallback((tabId) => {
    setActiveProjectId(current => {
      if (!current) return current;
      setProjects(prev => prev.map(p =>
        p.id !== current ? p : {
          ...p, tabs: p.tabs.map(t => t.id === tabId ? { ...t, watched: !t.watched } : t)
        }
      ));
      return current;
    });
  }, []);


  // ── Keyboard shortcuts ──────────────────────────────────────────────────────

  useEffect(() => {
    const handleKeyDown = (e) => {
      const meta = e.metaKey || e.ctrlKey;
      const shift = e.shiftKey;

      if (meta && !shift && e.key === 't') {
        e.preventDefault();
        addTab(COLORS[tabIdCounter % COLORS.length]);
        return;
      }
      if (meta && !shift && e.key === 'w') {
        e.preventDefault();
        if (activeProject?.activeTabId) closeTab(activeProject.activeTabId);
        return;
      }
      if (meta && !shift && e.key >= '1' && e.key <= '9') {
        const idx = parseInt(e.key, 10) - 1;
        const tab = activeProject?.tabs[idx];
        if (tab) { e.preventDefault(); switchTab(tab.id); }
        return;
      }
      if (meta && shift && e.key === 'N') {
        e.preventDefault();
        addProject(undefined, COLORS[projectIdCounter % COLORS.length]);
        return;
      }
      if (e.metaKey && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {
        e.preventDefault();
        setProjects(prev => {
          const idx = prev.findIndex(p => p.id === activeProjectId);
          if (idx === -1) return prev;
          const next = e.code === 'BracketRight'
            ? Math.min(idx + 1, prev.length - 1)
            : Math.max(idx - 1, 0);
          const nextId = prev[next].id;
          setActiveProjectId(nextId);
          setVisitedProjects(vp => new Set([...vp, nextId]));
          return prev;
        });
        return;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addTab, closeTab, switchTab, addProject, activeProject, activeProjectId]);

  // ── Persistence ─────────────────────────────────────────────────────────────

  // Save state (debounced) whenever projects or activeProjectId change
  useEffect(() => {
    if (!initializedRef.current) return; // don't save before initial load
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      // Strip ptyId — PTYs are OS processes and always restart fresh; keep cwd
      const serialized = projects.map(p => ({
        ...p,
        tabs: p.tabs.map(({ ptyId: _ptyId, ...rest }) => rest),
      }));
      window.electronAPI.saveState({
        projects: serialized,
        activeProjectId,
        projectIdCounter,
        tabIdCounter,
      });
    }, 500);
  }, [projects, activeProjectId]);

  // ── Bootstrap ───────────────────────────────────────────────────────────────

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    window.electronAPI.loadState().then((saved) => {
      if (saved?.projects?.length > 0) {
        projectIdCounter = saved.projectIdCounter ?? saved.projects.length;
        tabIdCounter = saved.tabIdCounter ?? saved.projects.flatMap(p => p.tabs).length;
        const activeId = saved.activeProjectId ?? saved.projects[0].id;
        setProjects(saved.projects);
        setActiveProjectId(activeId);
        setVisitedProjects(new Set([activeId]));
      } else {
        addProject('Default', COLORS[0]);
      }
    });
  }, [addProject]);

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#1a1a1a' }}>
      <ProjectSidebar
        projects={projects.map(p => ({
          ...p,
          hasActivity: p.id !== activeProjectId && p.tabs.some(t => t.hasActivity),
        }))}
        activeProjectId={activeProjectId}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setVisitedProjects(prev => new Set([...prev, id]));
          setProjects(prev => prev.map(p => {
            if (p.id !== id) return p;
            return { ...p, tabs: p.tabs.map(t => t.id === p.activeTabId ? { ...t, hasActivity: false } : t) };
          }));
        }}
        onAddProject={() => addProject(undefined, COLORS[projectIdCounter % COLORS.length])}
        onRenameProject={renameProject}
        onDeleteProject={deleteProject}
        onColorChange={updateProjectColor}
        colors={COLORS}
      />

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {projects.length === 0 && (
          <div style={styles.emptyState}>
            Press Cmd+Shift+N to create a project
          </div>
        )}
        {projects.map(project => (
          <div
            key={project.id}
            style={{
              flex: 1,
              display: project.id === activeProjectId ? 'flex' : 'none',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <TabBar
              tabs={project.tabs.map(t => ({ ...t, hasActivity: t.id !== project.activeTabId && (t.hasActivity || false) }))}
              activeTabId={project.activeTabId}
              onSelectTab={switchTab}
              onCloseTab={closeTab}
              onNewTab={() => addTab(COLORS[tabIdCounter % COLORS.length])}
              onColorChange={updateTabColor}
              onRenameTab={renameTab}
              onToggleWatch={toggleTabWatch}
              tabColors={COLORS}
            />
            <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
              {visitedProjects.has(project.id) && project.tabs.map(tab => {
                const tabIsActive = tab.id === project.activeTabId && project.id === activeProjectId;
                return (
                  <div
                    key={tab.id}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: tab.id === project.activeTabId ? 'flex' : 'none',
                    }}
                  >
                    <FileBrowser
                      ptyId={tab.type !== 'editor' ? tab.ptyId : null}
                      tabColor={tab.color}
                      isActive={tabIsActive}
                      onCwdChange={(cwd) => updateTabCwd(project.id, tab.id, cwd)}
                      onOpenFile={openFileInTab}
                    />
                    <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                      {tab.type === 'editor' && tab.filePath ? (
                        <TextEditor
                          filePath={tab.filePath}
                          tabColor={tab.color}
                        />
                      ) : (
                        <Terminal
                          tabId={tab.id}
                          isActive={tabIsActive}
                          onPtyCreated={(ptyId) => updateTabPtyId(project.id, tab.id, ptyId)}
                          onClose={() => closeTab(tab.id)}
                          initialCwd={tab.cwd || null}
                          watched={tab.watched}
                          tabTitle={tab.title}
                          onActivity={() => setTabActivity(project.id, tab.id)}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
              {project.tabs.length === 0 && (
                <div style={styles.emptyState}>Press Cmd+T to open a new terminal</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const styles = {
  emptyState: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    height: '100%',
    color: '#555',
    fontSize: '14px',
  },
};
