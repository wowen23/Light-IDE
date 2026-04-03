import React, { useState, useEffect } from 'react';
import { marked } from 'marked';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'js', 'jsx', 'ts', 'tsx', 'json', 'yaml', 'yml',
  'toml', 'sh', 'bash', 'zsh', 'py', 'rb', 'go', 'rs', 'c', 'h', 'cpp',
  'css', 'html', 'xml', 'svg', 'env', 'gitignore', 'dockerignore', 'sql',
  'ini', 'cfg', 'conf', 'log',
]);

export function isTextFile(fileName) {
  const ext = fileName.split('.').pop()?.toLowerCase();
  return TEXT_EXTENSIONS.has(ext) || !fileName.includes('.');
}

function isMarkdown(fileName) {
  const ext = fileName.split('.').pop()?.toLowerCase();
  return ext === 'md' || ext === 'markdown';
}

// Inject markdown styles once
let mdStylesInjected = false;
function injectMdStyles() {
  if (mdStylesInjected) return;
  mdStylesInjected = true;
  const el = document.createElement('style');
  el.textContent = `
    .md-body h1,h2,h3,h4,h5,h6{color:#e8e8e8;margin:1.2em 0 0.5em;font-weight:600}
    .md-body h1{font-size:1.8em;border-bottom:1px solid #2a2a2a;padding-bottom:.3em}
    .md-body h2{font-size:1.4em;border-bottom:1px solid #222;padding-bottom:.2em}
    .md-body h3{font-size:1.15em}
    .md-body p{margin:.6em 0}
    .md-body a{color:#4fc3f7;text-decoration:none}
    .md-body a:hover{text-decoration:underline}
    .md-body code{background:#2a2a2a;color:#ce93d8;padding:.1em .35em;border-radius:3px;font-family:monospace;font-size:.9em}
    .md-body pre{background:#1a1a1a;border:1px solid #2a2a2a;border-radius:5px;padding:12px 14px;overflow-x:auto;margin:.8em 0}
    .md-body pre code{background:none;padding:0;color:#ccc;font-size:.88em}
    .md-body blockquote{border-left:3px solid #444;margin:0;padding:.2em 1em;color:#777}
    .md-body ul,ol{padding-left:1.8em;margin:.5em 0}
    .md-body li{margin:.2em 0}
    .md-body hr{border:none;border-top:1px solid #2a2a2a;margin:1.2em 0}
    .md-body table{border-collapse:collapse;width:100%;margin:.8em 0}
    .md-body th,td{border:1px solid #2a2a2a;padding:.4em .8em;text-align:left}
    .md-body th{background:#222;color:#ddd}
    .md-body img{max-width:100%}
  `;
  document.head.appendChild(el);
}

export default function TextEditor({ filePath, tabColor }) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { injectMdStyles(); }, []);

  const fileName = filePath?.split('/').pop() ?? '';
  const accent = tabColor || '#4fc3f7';
  const md = isMarkdown(fileName);

  useEffect(() => {
    if (!filePath) return;
    setContent(null);
    setError(null);
    window.electronAPI.readFile(filePath)
      .then(setContent)
      .catch((err) => setError(err.message));
  }, [filePath]);

  if (error) {
    return (
      <div style={styles.container}>
        <div style={styles.errorMsg}>Failed to load file: {error}</div>
      </div>
    );
  }

  if (content === null) {
    return (
      <div style={styles.container}>
        <div style={styles.loading}>Loading…</div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={{ ...styles.header, borderLeftColor: accent }}>
        <span style={styles.fileName}>{fileName}</span>
        <span style={styles.filePath}>{filePath}</span>
      </div>
      <div style={styles.body}>
        {md ? (
          <div
            className="md-body"
            style={styles.markdown}
            dangerouslySetInnerHTML={{ __html: marked.parse(content) }}
          />
        ) : (
          <pre style={styles.plain}>{content}</pre>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    background: '#1e1e1e',
    overflow: 'hidden',
    height: '100%',
  },
  header: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '10px',
    padding: '7px 14px',
    borderBottom: '1px solid #2a2a2a',
    borderLeft: '3px solid #4fc3f7',
    flexShrink: 0,
  },
  fileName: {
    color: '#ddd',
    fontSize: '13px',
    fontFamily: 'monospace',
    fontWeight: 600,
  },
  filePath: {
    color: '#555',
    fontSize: '11px',
    fontFamily: 'monospace',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  body: {
    flex: 1,
    overflowY: 'auto',
    padding: '20px 28px',
  },
  plain: {
    margin: 0,
    color: '#ccc',
    fontSize: '13px',
    fontFamily: 'monospace',
    lineHeight: 1.6,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  markdown: {
    color: '#ccc',
    fontSize: '14px',
    lineHeight: 1.7,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    maxWidth: '800px',
  },
  loading: {
    color: '#555',
    fontSize: '13px',
    padding: '20px 28px',
    fontFamily: 'monospace',
  },
  errorMsg: {
    color: '#ff5f57',
    fontSize: '13px',
    padding: '20px 28px',
    fontFamily: 'monospace',
  },
};
