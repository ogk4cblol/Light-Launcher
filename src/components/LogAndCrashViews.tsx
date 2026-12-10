import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FolderOpen,
  Trash2,
  AlertOctagon,
  ShieldCheck,
  Power,
  CheckCircle2,
  FileText,
  RefreshCw,
  Search,
  X
} from 'lucide-react';
import { CrashReport, LogEntry } from '../../electron/services/types';
import { ToggleSwitch } from './ToggleSwitch';
import { CustomSelect } from './ui/CustomSelect';
import { ConfirmDialog } from './ui/ConfirmDialog';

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

type CrashFilterMode = 'all' | 'confirmed' | 'nonzero' | 'haslog';

export const CrashView: React.FC<{
  crashes: CrashReport[];
  onVerify: () => void;
  onDisableMenyoo: () => void;
  onRefreshCrashes: () => Promise<CrashReport[]>;
  onDeleteCrash: (id: string) => Promise<void>;
  onClearAllCrashes: (includeRuntimeLogs: boolean) => Promise<void>;
  onToast: (m: string) => void;
}> = ({ crashes, onVerify, onDisableMenyoo, onRefreshCrashes, onDeleteCrash, onClearAllCrashes, onToast }) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<CrashFilterMode>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [includeRuntimeLogs, setIncludeRuntimeLogs] = useState(true);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return crashes.filter((c) => {
      if (filterMode === 'confirmed' && c.confirmedErrors.length === 0) return false;
      if (filterMode === 'nonzero' && (c.exitCode === 0 || c.exitCode == null)) return false;
      if (filterMode === 'haslog' && !c.crashLogPath) return false;
      if (!q) return true;
      const hay = [
        String(c.exitCode ?? ''),
        c.runtimeVersion,
        c.consolePreset,
        c.gpuName,
        ...c.confirmedErrors,
        ...c.possibleCauses,
        ...c.suggestions,
        c.logExcerpt
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [crashes, filterMode, search]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshCrashes();
      onToast('Refreshed crash logs.');
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e));
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportSingle = async (id: string) => {
    try {
      const saved = await window.lightLauncher.exportSingleCrash(id);
      if (saved) onToast(`Exported crash report to ${saved}`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e));
    }
  };

  const handleConfirmClearAll = async () => {
    setBusy(true);
    try {
      await onClearAllCrashes(includeRuntimeLogs);
      setClearModalOpen(false);
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteOne = async () => {
    if (!deleteTargetId) return;
    setBusy(true);
    try {
      await onDeleteCrash(deleteTargetId);
      setDeleteTargetId(null);
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Crash Reports &amp; Diagnostics</h1>
          <p className="page-subtitle">
            Inspect unexpected game exits, manage verified crash logs, and export sanitized diagnostics.
          </p>
        </div>
        <div className="btn-row">
          <button className="btn" disabled={refreshing || busy} onClick={handleRefresh}>
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} /> Refresh
          </button>
          <button
            className="btn"
            onClick={() => window.lightLauncher.openCrashDir().catch((e) => onToast(String(e)))}
          >
            <FolderOpen size={14} /> Open Crash Folder
          </button>
          <button
            className="btn"
            onClick={async () => {
              const p = await window.lightLauncher.exportDiagnostics();
              if (p) onToast('Exported sanitized diagnostics.');
            }}
          >
            <Download size={14} /> Export Bundle
          </button>
          <button
            className="btn btn-danger"
            disabled={crashes.length === 0 || busy}
            onClick={() => setClearModalOpen(true)}
          >
            <Trash2 size={14} /> Clear All
          </button>
        </div>
      </div>

      {/* Quick Diagnostic Actions + Search & Filter */}
      <div className="panel crash-toolbar-panel">
        <div className="crash-toolbar-row">
          <div className="crash-search-wrap">
            <Search size={14} className="crash-search-icon" />
            <input
              className="input crash-search-input"
              placeholder="Search exit code, runtime, GPU, or error signature..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" className="crash-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
                <X size={13} />
              </button>
            )}
          </div>
          <CustomSelect
            value={filterMode}
            onChange={(v) => setFilterMode(v as CrashFilterMode)}
            options={[
              { value: 'all', label: `All reports (${crashes.length})` },
              { value: 'confirmed', label: 'Confirmed errors only' },
              { value: 'nonzero', label: 'Non-zero exit codes' },
              { value: 'haslog', label: 'With runtime crash log' }
            ]}
            style={{ width: 205 }}
          />
          <button className="btn" onClick={onVerify}>
            <ShieldCheck size={14} /> Verify Files
          </button>
          <button className="btn" onClick={onDisableMenyoo}>
            <Power size={14} /> Disable Menyoo
          </button>
        </div>
      </div>

      {crashes.length === 0 ? (
        <div className="panel crash-empty-state">
          <div className="crash-empty-icon">
            <CheckCircle2 size={30} color="#4ade80" />
          </div>
          <div className="crash-empty-title">No crash reports recorded</div>
          <p className="crash-empty-desc">
            Everything looks healthy. If GTA VI, LarpCity, or Darner exits unexpectedly, the exit code, GPU details,
            verified error signatures, and log excerpt will appear here automatically.
          </p>
          <div className="btn-row" style={{ marginTop: 14, justifyContent: 'center' }}>
            <button className="btn" disabled={refreshing} onClick={handleRefresh}>
              <RefreshCw size={13} className={refreshing ? 'spin' : ''} /> Check for New Crash Logs
            </button>
            <button
              className="btn"
              onClick={() => window.lightLauncher.openCrashDir().catch((e) => onToast(String(e)))}
            >
              <FolderOpen size={13} /> Open Crash Directory
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="panel crash-empty-state">
          <div className="crash-empty-title">No crash reports match your filter</div>
          <p className="crash-empty-desc">
            Showing 0 of {crashes.length} recorded crash report(s). Clear your search or switch the filter to view all
            reports.
          </p>
          <button
            className="btn"
            style={{ marginTop: 12 }}
            onClick={() => {
              setSearch('');
              setFilterMode('all');
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        filtered.map((c) => (
          <div className="panel crash-report-card" key={c.id}>
            <div className="panel-header">
              <div className="panel-title">
                <AlertOctagon size={16} color="#fca5a5" />
                <span>
                  Exit Code {c.exitCode ?? 'Unknown'} · {new Date(c.timestamp).toLocaleString()}
                </span>
              </div>
              <div className="btn-row">
                <button
                  className="btn"
                  onClick={() => {
                    navigator.clipboard.writeText(JSON.stringify(c, null, 2));
                    onToast('Copied crash report to clipboard.');
                  }}
                >
                  <Copy size={13} /> Copy
                </button>
                <button className="btn" onClick={() => handleExportSingle(c.id)}>
                  <Download size={13} /> Export
                </button>
                {c.crashLogPath && (
                  <button
                    className="btn"
                    onClick={() => window.lightLauncher.openPath(c.crashLogPath!).catch((e) => onToast(String(e)))}
                  >
                    <FolderOpen size={13} /> Open Log
                  </button>
                )}
                <button
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => setDeleteTargetId(c.id)}
                  title="Delete this crash report"
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>

            <div className="crash-meta-strip">
              <span>
                Runtime: <strong>{c.runtimeVersion}</strong>
              </span>
              <span>
                Preset: <strong>{c.consolePreset}</strong>
              </span>
              <span>
                GPU: <strong>{c.gpuName}</strong>
              </span>
            </div>

            {c.confirmedErrors.length > 0 && (
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <strong style={{ color: '#fca5a5' }}>Confirmed Errors:</strong>
                {c.confirmedErrors.map((e, i) => (
                  <div key={i}>• {e}</div>
                ))}
              </div>
            )}

            {c.possibleCauses.length > 0 && (
              <div style={{ fontSize: 12.5, marginBottom: 8, color: 'var(--text-secondary)' }}>
                <strong>Possible Causes:</strong>
                {c.possibleCauses.map((e, i) => (
                  <div key={i}>• {e}</div>
                ))}
              </div>
            )}

            {c.suggestions.length > 0 && (
              <div style={{ fontSize: 12.5, marginBottom: 10, color: '#86efac' }}>
                <strong>Suggested Fixes:</strong>
                {c.suggestions.map((e, i) => (
                  <div key={i}>• {e}</div>
                ))}
              </div>
            )}

            {c.logExcerpt && (
              <div className="log-box" style={{ height: 150 }}>
                {c.logExcerpt.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')}
              </div>
            )}
          </div>
        ))
      )}

      {/* Clear All Crash Logs Confirmation Modal */}
      {clearModalOpen && (
        <div className="se-modal-backdrop" onClick={() => !busy && setClearModalOpen(false)}>
          <div className="se-modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="se-modal-head">
              <div>
                <h3>Clear All Crash Logs?</h3>
                <span className="se-muted">
                  This permanently removes {crashes.length} saved crash report{crashes.length === 1 ? '' : 's'} from
                  Light Launcher.
                </span>
              </div>
              <button type="button" className="se-icon-btn" onClick={() => !busy && setClearModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '16px 20px', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <p style={{ margin: '0 0 12px' }}>
                Only verified Light Launcher crash reports and runtime crash logs are touched. Game files, mods, and
                saves are never modified or deleted.
              </p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: 'var(--text-primary)' }}>
                <input
                  type="checkbox"
                  checked={includeRuntimeLogs}
                  onChange={(e) => setIncludeRuntimeLogs(e.target.checked)}
                />
                <span>Also delete verified runtime crash logs (crashes.log)</span>
              </label>
            </div>
            <div className="se-modal-foot">
              <button type="button" className="se-btn se-btn-ghost" disabled={busy} onClick={() => setClearModalOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="se-btn se-btn-danger"
                disabled={busy}
                onClick={handleConfirmClearAll}
              >
                <Trash2 size={14} /> {busy ? 'Clearing...' : 'Clear All Crash Logs'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Report Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        title="Delete Crash Report?"
        message="This removes the selected crash report from Light Launcher history. Game files and saves are unaffected."
        confirmLabel="Delete Report"
        danger
        onConfirm={handleConfirmDeleteOne}
        onCancel={() => !busy && setDeleteTargetId(null)}
      />
    </div>
  );
};
