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
  onNotify
}) => {
  const [deleteTarget, setDeleteTarget] = useState<SaveBackupEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setDeleting(true);
    try {
      await window.lightLauncher.saveEditorDeleteBackup(target.zipPath);
      onNotify(`Deleted backup "${target.name}".`, 'info', 'Backup Removed');
      onRefreshBackups();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'error', 'Delete Failed');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Backups &amp; Recovery</h2>
          <p className="se-view-sub">
            Safety snapshots are created automatically before applying edits, deleting saves, or restoring archives.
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
            <History size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Save Backups */}
      <section className="se-flat-section">
        <div className="se-flat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <ShieldCheck size={16} style={{ color: '#4ade80' }} />
            <div>
              <h3>Saved Snapshots</h3>
              <p>Restore any snapshot back to your active save directory or open its ZIP archive.</p>
            </div>
          </div>
          <PillBadge tone={backups.length > 0 ? 'green' : 'neutral'}>{backups.length} backup(s)</PillBadge>
        </div>

        {backups.length === 0 ? (
          <div className="se-empty-inline">
            <span>No backups recorded yet. A backup is created automatically whenever you apply changes or delete a save.</span>
          </div>
        ) : (
          <div className="se-backup-list">
            {backups.map((b) => (
              <div key={b.id} className="se-backup-row">
                <div>
                  <div className="se-backup-name">
                    {b.name}
                    <PillBadge tone="neutral">{b.reason}</PillBadge>
                    {b.runtimeVersion && b.runtimeVersion !== 'unknown' && (
                      <PillBadge tone="purple">{b.runtimeVersion}</PillBadge>
                    )}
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
                    <FolderOpen size={13} /> Open
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    onClick={() => onRestoreBackup(b)}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-danger se-btn-sm"
                    disabled={deleting}
                    onClick={() => setDeleteTarget(b)}
                    title="Delete backup archive"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Honest Format Compatibility Reference */}
      <section className="se-flat-section">
        <div className="se-flat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Info size={16} style={{ color: '#c4b5fd' }} />
            <div>
              <h3>Verified Save Format Support</h3>
              <p>Exact editing, transfer, and conversion capabilities implemented in Light Launcher.</p>
            </div>
          </div>
        </div>
        <div className="se-compat-grid">
          <div className="se-compat-item">
            <CheckCircle2 size={14} style={{ color: '#4ade80' }} />
            <div>
              <strong>PC Port (LarpCity, LarpCity AMD &amp; Darner)</strong>
              <span>Native ASAV v2 editing, checksum/HMAC re-signing, auto-backup, and direct apply.</span>
            </div>
          </div>
          <div className="se-compat-item">
            <CheckCircle2 size={14} style={{ color: '#4ade80' }} />
            <div>
              <strong>Xbox Series X|S (Xbox Live Cloud &amp; ASAV v2)</strong>
              <span>Direct Xbox Live Cloud pull &amp; send-back, local ASAV v2 import, and PC ↔ Xbox conversion.</span>
            </div>
          </div>
          <div className="se-compat-item">
            <CheckCircle2 size={14} style={{ color: '#4ade80' }} />
            <div>
              <strong>PlayStation 5 (Data Transfer / GarlicSaves / Slayer)</strong>
              <span>Direct LAN Data Transfer pull &amp; send-back, `chives.dat` / ASAV v1 import, and PC ↔ PS5 export.</span>
            </div>
          </div>
          <div className="se-compat-item">
            <XCircle size={14} style={{ color: '#f87171' }} />
            <div>
              <strong>Legacy Consoles (Xbox 360 / PS3) &amp; Unrecognized Files</strong>
              <span>GTA VI does not exist on Xbox 360 or PS3; unrecognized files are safely blocked to prevent corruption.</span>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Backup Archive?"
        message={deleteTarget ? `Permanently delete backup "${deleteTarget.name}" from disk?` : ''}
        confirmLabel="Delete Backup"
        danger={true}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
