import React, { useEffect, useState } from 'react';
import {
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
import { ConfirmDialog } from './ui/ConfirmDialog';
import { CustomSelect } from './ui/CustomSelect';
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
  const [confirmAction, setConfirmAction] = useState<'shader' | 'reset' | null>(null);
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
            Configure Light Launcher preferences, runtime paths, graphics files, backups, and automatic signed updates.
          </p>
        </div>
      </div>

      <div className="se-seg-tabs" style={{ width: 'fit-content', flexWrap: 'wrap' }}>
        {(['general', 'appearance', 'installation', 'graphics', 'updates', 'saves', 'advanced', 'about'] as Category[]).map((c) => (
          <button
            key={c}
            type="button"
            className={`se-seg-tab ${cat === c ? 'active' : ''}`}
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
              <CustomSelect
                value={s.uiAccent || 'purple'}
                onChange={(v) => onUpdate({ uiAccent: v as LauncherSettings['uiAccent'] })}
                options={[
                  { value: 'purple', label: 'Violet Purple (Default)', badge: 'Studio' },
                  { value: 'blue', label: 'Electric Blue' },
                  { value: 'pink', label: 'Vice Magenta' },
                  { value: 'amber', label: 'Sunset Amber' }
                ]}
              />
            </div>
            <div className="field">
              <label>Layout Density</label>
              <CustomSelect
                value={s.uiDensity || 'comfortable'}
                onChange={(v) => onUpdate({ uiDensity: v as LauncherSettings['uiDensity'] })}
                options={[
                  { value: 'comfortable', label: 'Comfortable (1440×900+)' },
                  { value: 'compact', label: 'Compact' }
                ]}
              />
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
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Start automatically when you sign in to Windows.</div>
            </div>
            <ToggleSwitch
              checked={s.launchOnStartup}
              onChange={(v) => onUpdate({ launchOnStartup: v })}
              ariaLabel="Launch on Windows startup"
            />
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Minimize when playing</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Minimize the window automatically when GTA VI starts.</div>
            </div>
            <ToggleSwitch
              checked={s.minimizeOnPlay}
              onChange={(v) => onUpdate({ minimizeOnPlay: v })}
              ariaLabel="Minimize when playing"
            />
          </div>
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Remember window size &amp; position</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Restore your preferred dimensions between sessions (defaults to 1440×900).</div>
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
              <label>LarpCity Runtime Directory</label>
              <div className="path-row">
                <input className="input" value={s.larpDir} readOnly title={s.larpDir} />
                <button className="btn" onClick={() => pickAndSet('larpDir', 'Select LarpCity Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
            <div className="field">
              <label>LarpCity AMD Runtime Directory</label>
              <div className="path-row">
                <input className="input" value={s.larpAmdDir} readOnly title={s.larpAmdDir} />
                <button className="btn" onClick={() => pickAndSet('larpAmdDir', 'Select LarpCity AMD Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
            <div className="field">
              <label>VODKA Runtime Directory</label>
              <div className="path-row">
                <input className="input" value={s.vodkaDir} readOnly title={s.vodkaDir} />
                <button className="btn" onClick={() => pickAndSet('vodkaDir', 'Select VODKA Folder')}>
                  <FolderOpen size={14} /> Browse
                </button>
              </div>
            </div>
            <div className="field">
              <label>Darner Runtime Directory</label>
              <div className="path-row">
                <input className="input" value={s.darnerDir} readOnly title={s.darnerDir} />
                <button className="btn" onClick={() => pickAndSet('darnerDir', 'Select Darner Folder')}>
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
            Picture options are written to <code>settings.ini</code> for VODKA, LarpCity, and LarpCity AMD. Options left at default stay with the runtime.
          </p>
          {(
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>Picture settings</strong>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    onUpdate({
                      vodkaConsole: 'series-s',
                      vodkaFrameRate: '60',
                      vodkaResolution: 'default',
                      vodkaDisplayMode: 'default',
                      vodkaPrepareMode: 'full',
                      vodkaSubrenderWorkers: 8,
                      vodkaLazyPipelines: false,
                      vodkaPerfOverlay: false,
                      vodkaHidePipelineBanner: false,
                      vodkaUltrawide: false,
                      vodkaAllowTearing: true,
                      vodkaVsync: false,
                      vodkaAsyncCompute: true,
                      vodkaWeatherFix: false,
                      vodkaGpuCrashDiagnostics: false,
                      vodkaRt: 'hardware',
                      vodkaDsInput: 'auto',
                      vodkaDsTriggers: true,
                      vodkaDsTriggerStrength: 'strong',
                      vodkaDsLightbar: 'dynamic',
                      vodkaDsHaptics: true,
                      vodkaUseMfgUnlocker: true,
                      vodkaGameLanguage: 'auto',
                      vodkaDisableNativeMods: false,
                      vodkaRayReconstruction: 'default',
                      vodkaMotionBlur: 'default',
                      vodkaDepthOfField: 'default',
                      vodkaVignette: 'default',
                      vodkaAimVignette: 'default',
                      vodkaDarkEdges: 'default',
                      vodkaHeatHaze: 'default',
                      vodkaFirstPersonFov: 'default',
                      vodkaFrameWarp: 'off',
                      vodkaPanelScale: 'default',
                      vodkaUpscalerSharpening: 'default',
                      skipIntro: true
                    })
                  }
                >
                  Use VODKA defaults
                </button>
              </div>
              <div className="form-grid">
                {s.activeRuntime === 'vodka' && (
                <div className="field">
                  <label>VODKA console</label>
                  <CustomSelect
                    value={s.vodkaConsole || 'series-s'}
                    onChange={(v) => onUpdate({ vodkaConsole: v as 'series-x' | 'series-s' })}
                    options={[
                      { value: 'series-s', label: 'Xbox Series S' },
                      { value: 'series-x', label: 'Xbox Series X' }
                    ]}
                  />
                </div>
                )}
                <div className="field">
                  <label>Runtime resolution</label>
                  <CustomSelect
                    value={s.vodkaResolution || s.resolution || 'default'}
                    onChange={(v) => onUpdate({ vodkaResolution: v, resolution: v })}
                    options={['default', '3840x2160', '3440x1440', '2560x1440', '1920x1080', '1920x1200', '1280x800', '1280x720'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Window mode</label>
                  <CustomSelect
                    value={s.vodkaDisplayMode || 'default'}
                    onChange={(v) => onUpdate({ vodkaDisplayMode: v })}
                    options={['default', 'borderless', 'windowed'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                {s.activeRuntime === 'vodka' && (
                <div className="field">
                  <label>Shader preparation</label>
                  <CustomSelect
                    value={s.vodkaPrepareMode || 'full'}
                    onChange={(v) => onUpdate({ vodkaPrepareMode: v as 'full' | 'balanced' | 'fast' })}
                    options={[
                      { value: 'full', label: 'Full' },
                      { value: 'balanced', label: 'Balanced' },
                      { value: 'fast', label: 'Fast' }
                    ]}
                  />
                </div>
                )}
                <div className="field">
                  <label>Ray Reconstruction</label>
                  <CustomSelect
                    value={s.vodkaRayReconstruction || 'default'}
                    onChange={(v) => onUpdate({ vodkaRayReconstruction: v })}
                    options={['default', 'off', 'on'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Motion blur</label>
                  <CustomSelect
                    value={s.vodkaMotionBlur || 'default'}
                    onChange={(v) => onUpdate({ vodkaMotionBlur: v })}
                    options={['default', 'on', 'off'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Depth of field</label>
                  <CustomSelect
                    value={s.vodkaDepthOfField || 'default'}
                    onChange={(v) => onUpdate({ vodkaDepthOfField: v })}
                    options={['default', 'on', 'off'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Vignette</label>
                  <CustomSelect
                    value={s.vodkaVignette || 'default'}
                    onChange={(v) => onUpdate({ vodkaVignette: v })}
                    options={['default', 'on', 'off'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Aim and speed vignette</label>
                  <CustomSelect
                    value={s.vodkaAimVignette || 'default'}
                    onChange={(v) => onUpdate({ vodkaAimVignette: v })}
                    options={['default', 'on', 'off'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Dark screen edges</label>
                  <CustomSelect
                    value={s.vodkaDarkEdges || 'default'}
                    onChange={(v) => onUpdate({ vodkaDarkEdges: v })}
                    options={['default', 'on', 'off'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>Heat haze</label>
                  <CustomSelect
                    value={s.vodkaHeatHaze || 'default'}
                    onChange={(v) => onUpdate({ vodkaHeatHaze: v })}
                    options={['default', 'on', 'off'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
                <div className="field">
                  <label>First-person FOV</label>
                  <CustomSelect
                    value={s.vodkaFirstPersonFov || 'default'}
                    onChange={(v) => onUpdate({ vodkaFirstPersonFov: v })}
                    options={['default', '70', '80', '90', '100', '110', '120'].map((r) => ({ value: r, label: r }))}
                  />
                </div>
            <div className="field">
              <label>Frame Warp</label>
              <CustomSelect
                value={s.vodkaFrameWarp || 'off'}
                onChange={(v) => onUpdate({ vodkaFrameWarp: v })}
                options={['default', 'off', 'on'].map((r) => ({ value: r, label: r }))}
              />
            </div>
            <div className="field">
              <label>Panel scale</label>
              <CustomSelect
                value={s.vodkaPanelScale || 'default'}
                onChange={(v) => onUpdate({ vodkaPanelScale: v })}
                options={['default', '75%', '100%', '125%', '150%', '200%'].map((r) => ({ value: r, label: r }))}
              />
            </div>
            <div className="field">
              <label>Upscaler sharpening</label>
              <CustomSelect
                value={s.vodkaUpscalerSharpening || 'default'}
                onChange={(v) => onUpdate({ vodkaUpscalerSharpening: v })}
                options={['default', 'off', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1'].map((r) => ({ value: r, label: r }))}
              />
            </div>
                {s.activeRuntime === 'vodka' && (
                <>
                <div className="field">
                  <label>PlayStation input</label>
                  <CustomSelect
                    value={s.vodkaDsInput || 'auto'}
                    onChange={(v) => onUpdate({ vodkaDsInput: v as 'auto' | 'native' | 'sdl' })}
                    options={[
                      { value: 'auto', label: 'Auto' },
                      { value: 'native', label: 'Native' },
                      { value: 'sdl', label: 'SDL' }
                    ]}
                  />
                </div>
                <div className="field">
                  <label>Subrender workers</label>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={16}
                    value={s.vodkaSubrenderWorkers || 8}
                    onChange={(e) => onUpdate({ vodkaSubrenderWorkers: Number(e.target.value) || 8 })}
                  />
                </div>
                </>
                )}
              </div>
              {s.activeRuntime === 'vodka' && (
              <>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Ultrawide</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Use the monitor shape, including 21:9 and 32:9.</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaUltrawide)} onChange={(v) => onUpdate({ vodkaUltrawide: v })} ariaLabel="Ultrawide" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>VSync</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaVsync)} onChange={(v) => onUpdate({ vodkaVsync: v })} ariaLabel="VSync" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Allow tearing</div>
                </div>
                <ToggleSwitch checked={s.vodkaAllowTearing !== false} onChange={(v) => onUpdate({ vodkaAllowTearing: v })} ariaLabel="Allow tearing" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Async compute</div>
                </div>
                <ToggleSwitch checked={s.vodkaAsyncCompute !== false} onChange={(v) => onUpdate({ vodkaAsyncCompute: v })} ariaLabel="Async compute" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Performance overlay</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaPerfOverlay)} onChange={(v) => onUpdate({ vodkaPerfOverlay: v })} ariaLabel="Performance overlay" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>GPU crash details</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaGpuCrashDiagnostics)} onChange={(v) => onUpdate({ vodkaGpuCrashDiagnostics: v })} ariaLabel="GPU crash details" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>MFG Unlocker</div>
                </div>
                <ToggleSwitch checked={s.vodkaUseMfgUnlocker !== false} onChange={(v) => onUpdate({ vodkaUseMfgUnlocker: v })} ariaLabel="MFG Unlocker" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>DualSense triggers</div>
                </div>
                <ToggleSwitch checked={s.vodkaDsTriggers !== false} onChange={(v) => onUpdate({ vodkaDsTriggers: v })} ariaLabel="DualSense triggers" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>DualSense haptics</div>
                </div>
                <ToggleSwitch checked={s.vodkaDsHaptics !== false} onChange={(v) => onUpdate({ vodkaDsHaptics: v })} ariaLabel="DualSense haptics" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Weather fix</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaWeatherFix)} onChange={(v) => onUpdate({ vodkaWeatherFix: v })} ariaLabel="Weather fix" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Lazy pipelines</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaLazyPipelines)} onChange={(v) => onUpdate({ vodkaLazyPipelines: v })} ariaLabel="Lazy pipelines" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Hide pipeline banner</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaHidePipelineBanner)} onChange={(v) => onUpdate({ vodkaHidePipelineBanner: v })} ariaLabel="Hide pipeline banner" />
              </div>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Disable native mods</div>
                </div>
                <ToggleSwitch checked={Boolean(s.vodkaDisableNativeMods)} onChange={(v) => onUpdate({ vodkaDisableNativeMods: v })} ariaLabel="Disable native mods" />
              </div>
              <div className="form-grid" style={{ marginTop: 12 }}>
                <div className="field">
                  <label>Ray tracing</label>
                  <CustomSelect
                    value={s.vodkaRt || 'hardware'}
                    onChange={(v) => onUpdate({ vodkaRt: v })}
                    options={[
                      { value: 'hardware', label: 'Hardware' },
                      { value: 'software', label: 'Software' },
                      { value: 'off', label: 'Off' }
                    ]}
                  />
                </div>
                <div className="field">
                  <label>DualSense trigger strength</label>
                  <CustomSelect
                    value={s.vodkaDsTriggerStrength || 'strong'}
                    onChange={(v) => onUpdate({ vodkaDsTriggerStrength: v })}
                    options={[
                      { value: 'weak', label: 'Weak' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'strong', label: 'Strong' }
                    ]}
                  />
                </div>
                <div className="field">
                  <label>DualSense lightbar</label>
                  <CustomSelect
                    value={s.vodkaDsLightbar || 'dynamic'}
                    onChange={(v) => onUpdate({ vodkaDsLightbar: v })}
                    options={[
                      { value: 'dynamic', label: 'Dynamic' },
                      { value: 'off', label: 'Off' }
                    ]}
                  />
                </div>
                <div className="field">
                  <label>Game language</label>
                  <CustomSelect
                    value={s.vodkaGameLanguage || 'auto'}
                    onChange={(v) => onUpdate({ vodkaGameLanguage: v })}
                    options={[
                      { value: 'auto', label: 'Auto' },
                      { value: 'en', label: 'English' }
                    ]}
                  />
                </div>
              </div>
              </>
              )}
            </div>
          )}
          <div className="form-grid">
            <div className="field">
              <label>Console Preset</label>
              <CustomSelect
                value={s.consolePreset}
                onChange={(v) => onUpdate({ consolePreset: v as 'series-x' | 'series-s' })}
                options={[
                  { value: 'series-x', label: 'Xbox Series X', description: '6236 MB default stream budget' },
                  { value: 'series-s', label: 'Xbox Series S', description: '3977 MB default stream budget' }
                ]}
              />
            </div>
            <div className="field">
              <label>Preferred GPU Variant</label>
              <CustomSelect
                value={s.preferredGpuVendor}
                onChange={(v) => onUpdate({ preferredGpuVendor: v as LauncherSettings['preferredGpuVendor'] })}
                options={[
                  { value: 'auto', label: `Auto (${state.hardware.recommendedGpuBuild.toUpperCase()})` },
                  { value: 'nvidia', label: 'NVIDIA' },
                  { value: 'amd', label: 'AMD' },
                  { value: 'intel', label: 'Intel Arc' }
                ]}
              />
            </div>
            <div className="field">
              <label>Frame Rate Target</label>
              <CustomSelect
                value={s.vodkaFrameRate || s.frameRate}
                onChange={(v) => onUpdate({ frameRate: v as '30' | '40' | '60', vodkaFrameRate: v })}
                options={[
                  { value: '30', label: '30 FPS' },
                  { value: '40', label: '40 FPS' },
                  { value: '60', label: '60 FPS' }
                ]}
              />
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
              <CustomSelect
                value={s.resolution || s.vodkaResolution || 'default'}
                onChange={(v) => onUpdate({ resolution: v, vodkaResolution: v })}
                options={['default', '3840x2160', '3440x1440', '2560x1440', '1920x1080', '1920x1200', '1664x936', '1280x800', '1280x720'].map((r) => ({
                  value: r,
                  label: r
                }))}
              />
            </div>
            <div className="field">
              <label>Upscaler</label>
              <CustomSelect
                value={s.upscaler}
                onChange={(v) => onUpdate({ upscaler: v })}
                options={['default', 'off', 'dlss', 'fsr', 'dittosr'].map((v) => ({ value: v, label: v.toUpperCase() }))}
              />
            </div>
            <div className="field">
              <label>Upscaler Mode</label>
              <CustomSelect
                value={s.upscalerMode}
                onChange={(v) => onUpdate({ upscalerMode: v })}
                options={['default', 'native', 'ultra quality', 'quality', 'balanced', 'performance', 'ultra performance'].map((v) => ({
                  value: v,
                  label: v
                }))}
              />
            </div>
            <div className="field">
              <label>Frame Generation</label>
              <CustomSelect
                value={s.frameGeneration}
                onChange={(v) => onUpdate({ frameGeneration: v })}
                options={['default', 'off', '2x', '3x', '4x', '5x', '6x'].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="field">
              <label>Frame Generator</label>
              <CustomSelect
                value={s.frameGenerator || 'default'}
                onChange={(v) => onUpdate({ frameGenerator: v })}
                options={['default', 'dlss', 'fsr', 'xess'].map((v) => ({ value: v, label: v.toUpperCase() }))}
              />
            </div>
            <div className="field">
              <label>HDR</label>
              <CustomSelect
                value={s.hdr || 'default'}
                onChange={(v) => onUpdate({ hdr: v })}
                options={['default', 'off', 'on'].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="field">
              <label>NVIDIA Reflex</label>
              <CustomSelect
                value={s.reflex}
                onChange={(v) => onUpdate({ reflex: v })}
                options={['default', 'off', 'on', 'boost'].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="field">
              <label>Texture Detail</label>
              <CustomSelect
                value={s.textureDetail}
                onChange={(v) => onUpdate({ textureDetail: v })}
                options={['default', 'full', '1 level down', '2 levels down'].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>
        </div>
      )}

      {cat === 'updates' && (
        <>
          <div className="panel" style={{ marginBottom: 14 }}>
            <div className="panel-header" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="panel-title">Light Launcher Updates</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Ed25519 cryptographically signed updates via Official Light Launcher Update Service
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
                      ? 'rgba(139, 92, 246, 0.22)'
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
                        : '#c4b5fd'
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
                <div style={{ fontWeight: 700, fontSize: 15, paddingTop: 4, color: 'var(--se-accent-light)' }}>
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
                  background: 'rgba(10, 11, 16, 0.85)',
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
                        : 'linear-gradient(90deg, #8b5cf6, #a78bfa)',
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
                className="se-btn se-btn-primary"
                disabled={launcherUpdate?.status === 'checking' || launcherUpdate?.status === 'downloading'}
                onClick={async () => {
                  const res = await window.lightLauncher.launcherUpdaterCheck();
                  if (res.status === 'update-available') onToast(`Version v${res.latestVersion} is available!`);
                  else if (res.status === 'up-to-date') onToast(`v${state.appVersion} is up to date.`);
                  else if (res.error) onToast(res.error);
                }}
              >
                <RefreshCw size={14} /> Check for Updates
              </button>

              {launcherUpdate?.status === 'update-available' && (
                <button
                  className="se-btn se-btn-ghost"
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
                <button className="se-btn se-btn-danger" onClick={() => window.lightLauncher.launcherUpdaterCancel()}>
                  <XCircle size={14} /> Cancel Download
                </button>
              )}

              {launcherUpdate?.status === 'ready-to-install' && (
                <button
                  className="se-btn se-btn-success"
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
                <button className="se-btn se-btn-ghost" onClick={() => setShowNotes((v) => !v)}>
                  <Info size={14} /> {showNotes ? 'Hide' : 'View'} Release Notes
                </button>
              )}
            </div>

            {showNotes && launcherUpdate?.release?.releaseNotes && (
              <pre
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(10, 11, 16, 0.92)',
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
                <CustomSelect
                  value={s.launcherUpdateChannel || 'stable'}
                  onChange={(v) => onUpdate({ launcherUpdateChannel: v as 'stable' | 'beta' })}
                  options={[
                    { value: 'stable', label: 'Stable (Recommended)' },
                    { value: 'beta', label: 'Include Beta Releases' }
                  ]}
                />
              </div>
              <div className="field">
                <label>Update Security</label>
                <div
                  style={{
                    height: 36,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '0 12px',
                    borderRadius: 8,
                    background: 'rgba(34, 197, 94, 0.08)',
                    border: '1px solid rgba(34, 197, 94, 0.24)',
                    color: '#86efac',
                    fontSize: 12.5,
                    fontWeight: 600
                  }}
                >
                  <ShieldCheck size={14} /> HTTPS + Ed25519 Signed Verification
                </div>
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

          <div className="panel">
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>LarpCity Release Channel</label>
                <CustomSelect
                  value={s.releaseChannel}
                  onChange={(v) => onUpdate({ releaseChannel: v as 'stable' | 'experimental' })}
                  options={[
                    { value: 'stable', label: 'Stable releases only' },
                    { value: 'experimental', label: 'Include experimental / release candidates' }
                  ]}
                />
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
            <button className="btn" onClick={() => setConfirmAction('shader')}>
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
            <button className="btn btn-danger" onClick={() => setConfirmAction('reset')}>
              Reset Settings
            </button>
          </div>
          <div style={{ marginTop: 18, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            <strong>Light Launcher v{state.appVersion}</strong> · Signed HTTPS Updates · Integrated Save Editor
          </div>
        </div>
      )}

      {cat === 'about' && (
        <div className="panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <ShieldCheck size={22} style={{ color: 'var(--se-accent-light)' }} />
            <div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>Light Launcher v{state.appVersion}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Windows desktop launcher for GTA VI with LarpCity &amp; Darner runtime management, mod tools, and integrated Save Editor
              </div>
            </div>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <p style={{ marginBottom: 8 }}>
              <strong>Repository:</strong> github.com/ogk4cblol/Light-Launcher
            </p>
            <p style={{ marginBottom: 8 }}>
              <strong>Updates:</strong> Official Light Launcher Update Service (HTTPS + Ed25519 signature verification)
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
              <strong>Open-Source Attribution &amp; Legal Notices:</strong> Save Editor features an original frontend interface built from scratch. Binary save parsing, format support, and checksum signing rely on the upstream open-source Python engine licensed under GPL-3.0 (see <code>THIRD_PARTY_LICENSES.md</code>, <code>resources/save-garage/LICENSE</code>, and <code>NOTICE</code>). Not affiliated with Rockstar Games or Take-Two Interactive.
            </p>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === 'shader' ? 'Clear LarpCity Shader Cache?' : 'Reset All Settings to Defaults?'}
        message={
          confirmAction === 'shader'
            ? 'The next game launch will rebuild shaders automatically. Your saves and mods will not be affected.'
            : 'All launcher and interface preferences will revert to defaults. Your game files and saves will remain untouched.'
        }
        confirmLabel={confirmAction === 'shader' ? 'Clear Cache' : 'Reset Settings'}
        danger
        onConfirm={async () => {
          const act = confirmAction;
          setConfirmAction(null);
          if (act === 'shader') {
            await window.lightLauncher.clearShaderCache();
            onToast('Cleared shader cache.');
          } else if (act === 'reset') {
            await window.lightLauncher.resetSettings();
            onToast('Settings reset to defaults.');
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
