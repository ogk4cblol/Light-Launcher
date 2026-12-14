import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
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
import { DownloadTask, RuntimeId, RuntimeReleaseOption } from '../../electron/services/types';
import { MODAL_BACKDROP_VARIANTS, MODAL_CARD_VARIANTS } from '../lib/motion';
import { CustomSelect } from './ui/CustomSelect';

export interface RuntimeInspection {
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
    availableReleases?: RuntimeReleaseOption[];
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
    availableReleases?: RuntimeReleaseOption[];
    tags: Array<{ name: string; sha: string; htmlUrl: string }>;
    fetchError: string | null;
    running: boolean;
  };
  vodka?: {
    installed: boolean;
    valid: boolean;
    installDir: string;
    installedVersion: string | null;
    missingFiles: string[];
    detectedExternally: boolean;
    latestVersion: string | null;
    updateAvailable: boolean;
    availableReleases?: RuntimeReleaseOption[];
    fetchError: string | null;
    running: boolean;
    dataDir: string;
    mods: Array<{ name: string; enabled: boolean; path: string }>;
    runtimes: Array<{ name: string; present: boolean; path: string }>;
  };
  larpAmd?: {
    installed: boolean;
    valid: boolean;
    installDir: string;
    installedVersion: string | null;
    gpuVendor: string;
    missingFiles: string[];
    detectedExternally: boolean;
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
    availableReleases?: RuntimeReleaseOption[];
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
  runtime: RuntimeId;
  title: string;
  installDir: string;
  itemsToRemove: string[];
  preservedItems: string[];
}

interface RuntimeManagerPanelProps {
  open: boolean;
  activeRuntime: RuntimeId;
  inspection: RuntimeInspection | null;
  loading: boolean;
  downloads: DownloadTask[];
  onClose: () => void;
  onSelectRuntime: (runtime: RuntimeId) => Promise<void>;
  onRefresh: (silent?: boolean) => Promise<void>;
  onOpenVersionsModal: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error', title?: string) => void;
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

export const DarnerIcon: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="llDarnerG" x1="0" y1="0" x2="40" y2="40">
        <stop offset="0%" stopColor="#8b5cf6" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="11" fill="url(#llDarnerG)" fillOpacity="0.16" stroke="url(#llDarnerG)" strokeWidth="1.4" />
    <path d="M12 12H20.5C25.5 12 29 15.2 29 20C29 24.8 25.5 28 20.5 28H12V12Z" stroke="#c4b5fd" strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M16 17H20.2C22.4 17 23.8 18.2 23.8 20C23.8 21.8 22.4 23 20.2 23H16V17Z" fill="#7dd3fc" />
  </svg>
);

export const LarpIcon: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="llLarpG" x1="0" y1="0" x2="40" y2="40">
        <stop offset="0%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#ec4899" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="11" fill="url(#llLarpG)" fillOpacity="0.16" stroke="url(#llLarpG)" strokeWidth="1.4" />
    <path d="M13 11V29H27" stroke="#f0abfc" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="25.5" cy="14.5" r="3.5" fill="#c084fc" />
  </svg>
);

export const LarpAmdIcon: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="llLarpAmdG" x1="0" y1="0" x2="40" y2="40">
        <stop offset="0%" stopColor="#ef4444" />
        <stop offset="100%" stopColor="#f97316" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="11" fill="url(#llLarpAmdG)" fillOpacity="0.16" stroke="url(#llLarpAmdG)" strokeWidth="1.4" />
    <path d="M12 11V29H24" stroke="#fca5a5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M21 12H29V20" stroke="#fb923c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function buildVersionSelectOptions(
  list: RuntimeReleaseOption[] | undefined,
  latestStableTag: string | null | undefined
): Array<{ value: string; label: string; badge?: string }> {
  const opts: Array<{ value: string; label: string; badge?: string }> = [
    {
      value: '__latest_stable__',
      label: latestStableTag ? `Latest Stable (${latestStableTag})` : 'Latest Stable',
      badge: 'Recommended'
    }
  ];
  if (!list || list.length === 0) return opts;
  for (const r of list.slice(0, 18)) {
    opts.push({
      value: r.tagName,
      label: r.tagName,
      badge: r.isLatestStable
        ? 'Stable'
        : r.isLatestPrerelease
          ? 'Latest Pre-Release'
          : r.prerelease
            ? 'Pre-Release'
            : 'Previous'
    });
  }
  return opts;
}

