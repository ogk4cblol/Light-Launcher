import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  FolderOpen,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  Edit3,
  ShieldCheck,
  Wrench
} from 'lucide-react';
import { LauncherStateSnapshot, SaveBackupEntry, SaveEntry } from '../../electron/services/types';

interface SavesViewProps {
  state: LauncherStateSnapshot;
  onToast: (msg: string) => void;
  onOpenSaveGarage?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SavesView: React.FC<SavesViewProps> = ({ state, onToast, onOpenSaveGarage }) => {
  const [saveRoot, setSaveRoot] = useState('');
  const [saves, setSaves] = useState<SaveEntry[]>([]);
  const [backups, setBackups] = useState<SaveBackupEntry[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await window.lightLauncher.listSaves();
    setSaveRoot(res.saveRoot);
    setSaves(res.saves);
    setBackups(res.backups);
  };

  useEffect(() => {
    load();
  }, [state.settings.larpDir, state.settings.customSaveDir, state.playtime.lastPlayedAt]);

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      onToast(okMsg);
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImportFolder = async () => {
    const dir = await window.lightLauncher.pickFolder('Select GTA VI Save Folder to Import');
    if (!dir) return;
    await run(() => window.lightLauncher.importSaves(dir), 'Imported save folder (previous saves backed up).');
  };

  const handleImportZip = async () => {
    const files = await window.lightLauncher.pickFiles('Select Save Backup ZIP to Import', ['zip']);
    if (!files || files.length === 0) return;
    await run(() => window.lightLauncher.importSaves(files[0]), 'Imported save archive (previous saves backed up).');
  };

  const handleRenameBackup = async (b: SaveBackupEntry) => {
    const next = window.prompt('Rename save backup:', b.name);
    if (!next || next === b.name) return;
    await run(() => window.lightLauncher.renameBackup(b.zipPath, next), 'Renamed save backup.');
  };

  const handleDeleteSave = async (s: SaveEntry) => {
    if (!window.confirm(`Delete active save container "${s.displayName}"? Make sure you have a backup first.`)) return;
    await run(() => window.lightLauncher.deleteSave(s.fullPath), 'Deleted save container.');
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Game Saves & Backups</h1>
          <p className="page-subtitle">
            Real GTA VI Xbox Connected Storage saves managed directly from LarpCity&apos;s active save directory.
          </p>
        </div>
        <div className="btn-row">
          <button className="btn" onClick={load} disabled={busy}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className="btn"
            disabled={!saveRoot}
            onClick={() => window.lightLauncher.openPath(saveRoot)}
          >
            <FolderOpen size={14} /> Open Saves Folder
          </button>
          {onOpenSaveGarage && (
            <button className="btn btn-primary" onClick={onOpenSaveGarage}>
              <Wrench size={14} /> Edit in Save Editor
            </button>
          )}
          <button
            className="btn"
            disabled={busy || saves.length === 0}
            onClick={() => run(() => window.lightLauncher.backupSaves('manual'), 'Full save backup created!')}
          >
            <Download size={14} /> Back Up All Saves
          </button>
        </div>
      </div>

      {/* Active Save Directory Info */}
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <ShieldCheck size={16} color="#86efac" /> Active Save Containers ({saves.length})
          </div>
          <div className="btn-row">
            <button className="btn" disabled={busy || state.gameRunning} onClick={handleImportFolder}>
              <Upload size={14} /> Import Folder
            </button>
            <button className="btn" disabled={busy || state.gameRunning} onClick={handleImportZip}>
              <Upload size={14} /> Import ZIP
            </button>
          </div>
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 12 }}>
          Active path: <code>{saveRoot || 'Not detected yet'}</code>
        </div>

        {saves.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            No save containers detected yet. Launch GTA VI once and save in-game, or import an existing save folder/ZIP.
          </div>
        ) : (
          saves.map((s) => (
            <div className="list-item" key={s.id}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {s.displayName}
                  <span className={`pill ${s.hasManifest ? 'ok' : 'warn'}`}>
                    {s.hasManifest ? 'Manifest Verified' : 'Unverified'}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  Container: <code>{s.containerName}</code> · {s.fileCount} files · {formatBytes(s.totalSizeBytes)} ·
                  Modified {new Date(s.lastModified).toLocaleString()}
                </div>
              </div>
              <div className="btn-row">
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => window.lightLauncher.backupSaves(`export_${s.saveType}`, s.fullPath),
                      `Exported ${s.displayName} to backups.`
                    )
                  }
                >
                  <Download size={13} /> Export ZIP
                </button>
                <button
                  className="btn btn-danger"
                  disabled={busy || state.gameRunning}
                  onClick={() => handleDeleteSave(s)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Backups */}
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Launcher-Managed Backups ({backups.length})</div>
          <button
            className="btn"
            onClick={() => window.lightLauncher.openPath(state.settings.backupDir)}
          >
            <FolderOpen size={14} /> Open Backup Folder
          </button>
        </div>
        {backups.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            No backups created yet. Backups are stored outside your runtime folder so updates or uninstalls never delete them.
          </div>
        ) : (
          backups.map((b) => (
            <div className="list-item" key={b.id}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{b.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {new Date(b.createdAt).toLocaleString()} · Reason: {b.reason} · Runtime: {b.runtimeVersion} ·{' '}
                  {b.consolePreset === 'series-s' ? 'Xbox Series S' : 'Xbox Series X'} · {b.fileCount} files ·{' '}
                  {formatBytes(b.sizeBytes)}
                </div>
              </div>
              <div className="btn-row">
                <button
                  className="btn"
                  disabled={busy || state.gameRunning}
                  onClick={() => {
                    if (window.confirm(`Restore backup "${b.name}"? A safety backup of your current saves will be created first.`)) {
                      run(() => window.lightLauncher.restoreBackup(b.zipPath), `Restored backup ${b.name}.`);
                    }
                  }}
                >
                  <RotateCcw size={13} /> Restore
                </button>
                <button className="btn" disabled={busy} onClick={() => handleRenameBackup(b)}>
                  <Edit3 size={13} /> Rename
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
