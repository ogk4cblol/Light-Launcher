import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, FolderOpen, Trash2, AlertOctagon, ShieldCheck, Power, CheckCircle2, FileText } from 'lucide-react';
import { CrashReport, LogEntry } from '../../electron/services/types';
import { ToggleSwitch } from './ToggleSwitch';
import { CustomSelect } from './ui/CustomSelect';

export const LogView: React.FC<{ logs: LogEntry[]; onClear: () => void; onToast: (m: string) => void }> = ({
  logs,
  onClear,
  onToast
}) => {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [logFilePath, setLogFilePath] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.lightLauncher.getLogs().then((r) => setLogFilePath(r.logFilePath));
  }, []);

  useEffect(() => {
    if (autoScroll && boxRef.current) {
      boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const filtered = logs.filter((l) => {
    if (levelFilter !== 'all' && l.level !== levelFilter) return false;
    if (search && !`${l.category} ${l.message}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const copyAll = () => {
    const text = filtered.map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] [${l.category}] ${l.message}`).join('\n');
    navigator.clipboard.writeText(text);
    onToast('Copied logs to clipboard.');
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Live Logs</h1>
          <p className="page-subtitle">Real-time launcher, download, runtime, mod, and game output.</p>
        </div>
        <div className="btn-row">
          <button className="btn" onClick={copyAll}><Copy size={14} /> Copy All</button>
          <button
            className="btn"
            onClick={async () => {
              const p = await window.lightLauncher.exportDiagnostics();
              if (p) onToast('Exported sanitized diagnostics.');
            }}
          >
            <Download size={14} /> Export
          </button>
          <button className="btn" disabled={!logFilePath} onClick={() => window.lightLauncher.openPath(logFilePath)}>
            <FolderOpen size={14} /> Open Log File
          </button>
          <button className="btn btn-danger" onClick={onClear}><Trash2 size={14} /> Clear</button>
        </div>
      </div>

      <div className="panel">
        <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center' }}>
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Search logs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <CustomSelect
            value={levelFilter}
            onChange={(v) => setLevelFilter(v as 'all' | 'info' | 'warn' | 'error')}
            options={[
              { value: 'all', label: 'All levels' },
              { value: 'info', label: 'Info' },
              { value: 'warn', label: 'Warnings' },
              { value: 'error', label: 'Errors' }
            ]}
            style={{ width: 150 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <span>Auto-scroll</span>
            <ToggleSwitch checked={autoScroll} onChange={setAutoScroll} ariaLabel="Auto-scroll logs" />
          </div>
        </div>

        <div className="log-box" ref={boxRef}>
          {filtered.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', padding: '12px 4px' }}>
              <FileText size={15} /> No matching log entries yet.
            </div>
          ) : (
            filtered.map((l) => (
              <div key={l.id} className={`log-line ${l.level}`}>
                <span style={{ color: 'var(--text-muted)' }}>[{l.timestamp.slice(11, 19)}]</span>{' '}
                <span style={{ color: '#c084fc' }}>[{l.category}]</span> {l.message}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const CrashView: React.FC<{
  crashes: CrashReport[];
  onVerify: () => void;
  onDisableMenyoo: () => void;
  onToast: (m: string) => void;
}> = ({ crashes, onVerify, onDisableMenyoo, onToast }) => {
  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Crash Reports & Diagnostics</h1>
          <p className="page-subtitle">
            Captures actual non-zero game exits, verified error signatures, and sanitized diagnostics.
          </p>
        </div>
        <div className="btn-row">
          <button className="btn" onClick={onVerify}><ShieldCheck size={14} /> Verify Files</button>
          <button className="btn" onClick={onDisableMenyoo}><Power size={14} /> Temporarily Disable Menyoo</button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              const p = await window.lightLauncher.exportDiagnostics();
              if (p) onToast('Exported sanitized diagnostics.');
            }}
          >
            <Download size={14} /> Export Sanitized Diagnostics
          </button>
        </div>
      </div>

      {crashes.length === 0 ? (
        <div
          className="panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            fontSize: 13.5,
            color: 'var(--text-secondary)',
            padding: 24
          }}
        >
          <CheckCircle2 size={24} color="#22c55e" style={{ flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>No crashes recorded</div>
            <div>
              If GTA VI or LarpCity exits unexpectedly, the exit code, GPU details, confirmed error signatures, and log
              excerpt will appear here automatically.
            </div>
          </div>
        </div>
      ) : (
        crashes.map((c) => (
          <div className="panel" key={c.id}>
            <div className="panel-header">
              <div className="panel-title">
                <AlertOctagon size={16} color="#fca5a5" /> Exit Code {c.exitCode ?? 'Unknown'} ·{' '}
                {new Date(c.timestamp).toLocaleString()}
              </div>
              <div className="btn-row">
                <button
                  className="btn"
                  onClick={() => {
                    navigator.clipboard.writeText(JSON.stringify(c, null, 2));
                    onToast('Copied crash report.');
                  }}
                >
                  <Copy size={13} /> Copy Report
                </button>
                {c.crashLogPath && (
                  <button className="btn" onClick={() => window.lightLauncher.openPath(c.crashLogPath!)}>
                    <FolderOpen size={13} /> Open crashes.log
                  </button>
                )}
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              Runtime: <strong>{c.runtimeVersion}</strong> · Preset: <strong>{c.consolePreset}</strong> · GPU:{' '}
              <strong>{c.gpuName}</strong>
            </div>
            <div style={{ fontSize: 13, marginBottom: 8 }}>
              <strong style={{ color: '#fca5a5' }}>Confirmed Errors:</strong>
              {c.confirmedErrors.map((e, i) => <div key={i}>• {e}</div>)}
            </div>
            {c.possibleCauses.length > 0 && (
              <div style={{ fontSize: 12.5, marginBottom: 8, color: 'var(--text-secondary)' }}>
                <strong>Possible Causes:</strong>
                {c.possibleCauses.map((e, i) => <div key={i}>• {e}</div>)}
              </div>
            )}
            {c.suggestions.length > 0 && (
              <div style={{ fontSize: 12.5, marginBottom: 10, color: '#86efac' }}>
                <strong>Suggested Fixes:</strong>
                {c.suggestions.map((e, i) => <div key={i}>• {e}</div>)}
              </div>
            )}
            {c.logExcerpt && (
              <div className="log-box" style={{ height: 150 }}>
                {c.logExcerpt}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
};
