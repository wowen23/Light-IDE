import React, { useEffect, useRef, useCallback } from 'react';
import { Terminal as XTerm } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';

export default function Terminal({ tabId, isActive, onPtyCreated, onClose, initialCwd }) {
  const containerRef = useRef(null);
  const xtermRef = useRef(null);
  const fitAddonRef = useRef(null);
  const ptyIdRef = useRef(null);
  const cleanupRef = useRef([]);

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
      scrollback: 10000,
      allowTransparency: false,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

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
        term.write(data);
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

  // Focus terminal when tab becomes active
  useEffect(() => {
    if (isActive && xtermRef.current) {
      setTimeout(() => {
        xtermRef.current && xtermRef.current.focus();
        if (fitAddonRef.current) {
          try { fitAddonRef.current.fit(); } catch (e) {}
        }
      }, 50);
    }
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

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        background: '#1a1a1a',
      }}
    />
  );
}
