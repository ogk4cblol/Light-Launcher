import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { DownloadTask } from '../../../../electron/services/types';
import { PillBadge } from '../../ui/StudioPrimitives';

interface RuntimesPanelProps {
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error', title?: string) => void;
  onRefreshLauncher?: () => void;
}

interface RuntimeInspection {
  darner: {
    status: {
      installed: boolean;
      valid: boolean;
      installDir: string;
      exePath: string | null;
      installedVersion: string | null;
      exeSha256: string | null;
      exeSizeBytes: number;
      detectedExternally: boolean;
      gameExePresent: boolean;
      hasFsrDlls: boolean;
      hasD3d12Agility: boolean;
      dataDir: string;
      logsDir: string;
      missingItems: string[];
      conflicts: string[];
      detectedPaths: string[];
    };
    latestRelease: {
      tagName: string;
      name: string;
      body: string;
      publishedAt: string;
      htmlUrl: string;
      exeAsset: { name: string; size: number; downloadUrl: string } | null;
    } | null;
    releases: Array<{
      tagName: string;
      name: string;
      body: string;
      publishedAt: string;
      htmlUrl: string;
    }>;
    updateAvailable: boolean;
    fetchError: string | null;
    running: boolean;
  };
  larp: {
    installed: boolean;
    valid: boolean;
    installDir: string;
    installedVersion: string | null;
    gpuVendor: string;
    missingFiles: string[];
    detectedExternally: boolean;
    detectedPaths: string[];
    conflicts: string[];
    latestVersion: string | null;
    updateAvailable: boolean;
    plan: {
      resolvable: boolean;
      targetVersion: string;
      baseVersion: string | null;
      steps: Array<{ order: number; releaseTag: string; assetName: string; kind: string; size: number }>;
      totalDownloadBytes: number;
      warnings: string[];
      errorReason: string | null;
      releaseNotes: string;
      publishedAt: string;
      htmlUrl: string;
    };
    tags: Array<{ name: string; sha: string; htmlUrl: string }>;
    fetchError: string | null;
    running: boolean;
  };
  hardware: {
    gpuName: string;
    gpuVendor: string;
    osVersion: string;
  };
}

