import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  InstallPlan,
  InstalledRuntimeVersion,
  LauncherStateSnapshot,
  LauncherUpdateState
} from '../../electron/services/types';
import { MODAL_BACKDROP_VARIANTS, MODAL_CARD_VARIANTS } from '../lib/motion';
import { ToggleSwitch } from './ToggleSwitch';
import { CustomSelect } from './ui/CustomSelect';

function formatBytesMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatSpeedShort(bps: number): string {
  if (!bps || bps <= 0) return '';
  if (bps < 1048576) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${(bps / 1048576).toFixed(1)} MB/s`;
}

export const LauncherUpdateModal: React.FC<{
  update: LauncherUpdateState;
  onClose: () => void;
  onDownload: () => void;
  onInstall: () => void;
  onRetry: () => void;
  onSkip: () => void;
}> = ({ update, onClose, onDownload, onInstall, onRetry, onSkip }) => {
  const isRequired = Boolean(update.release?.required);
  const isDownloading = update.status === 'downloading' || update.status === 'verifying';
  const isReady = update.status === 'ready-to-install';
  const isFailed = update.status === 'failed' || update.status === 'offline';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRequired && !isDownloading) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isRequired, isDownloading, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      className="modal-backdrop"
      style={{ zIndex: 9600 }}
      variants={MODAL_BACKDROP_VARIANTS}
      initial="initial"
      animate="animate"
      exit="exit"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isRequired && !isDownloading) onClose();
      }}
    >
      <motion.div className="modal-card ll-update-modal" variants={MODAL_CARD_VARIANTS}>
        <div className="ll-update-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className={`ll-update-ico ${isRequired ? 'required' : isFailed ? 'error' : ''}`}>
              {isFailed ? <AlertTriangle size={18} /> : <Download size={18} />}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
                  {isFailed
                    ? 'Update Error'
                    : isReady
                      ? 'Update Verified & Ready'
                      : isRequired
                        ? 'Required Launcher Update'
                        : 'Light Launcher Update Available'}
                </h2>
                <span className={`pill ${isRequired ? 'err' : isReady ? 'ok' : ''}`}>
                  {isRequired ? 'Required' : isReady ? 'Verified' : 'Optional'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Ed25519 cryptographically signed release · Official Light Launcher Service
              </div>
            </div>
          </div>
          {!isRequired && (
            <button className="win-btn" onClick={onClose} aria-label="Close update dialog">
              <X size={16} />
            </button>
          )}
        </div>

        <div className="ll-version-strip">
          <div>
            <span className="ll-ver-label">Installed</span>
            <span className="ll-ver-val">v{update.currentVersion}</span>
          </div>
          <ArrowRight size={15} color="var(--text-muted)" />
          <div>
            <span className="ll-ver-label">Latest</span>
            <span className="ll-ver-val accent">v{update.latestVersion || update.release?.version || '—'}</span>
          </div>
          {update.release?.sizeBytes ? (
            <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
              <span className="ll-ver-label">Package Size</span>
              <span className="ll-ver-val">{formatBytesMB(update.release.sizeBytes)}</span>
            </div>
          ) : null}
        </div>

        {isDownloading && update.download && (
          <div className="ll-update-progress-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Loader2 size={13} className="spin" /> {update.download.stage || 'Downloading update...'}
              </span>
              <span>{update.download.percent.toFixed(0)}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(2, update.download.percent))}%` }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
              <span>
                {formatBytesMB(update.download.downloadedBytes)} / {formatBytesMB(update.download.totalBytes)}
              </span>
              <span>
                {formatSpeedShort(update.download.speedBytesPerSec)}
                {update.download.etaSeconds ? ` · ${Math.ceil(update.download.etaSeconds)}s left` : ''}
              </span>
            </div>
          </div>
        )}

        {isFailed && (
          <div className="rt-notice warn" style={{ marginBottom: 14 }}>
            <AlertTriangle size={15} />
            <span>{update.error || 'Could not reach the update service. Check your connection and retry.'}</span>
          </div>
        )}

        {update.release?.releaseNotes && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
              What&apos;s New
            </div>
            <div className="log-box" style={{ height: 150, marginBottom: 0 }}>
              {update.release.releaseNotes}
            </div>
          </div>
        )}

        <div className="btn-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#86efac' }}>
            <ShieldCheck size={14} /> SHA-256 + Ed25519 Signed
          </div>
          <div className="btn-row">
            {!isRequired && !isDownloading && !isFailed && (
              <>
                <button className="btn" onClick={onSkip}>Skip Version</button>
                <button className="btn" onClick={onClose}>Later</button>
              </>
            )}
            {isFailed && (
              <>
                <button className="btn" onClick={onClose}>Dismiss</button>
                <button className="btn btn-primary" onClick={onRetry}>
                  <RefreshCw size={14} /> Retry Update
                </button>
              </>
            )}
            {!isFailed && !isDownloading && !isReady && (
              <button className="btn btn-primary" onClick={onDownload}>
                <Download size={14} /> Download &amp; Verify
              </button>
            )}
            {isReady && (
              <button className="btn btn-primary" onClick={onInstall}>
                <Download size={14} /> Restart &amp; Install Now
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export const UpdateModal: React.FC<{
  plan: InstallPlan;
  currentVersion: string | null;
  onUpdateNow: () => void;
  onLater: () => void;
  onSkip: () => void;
}> = ({ plan, currentVersion, onUpdateNow, onLater, onSkip }) => {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <motion.div
      className="modal-backdrop"
      style={{ zIndex: 9550 }}
      variants={MODAL_BACKDROP_VARIANTS}
      initial="initial"
      animate="animate"
      exit="exit"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onLater();
      }}
    >
      <motion.div className="modal-card ll-update-modal" variants={MODAL_CARD_VARIANTS}>
        <div className="ll-update-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="ll-update-ico">
              <Download size={18} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>LarpCity Runtime Update</h2>
                <span className="pill">{plan.prerelease ? 'Pre-Release' : 'Stable'}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Direct GitHub release · github.com/larpcity/larp
              </div>
            </div>
          </div>
          <button className="win-btn" onClick={onLater} aria-label="Close"><X size={16} /></button>
        </div>

        <div className="ll-version-strip">
          <div>
            <span className="ll-ver-label">Installed</span>
            <span className="ll-ver-val">{currentVersion || 'None'}</span>
          </div>
          <ArrowRight size={15} color="var(--text-muted)" />
          <div>
            <span className="ll-ver-label">Latest GitHub</span>
            <span className="ll-ver-val accent">{plan.targetVersion}</span>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <span className="ll-ver-label">Download</span>
            <span className="ll-ver-val">{formatBytesMB(plan.totalDownloadBytes)}</span>
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
          Packages ({plan.steps.length}): {plan.steps.map((s) => `${s.assetName} [${s.kind.toUpperCase()}]`).join(' → ')}
        </div>

        {plan.releaseNotes && (
          <div className="log-box" style={{ height: 150, marginBottom: 16 }}>
            {plan.releaseNotes}
          </div>
        )}

        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onSkip}>Skip Version</button>
          <button className="btn" onClick={onLater}>Remind Me Later</button>
          {plan.htmlUrl && (
            <button className="btn" onClick={() => window.lightLauncher.openExternal(plan.htmlUrl)}>
              <ExternalLink size={13} /> GitHub Notes
            </button>
          )}
          <button className="btn btn-primary" onClick={onUpdateNow}>
            <Download size={14} /> Update Now
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export const VersionsModal: React.FC<{
  onClose: () => void;
  onToast: (m: string) => void;
  onRefresh: () => void;
}> = ({ onClose, onToast, onRefresh }) => {
  const [versions, setVersions] = useState<InstalledRuntimeVersion[]>([]);
  const [installingGithub, setInstallingGithub] = useState(false);

  const load = async () => {
    const list = await window.lightLauncher.listInstalledVersions();
    setVersions(list);
  };

  useEffect(() => {
    load();
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      className="modal-backdrop"
      style={{ zIndex: 9550 }}
      variants={MODAL_BACKDROP_VARIANTS}
      initial="initial"
      animate="animate"
      exit="exit"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div className="modal-card" variants={MODAL_CARD_VARIANTS}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={18} /> LarpCity Runtime Versions
          </h2>
          <button className="win-btn" onClick={onClose}><X size={16} /></button>
        </div>

        {versions.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
            No LarpCity installations detected yet.
          </div>
        ) : (
          versions.map((v) => (
            <div className="list-item" key={v.dir}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {v.version}
                  {v.isActive && <span className="pill ok">Active</span>}
                  {!v.valid && <span className="pill warn">Incomplete</span>}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {v.dir} · {v.gpuVendor.toUpperCase()}
                </div>
              </div>
              <div className="btn-row">
                {!v.isActive && (
                  <button
                    className="btn btn-primary"
                    onClick={async () => {
                      await window.lightLauncher.switchRuntimeVersion(v.dir);
                      onToast(`Switched active runtime to ${v.version}`);
                      onRefresh();
                      await load();
                    }}
                  >
                    Switch
                  </button>
                )}
                {!v.isActive && (
                  <button
                    className="btn btn-danger"
                    onClick={async () => {
                      try {
                        await window.lightLauncher.removeRuntimeVersion(v.dir);
                        onToast(`Removed ${v.version}`);
                        await load();
                      } catch (e) {
                        onToast(e instanceof Error ? e.message : String(e));
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))
        )}

        <div className="btn-row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
          <div className="btn-row">
            <button
              className="btn btn-primary"
              disabled={installingGithub}
              onClick={async () => {
                setInstallingGithub(true);
                try {
                  const m = await window.lightLauncher.installLarpPlan();
                  onToast(`Installed LarpCity ${m.finalVersion} from GitHub.`);
                  onRefresh();
                  await load();
                } catch (e) {
                  onToast(e instanceof Error ? e.message : String(e));
                } finally {
                  setInstallingGithub(false);
                }
              }}
            >
              {installingGithub ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
              Install Latest from GitHub
            </button>
            <button
              className="btn"
              onClick={async () => {
                const zips = await window.lightLauncher.pickFiles('Select LarpCity FULL / UPDATE ZIP(s)', ['zip']);
                if (!zips || zips.length === 0) return;
                try {
                  await window.lightLauncher.installLarpLocalZips(zips);
                  onToast('Installed LarpCity from local archive(s).');
                  onRefresh();
                  await load();
                } catch (e) {
                  onToast(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Local ZIP...
            </button>
          </div>
          <button className="btn" onClick={onClose}>Done</button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export const OnboardingWizard: React.FC<{
  state: LauncherStateSnapshot;
  onFinish: () => void;
  onToast: (m: string) => void;
  onRefresh: () => void;
}> = ({ state, onFinish, onToast, onRefresh }) => {
  const [step, setStep] = useState(1);
  const [installMenyoo, setInstallMenyoo] = useState(false);
  const [busy, setBusy] = useState(false);

  const pickGame = async () => {
    const dir = await window.lightLauncher.pickFolder('Select GTA VI Game Folder');
    if (dir) {
      await window.lightLauncher.updateSettings({ gameDir: dir });
      onRefresh();
    }
  };

  const pickLarp = async () => {
    const dir = await window.lightLauncher.pickFolder('Select Existing LarpCity Folder');
    if (dir) {
      await window.lightLauncher.updateSettings({ larpDir: dir });
      onRefresh();
    }
  };

  const finishSetup = async () => {
    setBusy(true);
    try {
      if (installMenyoo && state.runtimeValid && !state.menyoo.installed) {
        await window.lightLauncher.installMenyoo();
      }
      await window.lightLauncher.updateSettings({ onboardingCompleted: true });
      onRefresh();
      onFinish();
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      className="modal-backdrop"
      style={{ zIndex: 9550 }}
      variants={MODAL_BACKDROP_VARIANTS}
      initial="initial"
      animate="animate"
      exit="exit"
    >
      <motion.div className="modal-card" variants={MODAL_CARD_VARIANTS}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#c084fc', marginBottom: 6 }}>
          LIGHT LAUNCHER SETUP · STEP {step} OF 4
        </div>

        {step === 1 && (
          <>
            <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 10 }}>Welcome to Light Launcher</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
              Light Launcher configures LarpCity &amp; Darner, validates your GTA VI files, manages real game saves,
              tracks playtime, and installs Menyoo DX12 cleanly.
            </p>
            <div className="panel" style={{ marginBottom: 18 }}>
              <div className="panel-title" style={{ marginBottom: 8 }}><Cpu size={15} /> Detected Hardware</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                <div>GPU: <strong>{state.hardware.primaryGpu.name}</strong> ({Math.round(state.hardware.primaryGpu.vramMB / 1024)} GB VRAM)</div>
                <div>CPU: <strong>{state.hardware.cpuName}</strong> ({state.hardware.cpuCores} threads)</div>
                <div>RAM: <strong>{state.hardware.totalRamGB} GB</strong> · Free Disk: <strong>{state.hardware.diskFreeGB} GB</strong></div>
                <div style={{ color: '#86efac', marginTop: 4 }}>{state.hardware.recommendedReason}</div>
              </div>
            </div>
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-primary" onClick={() => setStep(2)}>Continue</button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10 }}>Locate Game &amp; LarpCity Runtime</h2>
            <div className="field" style={{ marginBottom: 14 }}>
              <label>GTA VI Game Directory (game_scarlett_master.exe)</label>
              <div className="path-row">
                <input className="input" value={state.settings.gameDir} readOnly placeholder="Select your GTA VI folder" />
                <button className="btn" onClick={pickGame}><FolderOpen size={14} /> Browse</button>
              </div>
              <div style={{ fontSize: 12, color: state.gameValidation.valid ? '#86efac' : '#fde68a' }}>
                {state.gameValidation.valid
                  ? `Valid GTA VI directory (${state.gameValidation.rpfCount} RPF archives found).`
                  : `Missing: ${state.gameValidation.missingRequired.slice(0, 3).join(', ')}`}
              </div>
            </div>

            <div className="field" style={{ marginBottom: 18 }}>
              <label>LarpCity Runtime Folder</label>
              <div className="path-row">
                <input className="input" value={state.settings.larpDir} readOnly placeholder="Select existing LarpCity folder or install from GitHub" />
                <button className="btn" onClick={pickLarp}><FolderOpen size={14} /> Import Folder</button>
              </div>
              <div style={{ fontSize: 12, color: state.runtimeValid ? '#86efac' : '#fde68a' }}>
                {state.runtimeValid
                  ? `LarpCity ${state.runtimeVersion || ''} verified and ready.`
                  : 'Select an existing folder or install directly from GitHub in the main Runtime Manager.'}
              </div>
            </div>

            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <button className="btn" onClick={() => setStep(1)}>Back</button>
              <button className="btn btn-primary" onClick={() => setStep(3)}>Continue</button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10 }}>Console Preset &amp; Optional Mods</h2>
            <div className="field" style={{ marginBottom: 16 }}>
              <label>Console Preset</label>
              <CustomSelect
                value={state.settings.consolePreset}
                onChange={(v) =>
                  window.lightLauncher.updateSettings({ consolePreset: v as 'series-x' | 'series-s' }).then(onRefresh)
                }
                options={[
                  {
                    value: 'series-x',
                    label: `Xbox Series X${state.hardware.recommendedConsole === 'series-x' ? ' (Recommended)' : ''}`
                  },
                  {
                    value: 'series-s',
                    label: `Xbox Series S${state.hardware.recommendedConsole === 'series-s' ? ' (Recommended)' : ''}`
                  }
                ]}
              />
            </div>
            <div className="toggle-row" style={{ marginBottom: 18 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={14} color="#c084fc" /> Install Menyoo DX12 Trainer
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {state.menyoo.installed
                    ? `Already installed (${state.menyoo.installedVersion}).`
                    : 'Downloads the latest official Menyoo DX12 release into every installed runtime.'}
                </div>
              </div>
              <ToggleSwitch
                disabled={state.menyoo.installed || !state.runtimeValid}
                checked={state.menyoo.installed || installMenyoo}
                onChange={setInstallMenyoo}
                ariaLabel="Install Menyoo DX12"
              />
            </div>
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <button className="btn" onClick={() => setStep(2)}>Back</button>
              <button className="btn btn-primary" onClick={() => setStep(4)}>Continue</button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={22} color="#22c55e" /> Ready to Play
            </h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 18 }}>
              Your paths, console preset, and automatic save backups are configured. You can change any option anytime
              from the SETTINGS tab.
            </p>
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <button className="btn" onClick={() => setStep(3)}>Back</button>
              <button className="btn btn-primary" disabled={busy} onClick={finishSetup}>
                {busy ? 'Finishing...' : 'Finish & Open Light Launcher'}
              </button>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>,
    document.body
  );
};
