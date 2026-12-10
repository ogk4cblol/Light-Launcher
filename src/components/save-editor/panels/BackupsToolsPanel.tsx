import React, { useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  History,
  Info,
  RotateCcw,
  ShieldCheck,
  Trash2,
  XCircle
} from 'lucide-react';
import { SaveBackupEntry } from '../../../../electron/services/types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { PillBadge } from '../../ui/StudioPrimitives';

interface BackupsToolsPanelProps {
  backups: SaveBackupEntry[];
  activeSaveDir: string;
  onRestoreBackup: (backup: SaveBackupEntry) => void;
  onRefreshBackups: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error', title?: string) => void;
  onRefreshLauncher?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const BackupsToolsPanel: React.FC<BackupsToolsPanelProps> = ({
  backups,
  activeSaveDir,
  onRestoreBackup,
  onRefreshBackups,
  onNotify,
  onRefreshLauncher
}) => {
  const [confirmClearCrashes, setConfirmClearCrashes] = useState(false);
  const [clearingCrashes, setClearingCrashes] = useState(false);

  const handleClearCrashes = async () => {
    setConfirmClearCrashes(false);
    setClearingCrashes(true);
    try {
      const res = (await window.lightLauncher.clearAllCrashes(true)) as {
        clearedCount?: number;
        removedLogFiles?: string[];
      };
      const count = res?.clearedCount ?? 0;
      const logs = res?.removedLogFiles?.length ?? 0;
      onNotify(
        `Cleared ${count} crash report(s)${logs > 0 ? ` and ${logs} crash log file(s)` : ''}.`,
        'success',
        'Crash Logs Cleared'
      );
      onRefreshLauncher?.();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'error', 'Clear Crashes Failed');
    } finally {
      setClearingCrashes(false);
    }
  };

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Backups &amp; Troubleshooting</h2>
          <p className="se-view-sub">
            Automatic snapshots are saved before any edited PC Port save is written. Restore any backup or clear crash logs below.
          </p>
        </div>
        <div className="se-btn-group">
          {activeSaveDir && (
            <button
              type="button"
              className="se-btn se-btn-ghost se-btn-sm"
              onClick={() => window.lightLauncher.openPath(activeSaveDir).catch((e) => onNotify(String(e), 'error'))}
            >
              <FolderOpen size={14} /> Open Save Folder
            </button>
          )}
          <button type="button" className="se-btn se-btn-ghost se-btn-sm" onClick={onRefreshBackups}>
            <History size={14} /> Refresh Backups
          </button>
        </div>
      </div>

      {/* Save Backups */}
      <section className="se-flat-section">
        <div className="se-flat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <ShieldCheck size={16} style={{ color: '#4ade80' }} />
            <div>
              <h3>Automatic &amp; Manual Save Backups</h3>
              <p>Restoring a backup replaces the active save directory with the selected snapshot.</p>
            </div>
          </div>
          <PillBadge tone={backups.length > 0 ? 'green' : 'neutral'}>{backups.length} backup(s)</PillBadge>
        </div>

        {backups.length === 0 ? (
          <div className="se-empty-inline">
            <span>No backups recorded yet. A safety backup is automatically created whenever you apply changes.</span>
          </div>
        ) : (
          <div className="se-backup-list">
            {backups.map((b) => (
              <div key={b.id} className="se-backup-row">
                <div>
                  <div className="se-backup-name">
                    {b.name}
                    <PillBadge tone="neutral">{b.reason}</PillBadge>
                  </div>
                  <div className="se-backup-meta">
                    {new Date(b.createdAt).toLocaleString()} · {b.fileCount} files · {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <div className="se-btn-group">
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => window.lightLauncher.openPath(b.zipPath).catch((e) => onNotify(String(e), 'error'))}
                  >
                    <FolderOpen size={13} /> Folder
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    onClick={() => onRestoreBackup(b)}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Maintenance & Crash Logs */}
      <section className="se-flat-section">
        <div className="se-flat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Trash2 size={16} style={{ color: '#f87171' }} />
            <div>
              <h3>Crash Logs &amp; Diagnostics Cleanup</h3>
              <p>Clear stored Light Launcher crash reports and runtime crash logs without touching saves or game files.</p>
            </div>
          </div>
          <button
            type="button"
            className="se-btn se-btn-danger se-btn-sm"
            disabled={clearingCrashes}
            onClick={() => setConfirmClearCrashes(true)}
          >
            <Trash2 size={13} /> {clearingCrashes ? 'Clearing...' : 'Clear Crash Logs'}
          </button>
        </div>
      </section>

      {/* Supported Platforms & Compatibility Matrix */}
      <section className="se-flat-section">
        <div className="se-flat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Info size={16} style={{ color: 'var(--se-accent-light)' }} />
            <div>
              <h3>Platform Compatibility Matrix</h3>
              <p>Supported GTA VI save container formats handled locally with ASAV v2 checksum signing.</p>
            </div>
          </div>
        </div>
        <div className="se-compat-grid">
          <div className="se-compat-item ok">
            <CheckCircle2 size={15} color="#4ade80" />
            <div>
              <strong>PC Port (LarpCity &amp; Darner)</strong>
              <span>Direct folder detection, 1-click Apply Changes, automatic backup, ASAV v2 signing.</span>
            </div>
          </div>
          <div className="se-compat-item ok">
            <CheckCircle2 size={15} color="#4ade80" />
            <div>
              <strong>Xbox Series X|S</strong>
              <span>Import Xbox save containers / .zip archives, edit all fields, export re-signed Xbox .zip.</span>
            </div>
          </div>
          <div className="se-compat-item ok">
            <CheckCircle2 size={15} color="#4ade80" />
            <div>
              <strong>PlayStation 5</strong>
              <span>Import PS5 chives.dat / Slayer saves &amp; containers, edit, export PS5 file or container .zip.</span>
            </div>
          </div>
          <div className="se-compat-item muted">
            <XCircle size={15} color="#94a3b8" />
            <div>
              <strong>Encrypted Cloud-Only / PS4</strong>
              <span>Unsupported — console cloud saves must be extracted via local container or decrypted JSAV first.</span>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearCrashes}
        title="Clear All Crash Reports & Logs?"
        description="Removes stored Light Launcher crash reports and runtime crash log files. Your game files, saves, and backups are never affected."
        confirmLabel="Clear Crash Logs"
        danger
        onConfirm={handleClearCrashes}
        onCancel={() => setConfirmClearCrashes(false)}
      />
    </div>
  );
};