interface UninstallModalState {
  runtime: 'darner' | 'larp';
  title: string;
  installDir: string;
  itemsToRemove: string[];
  preservedItems: string[];
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function formatEta(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return 'Calculating...';
  if (seconds < 60) return `${Math.ceil(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `${mins}m ${secs}s left`;
}

const DarnerLogo: React.FC = () => (
  <svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="darnerG" x1="0" y1="0" x2="40" y2="40">
        <stop offset="0%" stopColor="#8b5cf6" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="11" fill="url(#darnerG)" fillOpacity="0.16" stroke="url(#darnerG)" strokeWidth="1.4" />
    <path d="M12 12H20.5C25.5 12 29 15.2 29 20C29 24.8 25.5 28 20.5 28H12V12Z" stroke="#c4b5fd" strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M16 17H20.2C22.4 17 23.8 18.2 23.8 20C23.8 21.8 22.4 23 20.2 23H16V17Z" fill="#7dd3fc" />
  </svg>
);

const LarpLogo: React.FC = () => (
  <svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="larpG" x1="0" y1="0" x2="40" y2="40">
        <stop offset="0%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#ec4899" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="11" fill="url(#larpG)" fillOpacity="0.16" stroke="url(#larpG)" strokeWidth="1.4" />
    <path d="M13 11V29H27" stroke="#f0abfc" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="25.5" cy="14.5" r="3.5" fill="#c084fc" />
  </svg>
);

export const RuntimesPanel: React.FC<RuntimesPanelProps> = ({ onNotify, onRefreshLauncher }) => {
  const [data, setData] = useState<RuntimeInspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [notesModal, setNotesModal] = useState<{ title: string; version: string; body: string; url?: string } | null>(null);
  const [uninstallModal, setUninstallModal] = useState<UninstallModalState | null>(null);

  const inspectAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = (await window.lightLauncher.inspectAllRuntimes()) as RuntimeInspection;
        setData(res);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : String(err), 'error', 'Runtime Scan Failed');
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    inspectAll(false);
    const unsub = window.lightLauncher.onDownloadsUpdate((tasks) => {
      setDownloads(tasks.filter((t) => t.status === 'downloading' || t.status === 'verifying' || t.status === 'extracting'));
    });
    return () => {
      unsub();
    };
  }, [inspectAll]);

  const darnerDownload = downloads.find((d) => d.label.toLowerCase().includes('darner'));
  const larpDownload = downloads.find((d) => d.label.toLowerCase().includes('larp'));

  // Darner Actions
  const handleDarnerInstallOrUpdate = async (mode: 'install' | 'update' | 'repair') => {
    setBusyAction(`darner-${mode}`);
    try {
      const manifest = await window.lightLauncher.darnerInstall();
      await inspectAll(true);
      onRefreshLauncher?.();
      const verb = mode === 'repair' ? 'repaired' : mode === 'update' ? 'updated' : 'installed';
      onNotify(
        `Darner ${manifest.version} ${verb} and verified successfully.`,
        'success',
        `Darner ${mode.charAt(0).toUpperCase() + mode.slice(1)} Complete`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Darner Operation Failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDarnerDeps = async (kind: 'fsr' | 'd3d12') => {
    setBusyAction(`darner-dep-${kind}`);
    try {
      await window.lightLauncher.darnerInstallDeps(kind);
      await inspectAll(true);
      onNotify(
        kind === 'fsr'
          ? 'AMD FidelityFX FSR 3 libraries verified and installed for Darner.'
          : 'Microsoft D3D12 Agility SDK verified and installed for Darner.',
        'success',
        'Dependencies Ready'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Dependency Install Failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDarnerVerify = async () => {
    setBusyAction('darner-verify');
    try {
      const res = (await window.lightLauncher.inspectAllRuntimes()) as RuntimeInspection;
      setData(res);
      if (res.darner.status.valid) {
        onNotify(
          `Darner (${res.darner.status.installedVersion || 'Installed'}) verified cleanly — executable & game files are intact.`,
          'success',
          'Darner Verified'
        );
      } else {
        onNotify(
          `Darner verification found missing items: ${res.darner.status.missingItems.join(', ')}.`,
          'warning',
          'Verification Warning'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const openDarnerUninstall = async () => {
    try {
      const preview = await window.lightLauncher.darnerUninstallPreview();
      setUninstallModal({
        runtime: 'darner',
        title: 'Uninstall Darner Runtime?',
        installDir: preview.installDir,
        itemsToRemove: preview.filesToRemove,
        preservedItems: preview.preservedItems
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Uninstall Check Failed');
    }
  };

  // LarpCity Actions
  const handleLarpInstallOrUpdate = async (mode: 'install' | 'update' | 'repair') => {
    setBusyAction(`larp-${mode}`);
    try {
      const manifest = await window.lightLauncher.installLarpPlan(data?.larp.plan?.targetVersion || undefined);
      await inspectAll(true);
      onRefreshLauncher?.();
      onNotify(
        `LarpCity ${manifest.finalVersion} ${mode === 'repair' ? 'repaired' : 'installed'} and verified.`,
        'success',
        'LarpCity Ready'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'LarpCity Operation Failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLarpLocalZips = async () => {
    try {
      const picked = await window.lightLauncher.pickFiles('Select LarpCity FULL and/or UPDATE ZIP packages', ['zip']);
      if (!picked || picked.length === 0) return;
      setBusyAction('larp-local');
      const manifest = await window.lightLauncher.installLarpLocalZips(picked);
      await inspectAll(true);
      onRefreshLauncher?.();
      onNotify(`Installed LarpCity ${manifest.finalVersion} from local package(s).`, 'success', 'LarpCity Installed');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Local Install Failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLarpVerify = async () => {
    setBusyAction('larp-verify');
    try {
      const res = await window.lightLauncher.verifyInstallation();
      await inspectAll(true);
      if (res.runtime.valid) {
        onNotify(
          `LarpCity ${res.runtime.version || ''} verified cleanly — all required runtime binaries are intact.`,
          'success',
          'LarpCity Verified'
        );
      } else {
        onNotify(
          `LarpCity is missing required files: ${res.runtime.missingFiles.join(', ')}.`,
          'warning',
          'Verification Warning'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const openLarpUninstall = async () => {
    try {
      const preview = await window.lightLauncher.larpUninstallPreview();
      setUninstallModal({
        runtime: 'larp',
        title: 'Uninstall LarpCity Runtime?',
        installDir: preview.installDir,
        itemsToRemove: preview.itemsToRemove,
        preservedItems: preview.preservedItems
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Uninstall Check Failed');
    }
  };

  const executeUninstall = async () => {
    if (!uninstallModal) return;
    const target = uninstallModal.runtime;
    setUninstallModal(null);
    setBusyAction(`${target}-uninstall`);
    try {
      if (target === 'darner') {
        const res = await window.lightLauncher.darnerUninstall();
        onNotify(
          `Safely removed ${res.removedFiles.length} Darner file(s). Game files, saves, backups, and LarpCity were preserved.`,
          'success',
          'Darner Uninstalled'
        );
      } else {
        const res = await window.lightLauncher.larpUninstall();
        onNotify(
          `Safely removed ${res.removedItems.length} LarpCity runtime item(s). Game files, saves, configs, and Darner were preserved.`,
          'success',
          'LarpCity Uninstalled'
        );
      }
      await inspectAll(true);
      onRefreshLauncher?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Uninstall Failed');
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="se-panel-loading">
        <Loader2 size={22} className="spin" />
        <span>Detecting Darner &amp; LarpCity runtimes and checking official releases...</span>
      </div>
    );
  }

  const darner = data?.darner;
  const larp = data?.larp;

  return (
    <div className="se-panel se-runtimes-panel">
      <div className="se-panel-head">
        <div>
          <h2>Runtime Management</h2>
          <p>
            Manage Darner and LarpCity side-by-side with automatic detection, live upstream checks,
            conflict protection, and manifest-safe uninstallation.
          </p>
        </div>
        <div className="se-panel-head-actions">
          {data?.hardware && (
            <PillBadge tone="muted">
              <Cpu size={12} /> {data.hardware.gpuName}
            </PillBadge>
          )}
          <button
            type="button"
            className="se-btn se-btn-ghost se-btn-sm"
            onClick={() => inspectAll(false)}
            disabled={loading || Boolean(busyAction)}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} /> Scan &amp; Check Updates
          </button>
        </div>
      </div>

      {/* Side-by-side Runtime Sections */}
      <div className="se-runtime-grid">
        {/* ================= DARNER ================= */}
        <section className="se-runtime-section">
          <div className="se-runtime-top">
            <div className="se-runtime-identity">
              <DarnerLogo />
              <div>
                <div className="se-runtime-name-row">
                  <h3>Darner</h3>
                  {darner?.status.installed ? (
                    <PillBadge tone={darner.status.valid ? 'success' : 'warning'}>
                      {darner.status.valid ? 'Installed & Verified' : 'Incomplete'}
                    </PillBadge>
                  ) : (
                    <PillBadge tone="muted">Not Installed</PillBadge>
                  )}
                  {darner?.status.detectedExternally && <PillBadge tone="info">Auto-Detected</PillBadge>}
                  {darner?.updateAvailable && <PillBadge tone="accent">Update Available</PillBadge>}
                </div>
                <span className="se-runtime-repo">git.gtahub.st/TrustNo1/Darner</span>
              </div>
            </div>
            <button
              type="button"
              className="se-icon-btn"
              title="Open official Darner releases"
              onClick={() => window.lightLauncher.openExternal('https://git.gtahub.st/TrustNo1/Darner/releases')}
            >
              <ExternalLink size={14} />
            </button>
          </div>

          <div className="se-runtime-meta">
            <div className="se-runtime-meta-item">
              <span>Installed Version</span>
              <strong>{darner?.status.installedVersion || 'None'}</strong>
            </div>
            <div className="se-runtime-meta-item">
              <span>Latest Compatible</span>
              <strong className="accent">
                {darner?.latestRelease?.tagName || (darner?.fetchError ? 'Unavailable' : 'Checking...')}
              </strong>
            </div>
            <div className="se-runtime-meta-item">
              <span>Package Size</span>
              <strong>
                {darner?.latestRelease?.exeAsset
                  ? formatBytes(darner.latestRelease.exeAsset.size)
                  : darner?.status.exeSizeBytes
                    ? formatBytes(darner.status.exeSizeBytes)
                    : '—'}
              </strong>
            </div>
          </div>

          <div className="se-runtime-path-row">
            <span className="se-runtime-path-label">Install Directory</span>
            <code className="se-runtime-path">{darner?.status.installDir || 'Not configured'}</code>
            {darner?.status.installDir && (
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-xs"
                onClick={() => window.lightLauncher.openPath(darner.status.installDir)}
              >
                <FolderOpen size={12} /> Open
              </button>
            )}
          </div>

          {/* Conflict / Error Banners */}
          {darner?.status.conflicts.map((c, idx) => (
            <div key={idx} className="se-runtime-alert warning">
              <AlertTriangle size={14} />
              <span>{c}</span>
            </div>
          ))}
          {darner?.fetchError && (
            <div className="se-runtime-alert info">
              <AlertTriangle size={14} />
              <span>{darner.fetchError}</span>
            </div>
          )}

          {/* Real-time download progress */}
          {darnerDownload && (
            <div className="se-runtime-progress">
              <div className="se-runtime-progress-head">
                <span>{darnerDownload.label}</span>
                <span>
                  {darnerDownload.percent.toFixed(0)}% · {formatBytes(darnerDownload.speedBytesPerSec)}/s ·{' '}
                  {formatEta(darnerDownload.etaSeconds)}
                </span>
              </div>
              <div className="se-runtime-progress-track">
                <div className="se-runtime-progress-fill" style={{ width: `${darnerDownload.percent}%` }} />
              </div>
            </div>
          )}

          {/* Optional Dependencies Status */}
          <div className="se-runtime-deps">
            <div className="se-runtime-dep-pill">
              <span className={`se-dot ${darner?.status.hasFsrDlls ? 'ok' : 'muted'}`} />
              <span>AMD FSR 3 DLLs</span>
              {darner?.status.installed && !darner.status.hasFsrDlls && (
                <button
                  type="button"
                  className="se-link-btn"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleDarnerDeps('fsr')}
                >
                  {busyAction === 'darner-dep-fsr' ? 'Fetching...' : 'Install'}
                </button>
              )}
            </div>
            <div className="se-runtime-dep-pill">
              <span className={`se-dot ${darner?.status.hasD3d12Agility ? 'ok' : 'muted'}`} />
              <span>D3D12 Agility</span>
              {darner?.status.installed && !darner.status.hasD3d12Agility && (
                <button
                  type="button"
                  className="se-link-btn"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleDarnerDeps('d3d12')}
                >
                  {busyAction === 'darner-dep-d3d12' ? 'Fetching...' : 'Install'}
                </button>
              )}
            </div>
          </div>

          <div className="se-runtime-actions">
            {!darner?.status.installed ? (
              <button
                type="button"
                className="se-btn se-btn-primary"
                disabled={Boolean(busyAction) || !darner?.latestRelease?.exeAsset}
                onClick={() => handleDarnerInstallOrUpdate('install')}
              >
                {busyAction === 'darner-install' ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
                Install Darner {darner?.latestRelease?.tagName || ''}
              </button>
            ) : (
              <>
                {darner.updateAvailable && (
                  <button
                    type="button"
                    className="se-btn se-btn-primary"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleDarnerInstallOrUpdate('update')}
                  >
                    {busyAction === 'darner-update' ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                    Update to {darner.latestRelease?.tagName}
                  </button>
                )}
                <button
                  type="button"
                  className="se-btn se-btn-ghost"
                  disabled={Boolean(busyAction) || darner.running}
                  onClick={() =>
                    window.lightLauncher
                      .darnerLaunch()
                      .then(() => onNotify('Launched GTA VI via Darner.', 'success', 'Darner Launched'))
                      .catch((e) => onNotify(e instanceof Error ? e.message : String(e), 'error', 'Launch Failed'))
                  }
                >
                  <Play size={14} /> {darner.running ? 'Running' : 'Launch'}
                </button>
                <button
                  type="button"
                  className="se-btn se-btn-ghost"
                  disabled={Boolean(busyAction)}
                  onClick={handleDarnerVerify}
                >
                  <ShieldCheck size={14} /> Verify
                </button>
                <button
                  type="button"
                  className="se-btn se-btn-ghost"
                  disabled={Boolean(busyAction) || !darner?.latestRelease?.exeAsset}
                  onClick={() => handleDarnerInstallOrUpdate('repair')}
                >
                  {busyAction === 'darner-repair' ? <Loader2 size={14} className="spin" /> : <Wrench size={14} />}
                  Repair
                </button>
                <button
                  type="button"
                  className="se-btn se-btn-danger-ghost"
                  disabled={Boolean(busyAction)}
                  onClick={openDarnerUninstall}
                >
                  <Trash2 size={14} /> Uninstall
                </button>
              </>
            )}
            {darner?.latestRelease && (
              <button
                type="button"
                className="se-btn se-btn-ghost"
                onClick={() =>
                  setNotesModal({
                    title: 'Darner Release Notes',
                    version: darner.latestRelease!.tagName,
                    body: darner.latestRelease!.body || 'No changelog details provided for this release.',
                    url: darner.latestRelease!.htmlUrl
                  })
                }
              >
                <FileText size={14} /> Release Notes
              </button>
            )}
          </div>
        </section>

        {/* ================= LARPCITY ================= */}
        <section className="se-runtime-section">
          <div className="se-runtime-top">
            <div className="se-runtime-identity">
              <LarpLogo />
              <div>
                <div className="se-runtime-name-row">
                  <h3>LarpCity</h3>
                  {larp?.installed ? (
                    <PillBadge tone={larp.valid ? 'success' : 'warning'}>
                      {larp.valid ? 'Installed & Verified' : 'Needs Repair'}
                    </PillBadge>
                  ) : (
                    <PillBadge tone="muted">Not Installed</PillBadge>
                  )}
                  {larp?.detectedExternally && <PillBadge tone="info">Auto-Detected</PillBadge>}
                  {larp?.updateAvailable && <PillBadge tone="accent">Update Available</PillBadge>}
                </div>
                <span className="se-runtime-repo">github.com/larpcity/larp</span>
              </div>
            </div>
            <button
              type="button"
              className="se-icon-btn"
              title="Open official LarpCity repository"
              onClick={() => window.lightLauncher.openExternal('https://github.com/larpcity/larp')}
            >
              <ExternalLink size={14} />
            </button>
          </div>

          <div className="se-runtime-meta">
            <div className="se-runtime-meta-item">
              <span>Installed Version</span>
              <strong>{larp?.installedVersion || (larp?.installed ? 'Detected' : 'None')}</strong>
            </div>
            <div className="se-runtime-meta-item">
              <span>Latest Upstream</span>
              <strong className="accent">{larp?.latestVersion || 'Checking...'}</strong>
            </div>
            <div className="se-runtime-meta-item">
              <span>GPU Build</span>
              <strong>{(larp?.gpuVendor || 'auto').toUpperCase()}</strong>
            </div>
          </div>

          <div className="se-runtime-path-row">
            <span className="se-runtime-path-label">Install Directory</span>
            <code className="se-runtime-path">{larp?.installDir || 'Not configured'}</code>
            {larp?.installDir && (
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-xs"
                onClick={() => window.lightLauncher.openPath(larp.installDir)}
              >
                <FolderOpen size={12} /> Open
              </button>
            )}
          </div>

          {larp?.conflicts.map((c, idx) => (
            <div key={idx} className="se-runtime-alert warning">
              <AlertTriangle size={14} />
              <span>{c}</span>
            </div>
          ))}

          {larp && !larp.plan.resolvable && (
            <div className="se-runtime-alert info">
              <Layers size={14} />
              <span>
                {larp.plan.errorReason ||
                  'Upstream currently publishes source tags without binary release assets. Use Import Local ZIPs for FULL/UPDATE packages.'}
              </span>
            </div>
          )}

          {larp?.plan.resolvable && larp.plan.steps.length > 0 && (
            <div className="se-runtime-chain">
              <span>Dependency Chain:</span>
              {larp.plan.steps.map((s) => (
                <PillBadge key={s.order} tone="muted">
                  {s.order}. {s.releaseTag} ({s.kind.toUpperCase()})
                </PillBadge>
              ))}
            </div>
          )}

          {larpDownload && (
            <div className="se-runtime-progress">
              <div className="se-runtime-progress-head">
                <span>{larpDownload.label}</span>
                <span>
                  {larpDownload.percent.toFixed(0)}% · {formatBytes(larpDownload.speedBytesPerSec)}/s ·{' '}
                  {formatEta(larpDownload.etaSeconds)}
                </span>
              </div>
              <div className="se-runtime-progress-track">
                <div className="se-runtime-progress-fill" style={{ width: `${larpDownload.percent}%` }} />
              </div>
            </div>
          )}

          <div className="se-runtime-actions">
            {larp?.plan.resolvable && (!larp.installed || larp.updateAvailable) && (
              <button
                type="button"
                className="se-btn se-btn-primary"
                disabled={Boolean(busyAction)}
                onClick={() => handleLarpInstallOrUpdate(larp.installed ? 'update' : 'install')}
              >
                {busyAction?.startsWith('larp-') ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
                {larp.installed ? `Update to ${larp.plan.targetVersion}` : `Install ${larp.plan.targetVersion}`}
              </button>
            )}
            <button
              type="button"
              className={`se-btn ${!larp?.plan.resolvable && !larp?.installed ? 'se-btn-primary' : 'se-btn-ghost'}`}
              disabled={Boolean(busyAction)}
              onClick={handleLarpLocalZips}
            >
              {busyAction === 'larp-local' ? <Loader2 size={14} className="spin" /> : <FileArchive size={14} />}
              Install / Repair from ZIP
            </button>
            {larp?.installed && (
              <>
                <button
                  type="button"
                  className="se-btn se-btn-ghost"
                  disabled={Boolean(busyAction)}
                  onClick={handleLarpVerify}
                >
                  <ShieldCheck size={14} /> Verify
                </button>
                {larp.plan.resolvable && (
                  <button
                    type="button"
                    className="se-btn se-btn-ghost"
                    disabled={Boolean(busyAction)}
                    onClick={() => handleLarpInstallOrUpdate('repair')}
                  >
                    <Wrench size={14} /> Repair
                  </button>
                )}
                <button
                  type="button"
                  className="se-btn se-btn-danger-ghost"
                  disabled={Boolean(busyAction)}
                  onClick={openLarpUninstall}
                >
                  <Trash2 size={14} /> Uninstall
                </button>
              </>
            )}
            <button
              type="button"
              className="se-btn se-btn-ghost"
              onClick={() =>
                setNotesModal({
                  title: 'LarpCity Release & Upstream Tags',
                  version: larp?.latestVersion || 'larpcity/larp',
                  body:
                    larp?.plan.releaseNotes ||
                    (larp?.tags.length
                      ? `Recent upstream tags on github.com/larpcity/larp:\n\n${larp.tags
                          .map((t) => `• ${t.name} (${t.sha})`)
                          .join('\n')}`
                      : 'No release notes available yet.'),
                  url: larp?.plan.htmlUrl || 'https://github.com/larpcity/larp/releases'
                })
              }
            >
              <FileText size={14} /> Release Notes
            </button>
          </div>
        </section>
      </div>

      {/* Release Notes Modal */}
      <AnimatePresence>
        {notesModal && (
          <motion.div
            className="se-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setNotesModal(null)}
          >
            <motion.div
              className="se-modal se-modal-wide"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="se-modal-head">
                <div>
                  <h3>{notesModal.title}</h3>
                  <span className="se-muted">{notesModal.version}</span>
                </div>
                <button type="button" className="se-icon-btn" onClick={() => setNotesModal(null)}>
                  <X size={16} />
                </button>
              </div>
              <pre className="se-release-notes-pre">{notesModal.body}</pre>
              <div className="se-modal-foot">
                {notesModal.url && (
                  <button
                    type="button"
                    className="se-btn se-btn-ghost"
                    onClick={() => window.lightLauncher.openExternal(notesModal.url!)}
                  >
                    <ExternalLink size={14} /> View Online
                  </button>
                )}
                <button type="button" className="se-btn se-btn-primary" onClick={() => setNotesModal(null)}>
                  Close
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Safe Uninstallation Confirmation Modal */}
      <AnimatePresence>
        {uninstallModal && (
          <motion.div
            className="se-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setUninstallModal(null)}
          >
            <motion.div
              className="se-modal se-modal-wide"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="se-modal-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <AlertTriangle size={18} color="#f87171" />
                  <h3>{uninstallModal.title}</h3>
                </div>
                <button type="button" className="se-icon-btn" onClick={() => setUninstallModal(null)}>
                  <X size={16} />
                </button>
              </div>

              <p className="se-modal-desc">
                Manifest-tracked safe uninstall from <code>{uninstallModal.installDir}</code>. Only runtime files
                below will be removed.
              </p>

              <div className="se-uninstall-columns">
                <div className="se-uninstall-col remove">
                  <h4>Will Be Removed ({uninstallModal.itemsToRemove.length})</h4>
                  <ul>
                    {uninstallModal.itemsToRemove.slice(0, 12).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                    {uninstallModal.itemsToRemove.length > 12 && (
                      <li>+{uninstallModal.itemsToRemove.length - 12} more runtime file(s)</li>
                    )}
                  </ul>
                </div>
                <div className="se-uninstall-col keep">
                  <h4>Safely Preserved</h4>
                  <ul>
                    {uninstallModal.preservedItems.map((item) => (
                      <li key={item}>
                        <CheckCircle2 size={12} /> {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="se-modal-foot">
                <button type="button" className="se-btn se-btn-ghost" onClick={() => setUninstallModal(null)}>
                  Cancel
                </button>
                <button type="button" className="se-btn se-btn-danger" onClick={executeUninstall}>
                  <Trash2 size={14} /> Confirm Safe Uninstall
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
