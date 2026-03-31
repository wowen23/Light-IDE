import React, { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';

export default function Terminal({ tabId, isActive, onPtyCreated, onClose, initialCwd, watched, tabTitle, onActivity }) {
  const containerRef = useRef(null);
  const xtermRef = useRef(null);
  const fitAddonRef = useRef(null);
  const ptyIdRef = useRef(null);
  const cleanupRef = useRef([]);
  const watchedRef = useRef(watched);
  const isActiveRef = useRef(isActive);
  const tabTitleRef = useRef(tabTitle);
  const onActivityRef = useRef(onActivity);
  const quietTimerRef = useRef(null);
  const isAtBottomRef = useRef(true);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  useEffect(() => { watchedRef.current = watched; }, [watched]);
  useEffect(() => { isActiveRef.current = isActive; }, [isActive]);
  useEffect(() => { tabTitleRef.current = tabTitle; }, [tabTitle]);
  useEffect(() => { onActivityRef.current = onActivity; }, [onActivity]);

  // Initialize xterm and PTY once on mount
  useEffect(() => {
    if (!containerRef.current) return;

    const term = new XTerm({
      theme: {
        background: '#1a1a1a',
        foreground: '#e0e0e0',
        cursor: '#e0e0e0',
        cursorAccent: '#1a1a1a',
        selectionBackground: '#4a4a6a',
        black: '#1a1a1a',
        red: '#ff5f57',
        green: '#5af78e',
        yellow: '#f3f99d',
        blue: '#57c7ff',
        magenta: '#ff6ac1',
        cyan: '#9aedfe',
        white: '#f1f1f0',
        brightBlack: '#686868',
        brightRed: '#ff5f57',
        brightGreen: '#5af78e',
        brightYellow: '#f3f99d',
        brightBlue: '#57c7ff',
        brightMagenta: '#ff6ac1',
        brightCyan: '#9aedfe',
        brightWhite: '#f1f1f0',
      },
      fontFamily: '"MesloLGS NF", "Cascadia Code", "Fira Code", "JetBrains Mono", "Menlo", "Courier New", monospace',
      fontSize: 13,
      lineHeight: 1.2,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 2000,
      allowTransparency: false,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    // Track whether viewport is at the bottom
    term.onScroll(() => {
      const buf = term.buffer.active;
      const atBottom = buf.viewportY >= buf.length - term.rows;
      isAtBottomRef.current = atBottom;
      setShowScrollBtn(!atBottom);
    });

    // Fit after a short delay to ensure the DOM is ready
    requestAnimationFrame(() => {
      try {
        fitAddon.fit();
      } catch (e) {
        // ignore
      }
    });

    // Create PTY
    const dims = fitAddon.proposeDimensions() || { cols: 80, rows: 24 };
    window.electronAPI.createPty({
      cols: dims.cols || 80,
      rows: dims.rows || 24,
      cwd: initialCwd || null,
    }).then((ptyId) => {
      ptyIdRef.current = ptyId;
      onPtyCreated(ptyId);

      // Focus terminal after PTY is created
      term.focus();
    }).catch((err) => {
      console.error('Failed to create PTY:', err);
    });

    // Send terminal input to PTY
    const dataDispose = term.onData((data) => {
      if (ptyIdRef.current !== null) {
        window.electronAPI.writePty(ptyIdRef.current, data);
      }
    });

    // Handle terminal resize
    const resizeDispose = term.onResize(({ cols, rows }) => {
      if (ptyIdRef.current !== null) {
        window.electronAPI.resizePty(ptyIdRef.current, cols, rows);
      }
    });

    // Listen for PTY data from main process
    const unsubData = window.electronAPI.onPtyData(({ ptyId, data }) => {
      if (ptyId === ptyIdRef.current) {
        // Auto-scroll to bottom if we were already at the bottom
        const shouldScroll = isAtBottomRef.current;
        term.write(data, () => {
          if (shouldScroll) term.scrollToBottom();
        });
        // Activity: notify parent when data arrives while tab is not visible
        if (!isActiveRef.current) {
          onActivityRef.current?.();
        }
        // Quiet-watch: if watching and terminal isn't visible, notify after 4s of silence
        if (watchedRef.current && !isActiveRef.current) {
          clearTimeout(quietTimerRef.current);
          quietTimerRef.current = setTimeout(() => {
            window.electronAPI.showNotification(
              'Terminal finished',
              `"${tabTitleRef.current}" has gone quiet`
            );
          }, 4000);
        }
      }
    });

    // Listen for PTY exit
    const unsubExit = window.electronAPI.onPtyExit(({ ptyId }) => {
      if (ptyId === ptyIdRef.current) {
        term.writeln('\r\n\x1b[2m[Process exited]\x1b[0m');
      }
    });

    cleanupRef.current = [
      () => dataDispose.dispose(),
      () => resizeDispose.dispose(),
      () => clearTimeout(quietTimerRef.current),
      unsubData,
      unsubExit,
    ];

    return () => {
      // Cleanup
      cleanupRef.current.forEach((fn) => { try { fn(); } catch (e) {} });
      if (ptyIdRef.current !== null) {
        window.electronAPI.killPty(ptyIdRef.current);
        ptyIdRef.current = null;
      }
      try { term.dispose(); } catch (e) {}
    };
  }, []); // Only run once on mount

  // Focus terminal when tab becomes active, scroll to bottom
  useEffect(() => {
    if (isActive && xtermRef.current) {
      setTimeout(() => {
        if (!xtermRef.current) return;
        xtermRef.current.focus();
        xtermRef.current.scrollToBottom();
        isAtBottomRef.current = true;
        setShowScrollBtn(false);
        if (fitAddonRef.current) {
          try { fitAddonRef.current.fit(); } catch (e) {}
        }
      }, 50);
    }
  }, [isActive]);

  // Keyboard shortcut: Cmd+End or Cmd+Down → scroll to bottom
  useEffect(() => {
    if (!isActive) return;
    const handleKeyDown = (e) => {
      if (e.metaKey && (e.key === 'End' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (xtermRef.current) {
          xtermRef.current.scrollToBottom();
          isAtBottomRef.current = true;
          setShowScrollBtn(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive]);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      if (isActive && fitAddonRef.current) {
        try { fitAddonRef.current.fit(); } catch (e) {}
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isActive]);

  const scrollToBottom = () => {
    if (xtermRef.current) {
      xtermRef.current.scrollToBottom();
      isAtBottomRef.current = true;
      setShowScrollBtn(false);
      xtermRef.current.focus();
    }
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          background: '#1a1a1a',
        }}
      />
      <button
        onClick={scrollToBottom}
        title="Scroll to bottom (Cmd+↓)"
        style={{
          position: 'absolute',
          bottom: '16px',
          right: '20px',
          background: 'rgba(40,40,40,0.92)',
          border: '1px solid #555',
          borderRadius: '6px',
          color: '#ccc',
          cursor: 'pointer',
          fontSize: '13px',
          padding: '4px 10px',
          backdropFilter: 'blur(4px)',
          zIndex: 10,
          lineHeight: 1.4,
          opacity: showScrollBtn ? 1 : 0.3,
          transition: 'opacity 0.15s',
        }}
      >
        ↓ bottom
      </button>
    </div>
  );
}
