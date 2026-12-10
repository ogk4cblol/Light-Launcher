import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle
} from 'lucide-react';
import {
  LauncherSettings,
  LauncherStateSnapshot,
  LauncherUpdateState
} from '../../electron/services/types';
import { ToggleSwitch } from './ToggleSwitch';

interface SettingsViewProps {
  state: LauncherStateSnapshot;
  launcherUpdate: LauncherUpdateState | null;
  initialCategory?: Category;
  onUpdate: (patch: Partial<LauncherSettings>) => Promise<void>;
  onToast: (msg: string) => void;
  onCheckUpdates: () => void;
}

export type Category = 'general' | 'appearance' | 'installation' | 'graphics' | 'updates' | 'saves' | 'advanced' | 'about';

function fmtBytes(b: number): string {
  if (!b || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  launcherUpdate,
  initialCategory,
  onUpdate,
  onToast,
  onCheckUpdates
}) => {
  const [cat, setCat] = useState<Category>(initialCategory || 'updates');
  const [showNotes, setShowNotes] = useState(false);
  const s = state.settings;

  useEffect(() => {
    if (initialCategory) setCat(initialCategory);
  }, [initialCategory]);

  const pickAndSet = async (key: keyof LauncherSettings, title: string) => {
    const dir = await window.lightLauncher.pickFolder(title);
    if (!dir) return;
    await onUpdate({ [key]: dir } as Partial<LauncherSettings>);
    onToast(`Updated ${title}.`);
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            All graphics and runtime settings write directly to LarpCity&apos;s real configuration files.
          </p>
        </div>
      </div>

      <div className="btn-row">
        {(['general', 'appearance', 'installation', 'graphics', 'updates', 'saves', 'advanced', 'about'] as Category[]).map((c) => (
          <button
            key={c}
            className={`btn ${cat === c ? 'btn-primary' : ''}`}
            onClick={() => setCat(c)}
            style={{ textTransform: 'capitalize' }}
          >
            {c}
          </button>
        ))}
      </div>

      {cat === 'appearance' && (
        <div className="panel">
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div className="field">
              <label>Accent Color</label>
              <select
                className="select"
                value={s.uiAccent || 'purple'}
                onChange={(e) => onUpdate({ uiAccent: e.target.value as LauncherSettings['uiAccent'] })}
              >
                <option value="purple">Violet Purple (Default)</option>
                <option value="blue">Electric Blue</option>
                <option value="pink">Vice Magenta</option>
                <option value="amber">Sunset Amber</option>
              </select>
            </div>
            <div className="field">
              <label>Layout Density</label>
              <select
                className="select"
                value={s.uiDensity || 'comfortable'}
                onChange={(e) => onUpdate({ uiDensity: e.target.value as LauncherSettings['uiDensity'] })}
              >
                <option value="comfortable">Comfortable (1280×800+)</option>
                <option value="compact">Compact</option>
              </select>
            </div>
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Reduced motion</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Minimize page transitions and interface animations.</div>
            </div>
            <ToggleSwitch
              checked={Boolean(s.reducedMotion)}
              onChange={(v) => onUpdate({ reducedMotion: v })}
              ariaLabel="Reduced motion"
            />
          </div>
        </div>
      )}

      {cat === 'general' && (
        <div className="panel">
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Launch on Windows startup</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Start Light Launcher automatically when you sign in.</div>
            </div>
            <ToggleSwitch
              checked={s.launchOnStartup}
              onChange={(v) => onUpdate({ launchOnStartup: v })}
              ariaLabel="Launch on Windows startup"
            />
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Minimize launcher when playing</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Minimize Light Launcher automatically when GTA VI starts.</div>
            </div>
            <ToggleSwitch
              checked={s.minimizeOnPlay}
              onChange={(v) => onUpdate({ minimizeOnPlay: v })}
              ariaLabel="Minimize launcher when playing"
            />
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Remember window size & position</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Restore window dimensions between sessions.</div>
            </div>
            <ToggleSwitch
              checked={s.rememberWindowSize}
              onChange={(v) => onUpdate({ rememberWindowSize: v })}
              ariaLabel="Remember window size"
            />
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Skip game intro video (-skipToIIS)</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Matches LarpCity&apos;s default fast boot behavior.</div>
            </div>
            <ToggleSwitch
              checked={s.skipIntro}
              onChange={(v) => onUpdate({ skipIntro: v })}
              ariaLabel="Skip game intro video"
            />
          </div>
        </div>
      )}

      {cat === 'installation' && (
        <div className="panel">
          <div className="form-grid">
            <div className="field">
              <label>GTA VI Game Directory (game_scarlett_master.exe)</label>
              <div className="path-row">
                <input className="input" value={s.gameDir} readOnly title={s.gameDir} />
                <button className="btn" onClick={() => pickAndSet('gameDir', 'Select GTA VI Game Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
            <div className="field">
              <label>Active LarpCity Runtime Directory</label>
              <div className="path-row">
                <input className="input" value={s.larpDir} readOnly title={s.larpDir} />
                <button className="btn" onClick={() => pickAndSet('larpDir', 'Select LarpCity Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
            <div className="field">
              <label>Download Cache Directory</label>
              <div className="path-row">
                <input className="input" value={s.downloadCacheDir} readOnly title={s.downloadCacheDir} />
                <button className="btn" onClick={() => pickAndSet('downloadCacheDir', 'Select Download Cache Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
            <div className="field">
              <label>Save Backup Directory</label>
              <div className="path-row">
                <input className="input" value={s.backupDir} readOnly title={s.backupDir} />
                <button className="btn" onClick={() => pickAndSet('backupDir', 'Select Backup Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
          </div>
          <div className="btn-row" style={{ marginTop: 16 }}>
            <button
              className="btn btn-primary"
              onClick={async () => {
                const res = await window.lightLauncher.verifyInstallation();
                onToast(
                  `Game: ${res.game.valid ? 'Valid' : 'Missing files'} · Runtime: ${res.runtime.valid ? res.runtime.version || 'Valid' : 'Missing files'}`
                );
              }}
            >
              <ShieldCheck size={14} /> Verify Installation
            </button>
            <button
              className="btn"
              onClick={async () => {
                const zips = await window.lightLauncher.pickFiles('Select LarpCity FULL / UPDATE ZIP(s)', ['zip']);
                if (!zips || zips.length === 0) return;
                try {
                  await window.lightLauncher.installLarpLocalZips(zips);
                  onToast('Installed LarpCity from local ZIP(s).');
                } catch (e) {
                  onToast(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <Download size={14} /> Install LarpCity from Local ZIP(s)
            </button>
          </div>
        </div>
      )}

      {cat === 'graphics' && (
        <div className="panel">
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 14 }}>
            Only verified options supported by LarpCity&apos;s <code>options.ini</code> and <code>settings.ini</code> are shown.
          </p>
          <div className="form-grid">
            <div className="field">
              <label>Console Preset</label>
              <select
                className="select"
                value={s.consolePreset}
                onChange={(e) => onUpdate({ consolePreset: e.target.value as 'series-x' | 'series-s' })}
              >
                <option value="series-x">Xbox Series X (6236 MB default budget)</option>
                <option value="series-s">Xbox Series S (3977 MB default budget)</option>
              </select>
            </div>
            <div className="field">
              <label>Preferred GPU Variant</label>
              <select
                className="select"
                value={s.preferredGpuVendor}
                onChange={(e) => onUpdate({ preferredGpuVendor: e.target.value as LauncherSettings['preferredGpuVendor'] })}
              >
                <option value="auto">Auto ({state.hardware.recommendedGpuBuild.toUpperCase()})</option>
                <option value="nvidia">NVIDIA</option>
                <option value="amd">AMD</option>
                <option value="intel">Intel Arc</option>
              </select>
            </div>
            <div className="field">
              <label>Frame Rate Target (options.ini)</label>
              <select
                className="select"
                value={s.frameRate}
                onChange={(e) => onUpdate({ frameRate: e.target.value as '30' | '40' | '60' })}
              >
                <option value="30">30 FPS</option>
                <option value="40">40 FPS</option>
                <option value="60">60 FPS</option>
              </select>
            </div>
            <div className="field">
              <label>Stream Budget MB (options.ini)</label>
              <input
                className="input"
                value={s.streamBudget}
                onChange={(e) => onUpdate({ streamBudget: e.target.value })}
                placeholder="default or e.g. 2500"
              />
            </div>
            <div className="field">
              <label>Output Resolution (settings.ini)</label>
              <select className="select" value={s.resolution} onChange={(e) => onUpdate({ resolution: e.target.value })}>
                {['default', '3840x2160', '3440x1440', '2560x1440', '1920x1080', '1664x936', '1280x720'].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Upscaler</label>
              <select className="select" value={s.upscaler} onChange={(e) => onUpdate({ upscaler: e.target.value })}>
                {['default', 'off', 'dlss', 'fsr', 'dittosr'].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Upscaler Mode</label>
              <select className="select" value={s.upscalerMode} onChange={(e) => onUpdate({ upscalerMode: e.target.value })}>
                {['default', 'native', 'ultra quality', 'quality', 'balanced', 'performance', 'ultra performance'].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Frame Generation</label>
              <select className="select" value={s.frameGeneration} onChange={(e) => onUpdate({ frameGeneration: e.target.value })}>
                {['default', 'off', '2x', '3x', '4x', '5x', '6x'].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>NVIDIA Reflex</label>
              <select className="select" value={s.reflex} onChange={(e) => onUpdate({ reflex: e.target.value })}>
                {['default', 'off', 'on', 'boost'].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Texture Detail</label>
              <select className="select" value={s.textureDetail} onChange={(e) => onUpdate({ textureDetail: e.target.value })}>
                {['default', 'full', '1 level down', '2 levels down'].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {cat === 'updates' && (
        <>
          {/* Light Launcher + Save Editor Official Self-Updater */}
          <div className="panel" style={{ marginBottom: 14 }}>
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="panel-title">Light Launcher &amp; Save Editor Updates</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Signed Ed25519 updates via your VPS API ({s.launcherUpdateServerUrl || 'https://srv1693341.hstgr.cloud'}) + GitHub Releases
                </div>
              </div>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: 999,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  background:
                    launcherUpdate?.status === 'update-available' || launcherUpdate?.status === 'ready-to-install'
                      ? 'rgba(168, 85, 247, 0.2)'
                      : launcherUpdate?.status === 'up-to-date'
                        ? 'rgba(34, 197, 94, 0.15)'
                        : launcherUpdate?.status === 'failed' || launcherUpdate?.status === 'offline'
                          ? 'rgba(239, 68, 68, 0.16)'
                          : 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid var(--border-subtle)',
                  color:
                    launcherUpdate?.status === 'up-to-date'
                      ? '#4ade80'
                      : launcherUpdate?.status === 'failed' || launcherUpdate?.status === 'offline'
                        ? '#f87171'
                        : '#d8b4fe'
                }}
              >
                {launcherUpdate?.status || 'idle'}
              </span>
            </div>

            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Installed Version</label>
                <div style={{ fontWeight: 700, fontSize: 15, paddingTop: 4 }}>v{state.appVersion}</div>
              </div>
              <div className="field">
                <label>Latest Available</label>
                <div style={{ fontWeight: 700, fontSize: 15, paddingTop: 4, color: 'var(--accent-blue)' }}>
                  {launcherUpdate?.latestVersion ? `v${launcherUpdate.latestVersion}` : '—'}
                </div>
              </div>
              <div className="field">
                <label>Server Status</label>
                <div style={{ fontSize: 13, paddingTop: 5, color: launcherUpdate?.serverOnline ? '#4ade80' : 'var(--text-secondary)' }}>
                  {launcherUpdate?.serverOnline === true
                    ? 'Online (HTTPS Verified)'
                    : launcherUpdate?.serverOnline === false
                      ? 'Offline / Unreachable'
                      : 'Not checked yet'}
                </div>
              </div>
              <div className="field">
                <label>Last Checked</label>
                <div style={{ fontSize: 12.5, paddingTop: 5, color: 'var(--text-secondary)' }}>
                  {launcherUpdate?.lastCheckedAt ? new Date(launcherUpdate.lastCheckedAt).toLocaleString() : 'Never'}
                </div>
              </div>
            </div>

            {launcherUpdate?.download && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  marginBottom: 14,
                  background: 'rgba(8, 10, 16, 0.72)',
                  border: '1px solid var(--border-subtle)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                  <span style={{ fontWeight: 600 }}>{launcherUpdate.download.stage}</span>
                  <span>
                    {launcherUpdate.download.percent}% · {fmtBytes(launcherUpdate.download.downloadedBytes)} /{' '}
                    {fmtBytes(launcherUpdate.download.totalBytes)}
                    {launcherUpdate.download.speedBytesPerSec > 0
                      ? ` · ${fmtBytes(launcherUpdate.download.speedBytesPerSec)}/s`
                      : ''}
                    {launcherUpdate.download.etaSeconds ? ` · ~${launcherUpdate.download.etaSeconds}s left` : ''}
                  </span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${launcherUpdate.download.percent}%`,
                      background: launcherUpdate.download.verified
                        ? '#22c55e'
                        : 'linear-gradient(90deg, var(--accent-purple), var(--accent-blue))',
                      transition: 'width 150ms ease'
                    }}
                  />
                </div>
              </div>
            )}

            {launcherUpdate?.error && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  marginBottom: 12,
                  fontSize: 12,
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#fca5a5'
                }}
              >
                {launcherUpdate.error}
              </div>
            )}

            <div className="btn-row" style={{ marginBottom: 14 }}>
              <button
                className="btn btn-primary"
                disabled={launcherUpdate?.status === 'checking' || launcherUpdate?.status === 'downloading'}
                onClick={async () => {
                  const res = await window.lightLauncher.launcherUpdaterCheck();
                  if (res.status === 'update-available') onToast(`Light Launcher v${res.latestVersion} is available!`);
                  else if (res.status === 'up-to-date') onToast(`Light Launcher v${state.appVersion} is up to date.`);
                  else if (res.error) onToast(res.error);
                }}
              >
                <RefreshCw size={14} /> Check for Updates
              </button>

              {launcherUpdate?.status === 'update-available' && (
                <button
                  className="btn"
                  onClick={() =>
                    window.lightLauncher
                      .launcherUpdaterDownload()
                      .catch((e) => onToast(e instanceof Error ? e.message : String(e)))
                  }
                >
                  <Download size={14} /> Download v{launcherUpdate.latestVersion}
                </button>
              )}

              {launcherUpdate?.status === 'downloading' && (
                <button className="btn btn-danger" onClick={() => window.lightLauncher.launcherUpdaterCancel()}>
                  <XCircle size={14} /> Cancel Download
                </button>
              )}

              {launcherUpdate?.status === 'ready-to-install' && (
                <button
                  className="btn btn-primary"
                  style={{ background: 'linear-gradient(135deg, #22c55e, #16a34a)' }}
                  onClick={() =>
                    window.lightLauncher
                      .launcherUpdaterInstall(false)
                      .catch((e) => onToast(e instanceof Error ? e.message : String(e)))
                  }
                >
                  <RotateCcw size={14} /> Restart &amp; Install v{launcherUpdate.latestVersion}
                </button>
              )}

              {launcherUpdate?.release?.releaseNotes && (
                <button className="btn" onClick={() => setShowNotes((v) => !v)}>
                  <Info size={14} /> {showNotes ? 'Hide' : 'View'} Release Notes
                </button>
              )}
            </div>

            {showNotes && launcherUpdate?.release?.releaseNotes && (
              <pre
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(6, 8, 12, 0.85)',
                  border: '1px solid var(--border-hairline)',
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  maxHeight: 180,
                  overflowY: 'auto',
                  marginBottom: 14,
                  color: 'var(--text-secondary)'
                }}
              >
                {launcherUpdate.release.releaseNotes}
              </pre>
            )}

            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>Release Channel</label>
                <select
                  className="select"
                  value={s.launcherUpdateChannel || 'stable'}
                  onChange={(e) => onUpdate({ launcherUpdateChannel: e.target.value as 'stable' | 'beta' })}
                >
                  <option value="stable">Stable (Recommended)</option>
                  <option value="beta">Include Beta Releases</option>
                </select>
              </div>
              <div className="field">
                <label>Official Update API Endpoint (HTTPS)</label>
                <input
                  className="input"
                  value={s.launcherUpdateServerUrl || 'https://srv1693341.hstgr.cloud'}
                  onChange={(e) => onUpdate({ launcherUpdateServerUrl: e.target.value })}
                  placeholder="https://srv1693341.hstgr.cloud"
                />
              </div>
            </div>

            <div className="toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>Automatically check for updates on startup</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Checks in the background without slowing startup.</div>
              </div>
              <ToggleSwitch
                checked={s.checkUpdatesOnStartup}
                onChange={(v) => onUpdate({ checkUpdatesOnStartup: v })}
                ariaLabel="Check updates on startup"
              />
            </div>
            <div className="toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>Automatically download verified updates in background</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Downloads and verifies SHA-256 + Ed25519 signature automatically.</div>
              </div>
              <ToggleSwitch
                checked={Boolean(s.autoDownloadLauncherUpdates)}
                onChange={(v) => onUpdate({ autoDownloadLauncherUpdates: v })}
                ariaLabel="Auto download launcher updates"
              />
            </div>
            <div className="toggle-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>Automatically install LarpCity runtime updates</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Off by default — always asks before changing your runtime.</div>
              </div>
              <ToggleSwitch
                checked={s.autoInstallUpdates}
                onChange={(v) => onUpdate({ autoInstallUpdates: v })}
                ariaLabel="Automatically install updates"
              />
            </div>
          </div>

          {/* LarpCity Runtime Updates */}
          <div className="panel">
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>LarpCity Release Channel</label>
                <select
                  className="select"
                  value={s.releaseChannel}
                  onChange={(e) => onUpdate({ releaseChannel: e.target.value as 'stable' | 'experimental' })}
                >
                  <option value="stable">Stable releases only</option>
                  <option value="experimental">Include experimental / release candidates</option>
                </select>
              </div>
              <div className="field">
                <label>GitHub Releases Repository</label>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', paddingTop: 6 }}>
                  github.com/{s.launcherRepoSlug || 'ogk4cblol/Light-Launcher'}
                </div>
              </div>
            </div>
            <div className="btn-row">
              <button className="btn" onClick={onCheckUpdates}>
                <RefreshCw size={14} /> Check for LarpCity Runtime Updates
              </button>
            </div>
          </div>
        </>
      )}

      {cat === 'saves' && (
        <div className="panel">
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Automatic backup before LarpCity updates</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Archives your active saves before applying any runtime update.</div>
            </div>
            <ToggleSwitch
              checked={s.autoBackupBeforeUpdate}
              onChange={(v) => onUpdate({ autoBackupBeforeUpdate: v })}
              ariaLabel="Backup before updates"
            />
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Automatic backup after normal game exit</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Creates a timestamped ZIP backup after closing GTA VI cleanly.</div>
            </div>
            <ToggleSwitch
              checked={s.autoBackupAfterExit}
              onChange={(v) => onUpdate({ autoBackupAfterExit: v })}
              ariaLabel="Backup after game exit"
            />
          </div>
          <div className="field" style={{ marginTop: 14, maxWidth: 240 }}>
            <label>Backup Retention Count</label>
            <input
              className="input"
              type="number"
              min={1}
              max={100}
              value={s.backupRetentionCount}
              onChange={(e) => onUpdate({ backupRetentionCount: Math.max(1, Number(e.target.value) || 15) })}
            />
          </div>
        </div>
      )}

      {cat === 'advanced' && (
        <div className="panel">
          <div className="field" style={{ marginBottom: 16 }}>
            <label>Custom Launch Arguments (appended after --)</label>
            <input
              className="input"
              value={s.customLaunchArgs}
              onChange={(e) => onUpdate({ customLaunchArgs: e.target.value })}
              placeholder="Optional extra arguments"
            />
          </div>
          <div className="btn-row">
            <button
              className="btn"
              onClick={async () => {
                try {
                  await window.lightLauncher.runNvidiaHeapFix();
                  onToast('Applied NVIDIA 2048 MB shader heap fix.');
                } catch (e) {
                  onToast(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <Wrench size={14} /> Apply NVIDIA Shader Heap Fix (2048 MB)
            </button>
            <button
              className="btn"
              onClick={async () => {
                if (window.confirm('Clear LarpCity shader cache? The next launch will rebuild shaders.')) {
                  await window.lightLauncher.clearShaderCache();
                  onToast('Cleared shader cache.');
                }
              }}
            >
              <Trash2 size={14} /> Clear Shader Cache
            </button>
            <button
              className="btn"
              onClick={async () => {
                await window.lightLauncher.clearDownloadCache();
                onToast('Cleared download cache.');
              }}
            >
              <Trash2 size={14} /> Clear Download Cache
            </button>
            <button
              className="btn"
              onClick={async () => {
                const file = await window.lightLauncher.exportDiagnostics();
                if (file) onToast(`Exported sanitized diagnostics to ${file}`);
              }}
            >
              <Download size={14} /> Export Diagnostics
            </button>
            <button
              className="btn btn-danger"
              onClick={async () => {
                if (window.confirm('Reset all Light Launcher settings to defaults? Your game files and saves will not be touched.')) {
                  await window.lightLauncher.resetSettings();
                  onToast('Settings reset to defaults.');
                }
              }}
            >
              Reset Settings
            </button>
          </div>
          <div style={{ marginTop: 18, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            <strong>Light Launcher v{state.appVersion}</strong> · Integrated Save Editor · Signed HTTPS Updates
          </div>
        </div>
      )}

      {cat === 'about' && (
        <div className="panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <ShieldCheck size={20} style={{ color: 'var(--accent-purple)' }} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Light Launcher &amp; Save Editor v{state.appVersion}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Independent open-source desktop launcher, PC save manager, and Save Editor
              </div>
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
            <p style={{ marginBottom: 8 }}>
              <strong>Repository:</strong> github.com/ogk4cblol/Light-Launcher
            </p>
            <p style={{ marginBottom: 8 }}>
              <strong>Update API:</strong> {s.launcherUpdateServerUrl || 'https://srv1693341.hstgr.cloud'} (HTTPS + Ed25519 signature verification)
            </p>
            <p style={{ color: 'var(--text-muted)' }}>
              Upstream attribution &amp; licenses preserved in <code>THIRD_PARTY_LICENSES.md</code> and{' '}
              <code>resources/save-garage/LICENSE</code> (GPL-3.0). Not affiliated with Rockstar Games or Take-Two Interactive.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