export const RuntimeManagerPanel: React.FC<RuntimeManagerPanelProps> = ({
  open,
  activeRuntime,
  inspection,
  loading,
  downloads,
  onClose,
  onSelectRuntime,
  onRefresh,
  onOpenVersionsModal,
  onNotify
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notesModal, setNotesModal] = useState<{ title: string; version: string; body: string; url?: string } | null>(null);
  const [uninstallModal, setUninstallModal] = useState<UninstallModalState | null>(null);
  const [selectedLarpVer, setSelectedLarpVer] = useState<string>('__latest_stable__');
  const [selectedLarpAmdVer, setSelectedLarpAmdVer] = useState<string>('__latest_stable__');
  const [selectedDarnerVer, setSelectedDarnerVer] = useState<string>('__latest_stable__');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (uninstallModal) setUninstallModal(null);
        else if (notesModal) setNotesModal(null);
        else onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, uninstallModal, notesModal, onClose]);

  const activeDownloads = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'verifying' || d.status === 'extracting'
  );

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Runtime Action Failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDarnerInstall = (mode: 'install' | 'update' | 'repair', explicitTag?: string) =>
    runAction(`darner-${mode}`, async () => {
      const targetVersion =
        explicitTag || (selectedDarnerVer !== '__latest_stable__' ? selectedDarnerVer : undefined);
      const manifest = await window.lightLauncher.darnerInstall(targetVersion ? { targetVersion } : undefined);
      await onRefresh(true);
      onNotify(
        `Darner ${manifest.version} ${mode === 'repair' ? 'repaired and verified' : mode === 'update' ? 'updated' : 'installed'} cleanly.`,
        'success',
        'Darner Ready'
      );
    });

  const handleDarnerDep = (kind: 'fsr' | 'd3d12') =>
    runAction(`darner-dep-${kind}`, async () => {
      const res = await window.lightLauncher.darnerInstallDeps(kind);
      await onRefresh(true);
      onNotify(
        res.ok
          ? `Installed Darner ${kind.toUpperCase()} dependency cleanly.`
          : res.output || `Darner ${kind.toUpperCase()} setup reported an issue.`,
        res.ok ? 'success' : 'warning',
        `Darner ${kind.toUpperCase()}`
      );
    });

  const handleLarpInstall = (mode: 'install' | 'update' | 'repair', explicitTag?: string) =>
    runAction(`larp-${mode}`, async () => {
      const targetTag =
        explicitTag || (selectedLarpVer !== '__latest_stable__' ? selectedLarpVer : undefined);
      const m = await window.lightLauncher.installLarpPlan(targetTag);
      await onRefresh(true);
      onNotify(
        `LarpCity ${m.finalVersion} ${mode === 'repair' ? 'repaired & reinstalled' : mode === 'update' ? 'updated' : 'installed'} cleanly from GitHub.`,
        'success',
        'LarpCity Ready'
      );
    });

  const handleLarpAmdInstall = (mode: 'install' | 'update' | 'repair', explicitTag?: string) =>
    runAction(`larp-amd-${mode}`, async () => {
      const targetTag =
        explicitTag || (selectedLarpAmdVer !== '__latest_stable__' ? selectedLarpAmdVer : undefined);
      const m = await window.lightLauncher.installLarpAmdPlan(targetTag);
      await onRefresh(true);
      onNotify(
        `LarpCity AMD ${m.finalVersion} ${mode === 'repair' ? 'repaired & reinstalled' : mode === 'update' ? 'updated' : 'installed'} cleanly from GitHub.`,
        'success',
        'LarpCity AMD Ready'
      );
    });

  const openUninstallPreview = (runtime: RuntimeId) =>
    runAction(`${runtime}-preview`, async () => {
      if (runtime === 'darner') {
        const preview = await window.lightLauncher.darnerUninstallPreview();
        setUninstallModal({
          runtime: 'darner',
          title: 'Uninstall Darner Runtime?',
          installDir: preview.installDir,
          itemsToRemove: preview.itemsToRemove,
          preservedItems: preview.preservedItems
        });
      } else if (runtime === 'larp-amd') {
        const preview = await window.lightLauncher.larpAmdUninstallPreview();
        setUninstallModal({
          runtime: 'larp-amd',
          title: 'Uninstall LarpCity AMD Runtime?',
          installDir: preview.installDir,
          itemsToRemove: preview.itemsToRemove,
          preservedItems: preview.preservedItems
        });
      } else {
        const preview = await window.lightLauncher.larpUninstallPreview();
        setUninstallModal({
          runtime: 'larpcity',
          title: 'Uninstall LarpCity Runtime?',
          installDir: preview.installDir,
          itemsToRemove: preview.itemsToRemove,
          preservedItems: preview.preservedItems
        });
      }
    });

  const confirmUninstall = async () => {
    if (!uninstallModal) return;
    const rt = uninstallModal.runtime;
    setUninstallModal(null);
    await runAction(`${rt}-uninstall`, async () => {
      if (rt === 'darner') {
        const res = await window.lightLauncher.darnerUninstall();
        await onRefresh(true);
        onNotify(
          `Removed ${res.removed.length} Darner item(s). Game files, saves, and other runtimes were preserved.`,
          'success',
          'Darner Uninstalled'
        );
      } else if (rt === 'larp-amd') {
        const res = await window.lightLauncher.larpAmdUninstall();
        await onRefresh(true);
        onNotify(
          `Removed ${res.removed.length} LarpCity AMD item(s). Game files, saves, and other runtimes were preserved.`,
          'success',
          'LarpCity AMD Uninstalled'
        );
      } else {
        const res = await window.lightLauncher.larpUninstall();
        await onRefresh(true);
        onNotify(
          `Removed ${res.removed.length} LarpCity item(s). Game files, saves, and other runtimes were preserved.`,
          'success',
          'LarpCity Uninstalled'
        );
      }
    });
  };

  const darner = inspection?.darner;
  const larp = inspection?.larp;
  const larpAmd = inspection?.larpAmd;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          style={{ zIndex: 9500 }}
          variants={MODAL_BACKDROP_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-card rt-manager-modal"
            variants={MODAL_CARD_VARIANTS}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="rt-manager-head">
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Runtime Manager</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  Install, update, repair, switch, and safely uninstall VODKA, LarpCity, LarpCity AMD, and Darner.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={loading || !!busyAction}
                  onClick={() => onRefresh(false)}
                >
                  <RefreshCw size={14} className={loading ? 'spin' : ''} /> Check for Updates
                </button>
                <button type="button" className="win-btn" onClick={onClose} title="Close">
                  <X size={16} />
                </button>
              </div>
            </div>

            {activeDownloads.length > 0 && (
              <div className="rt-dl-stack">
                {activeDownloads.map((dl) => (
                  <div key={dl.id} className="rt-dl-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
                      <strong>{dl.label}</strong>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {dl.percent}% · {formatBytes(dl.speedBytesPerSec)}/s · {formatEta(dl.etaSeconds)}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, dl.percent))}%` }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      <span>{dl.fileName}</span>
                      <span>
                        {formatBytes(dl.downloadedBytes)} / {formatBytes(dl.totalBytes)} ({dl.status})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {loading && !inspection ? (
              <div style={{ padding: '44px 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
                <Loader2 size={24} className="spin" style={{ marginBottom: 10 }} />
                <div>Inspecting installed runtimes and querying official release feeds...</div>
              </div>
            ) : (
              <div className="rt-cards-grid">
                {/* LARPCITY SECTION */}
                <section className={`rt-card ${activeRuntime === 'larpcity' ? 'active' : ''}`}>
                  <div className="rt-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                      <LarpIcon size={34} />
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>LarpCity</span>
                          {activeRuntime === 'larpcity' && <span className="pill ok">Active</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>github.com/larpcity/larp</div>
                      </div>
                    </div>
                    <span
                      className={`pill ${
                        larp?.updateAvailable
                          ? 'warn'
                          : larp?.valid
                            ? 'ok'
                            : larp?.installed
                              ? 'warn'
                              : ''
                      }`}
                    >
                      {larp?.updateAvailable
                        ? 'Update Available'
                        : larp?.valid
                          ? larp.detectedExternally
                            ? 'Detected (External)'
                            : 'Installed'
                          : larp?.installed
                            ? 'Incomplete'
                            : 'Not Installed'}
                    </span>
                  </div>

                  <div className="rt-meta-grid">
                    <div>
                      <span className="rt-meta-k">Installed Version</span>
                      <span className="rt-meta-v">{larp?.installedVersion || (larp?.installed ? 'Detected' : 'Not installed')}</span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Latest Stable</span>
                      <span className="rt-meta-v" style={{ color: '#c4b5fd' }}>
                        {larp?.latestVersion || 'Upstream check needed'}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Compatibility</span>
                      <span className="rt-meta-v">
                        {inspection?.hardware.gpuVendor.toUpperCase()} · {larp?.plan.resolvable ? `${larp.plan.steps.length} pkg chain` : 'Local ZIP ready'}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Install Directory</span>
                      <span className="rt-meta-v rt-path" title={larp?.installDir || 'Not configured'}>
                        {larp?.installDir || 'Not configured'}
                      </span>
                    </div>
                  </div>

                  {larp && larp.conflicts.length > 0 && (
                    <div className="rt-notice warn">
                      <AlertTriangle size={14} />
                      <span>{larp.conflicts[0]}</span>
                    </div>
                  )}

                  {larp && larp.missingFiles.length > 0 && (
                    <div className="rt-notice warn">
                      <AlertTriangle size={14} />
                      <span>Missing files: {larp.missingFiles.join(', ')}</span>
                    </div>
                  )}

                  {larp?.fetchError && (
                    <div className="rt-notice info">
                      <AlertTriangle size={14} />
                      <span>{larp.fetchError}</span>
                    </div>
                  )}

                  <div className="rt-ver-row">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span className="rt-meta-k" style={{ marginBottom: 4, display: 'block' }}>
                        Version to Install (Default: Latest Stable — Never Pre-Release)
                      </span>
                      <CustomSelect
                        value={selectedLarpVer}
                        onChange={setSelectedLarpVer}
                        options={buildVersionSelectOptions(larp?.availableReleases || [], larp?.latestVersion || null)}
                        ariaLabel="Select LarpCity version"
                        disabled={!!busyAction}
                      />
                    </div>
                    {selectedLarpVer !== '__latest_stable__' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ alignSelf: 'flex-end', whiteSpace: 'nowrap' }}
                        disabled={!!busyAction}
                        onClick={() => handleLarpInstall('install', selectedLarpVer)}
                      >
                        {busyAction?.startsWith('larp-') ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Install {selectedLarpVer}
                      </button>
                    )}
                  </div>

                  <div className="rt-btn-row">
                    {activeRuntime !== 'larpcity' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => onSelectRuntime('larpcity')}
                      >
                        <Play size={13} /> Switch to LarpCity
                      </button>
                    )}

                    {!larp?.valid ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => handleLarpInstall(larp?.installed ? 'repair' : 'install')}
                      >
                        {busyAction?.startsWith('larp-') ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        {larp?.installed ? 'Repair from GitHub' : 'Install Latest Stable'}
                      </button>
                    ) : larp.updateAvailable ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => handleLarpInstall('update', larp.latestVersion || undefined)}
                      >
                        {busyAction === 'larp-update' ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Update to {larp.latestVersion}
                      </button>
                    ) : null}

                    {larp?.installed && (
                      <button
                        type="button"
                        className="btn"
                        disabled={!!busyAction}
                        onClick={() => handleLarpInstall('repair')}
                        title="Download and reinstall the latest verified LarpCity build from github.com/larpcity/larp"
                      >
                        {busyAction === 'larp-repair' ? <Loader2 size={13} className="spin" /> : <Wrench size={13} />}
                        Repair / Reinstall
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn"
                      disabled={!!busyAction}
                      onClick={() =>
                        runAction('larp-verify', async () => {
                          const v = await window.lightLauncher.verifyInstallation('larpcity');
                          await onRefresh(true);
                          onNotify(
                            v.runtime.valid
                              ? `LarpCity ${v.runtime.version || ''} verified cleanly.`
                              : `Missing: ${v.runtime.missingFiles.join(', ') || 'larp.exe'}`,
                            v.runtime.valid ? 'success' : 'warning',
                            'LarpCity Verification'
                          );
                        })
                      }
                    >
                      <ShieldCheck size={13} /> Verify
                    </button>

                    <button type="button" className="btn" onClick={onOpenVersionsModal}>
                      <Layers size={13} /> Versions
                    </button>

                    <button
                      type="button"
                      className="btn"
                      disabled={!larp?.installDir}
                      onClick={() => larp?.installDir && window.lightLauncher.openPath(larp.installDir)}
                    >
                      <FolderOpen size={13} /> Folder
                    </button>

                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        setNotesModal({
                          title: 'LarpCity Release Notes',
                          version: larp?.latestVersion || larp?.installedVersion || 'Upstream',
                          body:
                            larp?.plan.releaseNotes ||
                            (larp?.tags.length
                              ? `Recent upstream tags:\n${larp.tags.map((t) => `• ${t.name}`).join('\n')}`
                              : 'No release notes published on GitHub for the latest tag.'),
                          url: larp?.plan.htmlUrl || 'https://github.com/larpcity/larp/releases'
                        })
                      }
                    >
                      <FileText size={13} /> Notes
                    </button>

                    {larp?.installed && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={!!busyAction || larp.running}
                        onClick={() => openUninstallPreview('larpcity')}
                      >
                        <Trash2 size={13} /> Uninstall
                      </button>
                    )}
                  </div>
                </section>

                {/* LARPCITY AMD SECTION */}
                <section className={`rt-card ${activeRuntime === 'larp-amd' ? 'active' : ''}`}>
                  <div className="rt-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                      <LarpAmdIcon size={34} />
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>LarpCity AMD</span>
                          {activeRuntime === 'larp-amd' && <span className="pill ok">Active</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>github.com/iceboerg00/larp-amd</div>
                      </div>
                    </div>
                    <span
                      className={`pill ${
                        larpAmd?.updateAvailable
                          ? 'warn'
                          : larpAmd?.valid
                            ? 'ok'
                            : larpAmd?.installed
                              ? 'warn'
                              : ''
                      }`}
                    >
                      {larpAmd?.updateAvailable
                        ? 'Update Available'
                        : larpAmd?.valid
                          ? larpAmd.detectedExternally
                            ? 'Detected (External)'
                            : 'Installed'
                          : larpAmd?.installed
                            ? 'Incomplete'
                            : 'Not Installed'}
                    </span>
                  </div>

                  <div className="rt-meta-grid">
                    <div>
                      <span className="rt-meta-k">Installed Version</span>
                      <span className="rt-meta-v">{larpAmd?.installedVersion || (larpAmd?.installed ? 'Detected' : 'Not installed')}</span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Latest Stable</span>
                      <span className="rt-meta-v" style={{ color: '#fda4af' }}>
                        {larpAmd?.latestVersion || 'Upstream check needed'}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Target Hardware</span>
                      <span className="rt-meta-v">
                        AMD-Optimized · {larpAmd?.plan.resolvable ? `${larpAmd.plan.steps.length} pkg` : 'GitHub Releases'}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Install Directory</span>
                      <span className="rt-meta-v rt-path" title={larpAmd?.installDir || 'Not configured'}>
                        {larpAmd?.installDir || 'Not configured'}
                      </span>
                    </div>
                  </div>

                  {larpAmd && larpAmd.missingFiles.length > 0 && (
                    <div className="rt-notice warn">
                      <AlertTriangle size={14} />
                      <span>Missing files: {larpAmd.missingFiles.join(', ')}</span>
                    </div>
                  )}

                  {larpAmd?.fetchError && (
                    <div className="rt-notice info">
                      <AlertTriangle size={14} />
                      <span>{larpAmd.fetchError}</span>
                    </div>
                  )}

                  <div className="rt-ver-row">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span className="rt-meta-k" style={{ marginBottom: 4, display: 'block' }}>
                        Version to Install (Default: Latest Stable — Never Pre-Release)
                      </span>
                      <CustomSelect
                        value={selectedLarpAmdVer}
                        onChange={setSelectedLarpAmdVer}
                        options={buildVersionSelectOptions(larpAmd?.availableReleases || [], larpAmd?.latestVersion || null)}
                        ariaLabel="Select LarpCity AMD version"
                        disabled={!!busyAction}
                      />
                    </div>
                    {selectedLarpAmdVer !== '__latest_stable__' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ alignSelf: 'flex-end', whiteSpace: 'nowrap' }}
                        disabled={!!busyAction}
                        onClick={() => handleLarpAmdInstall('install', selectedLarpAmdVer)}
                      >
                        {busyAction?.startsWith('larp-amd-') ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Install {selectedLarpAmdVer}
                      </button>
                    )}
                  </div>

                  <div className="rt-btn-row">
                    {activeRuntime !== 'larp-amd' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => onSelectRuntime('larp-amd')}
                      >
                        <Play size={13} /> Switch to LarpCity AMD
                      </button>
                    )}

                    {!larpAmd?.valid ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => handleLarpAmdInstall(larpAmd?.installed ? 'repair' : 'install')}
                      >
                        {busyAction?.startsWith('larp-amd-') ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        {larpAmd?.installed ? 'Repair from GitHub' : 'Install Latest Stable'}
                      </button>
                    ) : larpAmd.updateAvailable ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => handleLarpAmdInstall('update', larpAmd.latestVersion || undefined)}
                      >
                        {busyAction === 'larp-amd-update' ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Update to {larpAmd.latestVersion}
                      </button>
                    ) : null}

                    {larpAmd?.installed && (
                      <button
                        type="button"
                        className="btn"
                        disabled={!!busyAction}
                        onClick={() => handleLarpAmdInstall('repair')}
                        title="Download and reinstall the latest verified LarpCity AMD build from github.com/iceboerg00/larp-amd"
                      >
                        {busyAction === 'larp-amd-repair' ? <Loader2 size={13} className="spin" /> : <Wrench size={13} />}
                        Repair / Reinstall
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn"
                      disabled={!larpAmd?.installDir}
                      onClick={() => larpAmd?.installDir && window.lightLauncher.openPath(larpAmd.installDir)}
                    >
                      <FolderOpen size={13} /> Folder
                    </button>

                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        setNotesModal({
                          title: 'LarpCity AMD Release Notes',
                          version: larpAmd?.latestVersion || larpAmd?.installedVersion || 'Upstream',
                          body:
                            larpAmd?.plan.releaseNotes ||
                            (larpAmd?.availableReleases?.length
                              ? `Recent upstream releases:\n${larpAmd.availableReleases.map((t) => `• ${t.tagName}${t.prerelease ? ' (Pre-Release)' : ''}`).join('\n')}`
                              : 'No release notes published on GitHub for the latest tag.'),
                          url: larpAmd?.plan.htmlUrl || 'https://github.com/iceboerg00/larp-amd/releases'
                        })
                      }
                    >
                      <FileText size={13} /> Notes
                    </button>

                    {larpAmd?.installed && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={!!busyAction || larpAmd.running}
                        onClick={() => openUninstallPreview('larp-amd')}
                      >
                        <Trash2 size={13} /> Uninstall
                      </button>
                    )}
                  </div>
                </section>

                <section className={`rt-card ${activeRuntime === 'vodka' ? 'active' : ''}`}>
                  <div className="rt-card-head">
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>VODKA</span>
                        {activeRuntime === 'vodka' && <span className="pill ok">Active</span>}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>github.com/skuza-oss/vodka</div>
                    </div>
                    <span className={`pill ${inspection?.vodka?.valid ? 'ok' : ''}`}>
                      {inspection?.vodka?.updateAvailable ? 'Update Available' : inspection?.vodka?.valid ? 'Installed' : 'Not installed'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '8px 0' }}>
                    {inspection?.vodka?.installedVersion || 'Not installed'} · Latest {inspection?.vodka?.latestVersion || 'Checking...'}
                    <div className="rt-path" title={inspection?.vodka?.installDir}>{inspection?.vodka?.installDir || 'Not configured'}</div>
                    {inspection?.vodka?.fetchError && <div>{inspection.vodka.fetchError}</div>}
                    {inspection?.vodka?.missingFiles?.length ? <div>Missing: {inspection.vodka.missingFiles.join(', ')}</div> : null}
                  </div>
                  <div className="rt-btn-row">
                    {activeRuntime !== 'vodka' && (
                      <button type="button" className="btn btn-primary" disabled={!!busyAction} onClick={() => onSelectRuntime('vodka')}>
                        Switch to VODKA
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!!busyAction}
                      onClick={() =>
                        runAction('vodka-install', async () => {
                          const res = await window.lightLauncher.vodkaInstall();
                          await onRefresh(true);
                          onNotify(`Installed VODKA ${res.version}. The game was not started.`, 'success');
                        })
                      }
                    >
                      {inspection?.vodka?.installed ? 'Update / Repair' : 'Install Latest Stable'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={!!busyAction || !inspection?.vodka?.installed}
                      onClick={() =>
                        runAction('vodka-shaders', async () => {
                          const res = await window.lightLauncher.vodkaPrepareShaders();
                          onNotify(res.ok ? 'Shader preparation finished.' : `Shader preparation exited with ${res.code}.`, res.ok ? 'success' : 'warning');
                        })
                      }
                    >
                      Prepare Shaders
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={!!busyAction}
                      onClick={() =>
                        runAction('vodka-setup', async () => {
                          const checks = await window.lightLauncher.vodkaPcSetup();
                          const bad = checks.filter((c: { ok: boolean; label: string; detail: string }) => !c.ok);
                          onNotify(bad.length ? bad.map((c: { label: string; detail: string }) => `${c.label}: ${c.detail}`).join(' · ') : 'PC setup checks passed.', bad.length ? 'warning' : 'success');
                        })
                      }
                    >
                      PC Setup
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={!!busyAction}
                      onClick={() =>
                        runAction('vodka-saves', async () => {
                          const res = await window.lightLauncher.vodkaImportSaves();
                          onNotify(`Imported LarpCity saves into ${res.dest}.`, 'success');
                        })
                      }
                    >
                      Import LarpCity Saves
                    </button>
                    <button type="button" className="btn" onClick={() => window.lightLauncher.vodkaOpenMods()}>
                      Open Mods Folder
                    </button>
                    {inspection?.vodka?.installDir && (
                      <button type="button" className="btn" onClick={() => window.lightLauncher.openPath(inspection.vodka!.installDir)}>
                        Open Folder
                      </button>
                    )}
                  </div>
                  {(inspection?.vodka?.availableReleases || []).length > 1 && (
                    <div style={{ marginTop: 8 }}>
                      <CustomSelect
                        value={inspection?.vodka?.installedVersion || inspection?.vodka?.latestVersion || ''}
                        onChange={(tag) =>
                          runAction('vodka-version', async () => {
                            const res = await window.lightLauncher.vodkaInstall(tag);
                            await onRefresh(true);
                            onNotify(`Installed VODKA ${res.version}. The game was not started.`, 'success');
                          })
                        }
                        options={(inspection?.vodka?.availableReleases || []).map((r) => ({
                          value: r.tagName,
                          label: r.tagName,
                          description: r.isLatestStable ? 'Latest stable' : r.publishedAt
                        }))}
                      />
                    </div>
                  )}
                  {(inspection?.vodka?.runtimes || []).length > 0 && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                      Runtimes: {(inspection?.vodka?.runtimes || []).map((r) => `${r.name} ${r.present ? 'ready' : 'missing'}`).join(' · ')}
                    </div>
                  )}
                  {(inspection?.vodka?.mods || []).map((mod) => (
                    <div key={mod.path} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4 }}>
                      <span>{mod.name}</span>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          runAction('vodka-mod', async () => {
                            await window.lightLauncher.vodkaToggleMod(mod.path, !mod.enabled);
                            await onRefresh(true);
                          })
                        }
                      >
                        {mod.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </section>

                {/* DARNER SECTION */}
                <section className={`rt-card ${activeRuntime === 'darner' ? 'active' : ''}`}>
                  <div className="rt-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                      <DarnerIcon size={34} />
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>Darner</span>
                          {activeRuntime === 'darner' && <span className="pill ok">Active</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>git.gtahub.st/TrustNo1/Darner</div>
                      </div>
                    </div>
                    <span
                      className={`pill ${
                        darner?.updateAvailable
                          ? 'warn'
                          : darner?.status.valid
                            ? 'ok'
                            : darner?.status.installed
                              ? 'warn'
                              : ''
                      }`}
                    >
                      {darner?.updateAvailable
                        ? 'Update Available'
                        : darner?.status.valid
                          ? darner.status.detectedExternally
                            ? 'Detected (External)'
                            : 'Installed'
                          : darner?.status.installed
                            ? 'Incomplete'
                            : 'Not Installed'}
                    </span>
                  </div>

                  <div className="rt-meta-grid">
                    <div>
                      <span className="rt-meta-k">Installed Version</span>
                      <span className="rt-meta-v">
                        {darner?.status.installedVersion || (darner?.status.installed ? 'External build' : 'Not installed')}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Latest Stable</span>
                      <span className="rt-meta-v" style={{ color: '#7dd3fc' }}>
                        {darner?.latestRelease?.tagName || 'Offline / unavailable'}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Dependencies</span>
                      <span className="rt-meta-v">
                        FSR {darner?.status.hasFsrDlls ? 'Ready' : 'Optional'} · D3D12 {darner?.status.hasD3d12Agility ? 'Custom' : 'OS Native'}
                      </span>
                    </div>
                    <div>
                      <span className="rt-meta-k">Install Directory</span>
                      <span className="rt-meta-v rt-path" title={darner?.status.installDir || 'Resolved from game directory'}>
                        {darner?.status.installDir || 'Auto-resolved beside GTA VI'}
                      </span>
                    </div>
                  </div>

                  {darner && darner.status.conflicts.length > 0 && (
                    <div className="rt-notice warn">
                      <AlertTriangle size={14} />
                      <span>{darner.status.conflicts[0]}</span>
                    </div>
                  )}

                  {darner && darner.status.installed && darner.status.missingItems.length > 0 && (
                    <div className="rt-notice warn">
                      <AlertTriangle size={14} />
                      <span>Missing: {darner.status.missingItems.join(' · ')}</span>
                    </div>
                  )}

                  {darner?.fetchError && (
                    <div className="rt-notice info">
                      <AlertTriangle size={14} />
                      <span>{darner.fetchError}</span>
                    </div>
                  )}

                  <div className="rt-ver-row">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span className="rt-meta-k" style={{ marginBottom: 4, display: 'block' }}>
                        Version to Install (Default: Latest Stable — Never Pre-Release)
                      </span>
                      <CustomSelect
                        value={selectedDarnerVer}
                        onChange={setSelectedDarnerVer}
                        options={buildVersionSelectOptions(
                          darner?.availableReleases || [],
                          darner?.latestRelease?.tagName || null
                        )}
                        ariaLabel="Select Darner version"
                        disabled={!!busyAction}
                      />
                    </div>
                    {selectedDarnerVer !== '__latest_stable__' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ alignSelf: 'flex-end', whiteSpace: 'nowrap' }}
                        disabled={!!busyAction}
                        onClick={() => handleDarnerInstall('install', selectedDarnerVer)}
                      >
                        {busyAction?.startsWith('darner-') ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Install {selectedDarnerVer}
                      </button>
                    )}
                  </div>

                  <div className="rt-btn-row">
                    {activeRuntime !== 'darner' && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => onSelectRuntime('darner')}
                      >
                        <Play size={13} /> Switch to Darner
                      </button>
                    )}

                    {!darner?.status.installed ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => handleDarnerInstall('install')}
                      >
                        {busyAction === 'darner-install' ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Install Latest Stable
                      </button>
                    ) : darner.updateAvailable ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!!busyAction}
                        onClick={() => handleDarnerInstall('update', darner.latestRelease?.tagName)}
                      >
                        {busyAction === 'darner-update' ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                        Update to {darner.latestRelease?.tagName}
                      </button>
                    ) : null}

                    {darner?.status.installed && (
                      <>
                        <button
                          type="button"
                          className="btn"
                          disabled={!!busyAction}
                          onClick={() => handleDarnerInstall('repair')}
                        >
                          <Wrench size={13} /> Repair
                        </button>
                        <button
                          type="button"
                          className="btn"
                          disabled={!!busyAction}
                          onClick={() =>
                            runAction('darner-verify', async () => {
                              await onRefresh(true);
                              onNotify(
                                darner.status.valid
                                  ? `Darner verified cleanly (${formatBytes(darner.status.exeSizeBytes)} · SHA-256 ${darner.status.exeSha256?.slice(0, 12) || 'OK'}).`
                                  : `Darner issues: ${darner.status.missingItems.join(', ')}`,
                                darner.status.valid ? 'success' : 'warning',
                                'Darner Verification'
                              );
                            })
                          }
                        >
                          <ShieldCheck size={13} /> Verify
                        </button>
                        <button
                          type="button"
                          className="btn"
                          disabled={!!busyAction}
                          onClick={() => handleDarnerDep('fsr')}
                          title={
                            darner.status.hasFsrDlls
                              ? 'FSR DLLs already detected — click to refresh if needed'
                              : 'Download optional FSR DLLs via darner.exe get-fsr'
                          }
                        >
                          {darner.status.hasFsrDlls ? (
                            <CheckCircle2 size={13} color="#4ade80" />
                          ) : (
                            <Sparkles size={13} />
                          )}
                          {darner.status.hasFsrDlls ? 'FSR Installed' : 'Install FSR'}
                        </button>
                        <button
                          type="button"
                          className="btn"
                          disabled={!!busyAction}
                          onClick={() => handleDarnerDep('d3d12')}
                          title={
                            darner.status.hasD3d12Agility
                              ? 'D3D12 Agility SDK already detected — click to refresh if needed'
                              : 'Download optional D3D12 Agility SDK via darner.exe get-d3d12'
                          }
                        >
                          {darner.status.hasD3d12Agility ? (
                            <CheckCircle2 size={13} color="#4ade80" />
                          ) : (
                            <FileArchive size={13} />
                          )}
                          {darner.status.hasD3d12Agility ? 'D3D12 Installed' : 'Install D3D12'}
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => window.lightLauncher.openPath(darner.status.installDir)}
                        >
                          <FolderOpen size={13} /> Folder
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      className="btn"
                      onClick={() =>
                        setNotesModal({
                          title: 'Darner Release Notes',
                          version: darner?.latestRelease?.tagName || darner?.status.installedVersion || 'Latest',
                          body:
                            darner?.latestRelease?.body ||
                            'Official Darner releases are published at git.gtahub.st/TrustNo1/Darner/releases.',
                          url: darner?.latestRelease?.htmlUrl || 'https://git.gtahub.st/TrustNo1/Darner/releases/'
                        })
                      }
                    >
                      <FileText size={13} /> Notes
                    </button>

                    {darner?.status.installed && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={!!busyAction || darner.running}
                        onClick={() => openUninstallPreview('darner')}
                      >
                        <Trash2 size={13} /> Uninstall
                      </button>
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* Release Notes Modal */}
            <AnimatePresence>
              {notesModal && (
                <motion.div
                  className="modal-backdrop"
                  variants={MODAL_BACKDROP_VARIANTS}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  style={{ zIndex: 120 }}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) setNotesModal(null);
                  }}
                >
                  <motion.div className="modal-card" variants={MODAL_CARD_VARIANTS} style={{ width: 620 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: 16 }}>{notesModal.title}</h3>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{notesModal.version}</span>
                      </div>
                      <button type="button" className="win-btn" onClick={() => setNotesModal(null)}>
                        <X size={15} />
                      </button>
                    </div>
                    <div className="log-box" style={{ height: 280, whiteSpace: 'pre-wrap' }}>
                      {notesModal.body}
                    </div>
                    <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
                      {notesModal.url && (
                        <button type="button" className="btn" onClick={() => window.lightLauncher.openExternal(notesModal.url!)}>
                          <ExternalLink size={13} /> Open Upstream Release Page
                        </button>
                      )}
                      <button type="button" className="btn btn-primary" onClick={() => setNotesModal(null)}>
                        Close
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Safe Uninstall Confirmation Modal */}
            <AnimatePresence>
              {uninstallModal && (
                <motion.div
                  className="modal-backdrop"
                  variants={MODAL_BACKDROP_VARIANTS}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  style={{ zIndex: 130 }}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) setUninstallModal(null);
                  }}
                >
                  <motion.div className="modal-card" variants={MODAL_CARD_VARIANTS} style={{ width: 560 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8, color: '#fca5a5' }}>
                        <Trash2 size={16} /> {uninstallModal.title}
                      </h3>
                      <button type="button" className="win-btn" onClick={() => setUninstallModal(null)}>
                        <X size={15} />
                      </button>
                    </div>
                    <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 12 }}>
                      Target folder: <code>{uninstallModal.installDir}</code>
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                      <div className="panel" style={{ padding: 12, marginBottom: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#fca5a5', marginBottom: 6 }}>
                          Will Be Removed ({uninstallModal.itemsToRemove.length})
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxHeight: 150, overflowY: 'auto' }}>
                          {uninstallModal.itemsToRemove.length > 0 ? (
                            uninstallModal.itemsToRemove.map((it) => <div key={it}>• {it}</div>)
                          ) : (
                            <div>No removable runtime files listed.</div>
                          )}
                        </div>
                      </div>
                      <div className="panel" style={{ padding: 12, marginBottom: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#86efac', marginBottom: 6 }}>
                          Guaranteed Preserved
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxHeight: 150, overflowY: 'auto' }}>
                          {uninstallModal.preservedItems.map((it) => (
                            <div key={it} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <CheckCircle2 size={11} color="#4ade80" style={{ flexShrink: 0 }} />
                              <span>{it}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                      <button type="button" className="btn" onClick={() => setUninstallModal(null)}>
                        Cancel
                      </button>
                      <button type="button" className="btn btn-danger" onClick={confirmUninstall}>
                        <Trash2 size={13} /> Confirm Safe Uninstall
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
