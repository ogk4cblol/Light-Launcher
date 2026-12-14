import fs from 'fs';
import path from 'path';
import os from 'os';
import { LauncherSettings, PlaytimeData } from './types';

export function getAppDataDir(customBaseDir?: string): string {
  const base =
    customBaseDir ||
    (process.env.APPDATA
      ? path.join(process.env.APPDATA, 'Light Launcher')
      : path.join(os.homedir(), '.light-launcher'));
  fs.mkdirSync(base, { recursive: true });
  return base;
}

export function getDefaultSettings(appDataDir?: string): LauncherSettings {
  const base = getAppDataDir(appDataDir);
  return {
    onboardingCompleted: false,
    gameDir: '',
    larpDir: '',
    larpAmdDir: '',
    darnerDir: '',
    vodkaDir: '',
    activeRuntime: 'larpcity',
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
    versionsRootDir: path.join(base, 'runtimes'),
    downloadCacheDir: path.join(base, 'downloads'),
    backupDir: path.join(base, 'backups'),
    customSaveDir: '',
    saveEditorSourceId: '',
    saveEditorPlatformFilter: 'all',
    saveEditorCustomDir: '',
    saveGarageDir: '',
    consolePreset: 'series-x',
    preferredGpuVendor: 'auto',
    frameRate: '60',
    streamBudget: 'default',
    resolution: 'default',
    upscaler: 'default',
    upscalerMode: 'default',
    frameGeneration: 'default',
    frameGenerator: 'default',
    reflex: 'default',
    hdr: 'default',
    textureDetail: 'default',
    skipIntro: true,
    customLaunchArgs: '',
    checkUpdatesOnStartup: true,
    autoDownloadUpdates: false,
    autoInstallUpdates: false,
    releaseChannel: 'stable',
    notifyNewReleases: true,
    skippedLarpVersions: [],
    skippedLauncherVersions: [],
    launcherUpdateServerUrl: 'https://srv1693341.hstgr.cloud',
    launcherUpdateChannel: 'stable',
    autoDownloadLauncherUpdates: false,
    autoInstallLauncherUpdates: false,
    uiAccent: 'purple',
    uiDensity: 'comfortable',
    reducedMotion: false,
    larpRepoSlug: 'larpcity/larp',
    larpAmdRepoSlug: 'iceboerg00/larp-amd',
    menyooRepoSlug: 'joeplenty/menyoo-dx12',
    launcherRepoSlug: 'ogk4cblol/Light-Launcher',
    launchOnStartup: false,
    minimizeOnPlay: false,
    closeOnPlay: false,
    rememberWindowSize: true,
    notificationsEnabled: true,
    autoBackupBeforeUpdate: true,
    autoBackupAfterExit: true,
    autoBackupBeforeModChange: true,
    backupRetentionCount: 15,
    language: 'en',
    sidebarCollapsed: false,
    windowBounds: {
      width: 1280,
      height: 800
    }
  };
}

export class ConfigManager {
  private readonly appDataDir: string;
  private readonly configPath: string;
  private readonly playtimePath: string;
  private settings: LauncherSettings;
  private playtime: PlaytimeData;

  constructor(customAppDataDir?: string) {
    this.appDataDir = getAppDataDir(customAppDataDir);
    this.configPath = path.join(this.appDataDir, 'config.json');
    this.playtimePath = path.join(this.appDataDir, 'playtime.json');
    this.settings = this.loadSettings();
    this.playtime = this.loadPlaytime();
  }

  getAppDir(): string {
    return this.appDataDir;
  }

  private loadSettings(): LauncherSettings {
    const defaults = getDefaultSettings(this.appDataDir);
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
        return {
          ...defaults,
          ...raw,
          windowBounds: {
            ...defaults.windowBounds,
            ...(raw.windowBounds || {})
          }
        };
      }
    } catch {
      // Corrupt config falls back to safe defaults
    }
    return defaults;
  }

  getSettings(): LauncherSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<LauncherSettings>): LauncherSettings {
    this.settings = {
      ...this.settings,
      ...patch,
      windowBounds: {
        ...this.settings.windowBounds,
        ...(patch.windowBounds || {})
      }
    };
    this.saveSettings();
    return this.getSettings();
  }

  resetSettings(): LauncherSettings {
    const defaults = getDefaultSettings(this.appDataDir);
    this.settings = defaults;
    this.saveSettings();
    return this.getSettings();
  }

  private saveSettings(): void {
    const tmp = `${this.configPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), 'utf8');
    fs.renameSync(tmp, this.configPath);
  }

  private loadPlaytime(): PlaytimeData {
    const empty: PlaytimeData = {
      totalSeconds: 0,
      lastPlayedAt: null,
      activeSessionStart: null,
      sessions: []
    };
    try {
      if (fs.existsSync(this.playtimePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.playtimePath, 'utf8')) as PlaytimeData;
        // Recover unfinished session if launcher crashed while game was running
        if (parsed.activeSessionStart) {
          parsed.activeSessionStart = null;
        }
        return { ...empty, ...parsed };
      }
    } catch {
      // Fall back to empty playtime
    }
    return empty;
  }

  getPlaytime(): PlaytimeData {
    return { ...this.playtime, sessions: [...this.playtime.sessions] };
  }

  startPlaySession(): void {
    this.playtime.activeSessionStart = new Date().toISOString();
    this.savePlaytime();
  }

  endPlaySession(consolePreset: 'series-x' | 'series-s', runtimeVersion: string, exitCode: number | null): PlaytimeData {
    const now = new Date();
    let durationSeconds = 0;
    if (this.playtime.activeSessionStart) {
      const startMs = Date.parse(this.playtime.activeSessionStart);
      if (!Number.isNaN(startMs)) {
        durationSeconds = Math.max(0, Math.round((now.getTime() - startMs) / 1000));
      }
      this.playtime.sessions.unshift({
        startedAt: this.playtime.activeSessionStart,
        endedAt: now.toISOString(),
        durationSeconds,
        consolePreset,
        runtimeVersion,
        exitCode
      });
      if (this.playtime.sessions.length > 200) {
        this.playtime.sessions = this.playtime.sessions.slice(0, 200);
      }
    }
    this.playtime.totalSeconds += durationSeconds;
    this.playtime.lastPlayedAt = now.toISOString();
    this.playtime.activeSessionStart = null;
    this.savePlaytime();
    return this.getPlaytime();
  }

  private savePlaytime(): void {
    const tmp = `${this.playtimePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.playtime, null, 2), 'utf8');
    fs.renameSync(tmp, this.playtimePath);
  }
}

/**
 * Reads LarpCity's options.ini (frame_rate and stream_budget).
 */
export function readLarpOptionsIni(larpDir: string): { frameRate: '30' | '40' | '60'; streamBudget: string } {
  const result: { frameRate: '30' | '40' | '60'; streamBudget: string } = {
    frameRate: '60',
    streamBudget: 'default'
  };
  const iniPath = path.join(larpDir, 'options.ini');
  if (!fs.existsSync(iniPath)) return result;

  const lines = fs.readFileSync(iniPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const clean = rawLine.replace(/[;#].*$/, '').trim();
    if (!clean || !clean.includes('=')) continue;
    const [kRaw, vRaw] = clean.split('=', 2);
    const k = kRaw.trim().toLowerCase();
    const v = vRaw.trim().toLowerCase();
    if (k === 'frame_rate' && (v === '30' || v === '40' || v === '60')) {
      result.frameRate = v;
    } else if (k === 'stream_budget' && (v === 'default' || /^[1-9][0-9]{0,6}$/.test(v))) {
      result.streamBudget = v;
    }
  }
  return result;
}

/**
 * Safely updates LarpCity's options.ini while preserving existing comments.
 */
export function writeLarpOptionsIni(
  larpDir: string,
  frameRate: '30' | '40' | '60',
  streamBudget: string
): void {
  if (!larpDir || !fs.existsSync(larpDir)) return;
  const iniPath = path.join(larpDir, 'options.ini');
  const safeBudget = streamBudget === 'default' || /^[1-9][0-9]{0,6}$/.test(streamBudget) ? streamBudget : 'default';

  if (fs.existsSync(iniPath)) {
    const lines = fs.readFileSync(iniPath, 'utf8').split(/\r?\n/);
    let sawFps = false;
    let sawBudget = false;
    const updated = lines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) return line;
      if (/^frame_rate\s*=/i.test(trimmed)) {
        sawFps = true;
        return `frame_rate = ${frameRate}`;
      }
      if (/^stream_budget\s*=/i.test(trimmed)) {
        sawBudget = true;
        return `stream_budget = ${safeBudget}`;
      }
      return line;
    });
    if (!sawFps) updated.push(`frame_rate = ${frameRate}`);
    if (!sawBudget) updated.push(`stream_budget = ${safeBudget}`);
    fs.writeFileSync(iniPath, updated.join('\r\n'), 'utf8');
  } else {
    const content = [
      '; Managed by Light Launcher — read by LarpCity at each launch.',
      `frame_rate = ${frameRate}`,
      `stream_budget = ${safeBudget}`,
      ''
    ].join('\r\n');
    fs.writeFileSync(iniPath, content, 'utf8');
  }
}

/**
 * Writes game-dir.txt in the LarpCity package folder so upstream scripts also stay in sync.
 */
export function writeLarpGameDirTxt(larpDir: string, gameDir: string): void {
  if (!larpDir || !fs.existsSync(larpDir) || !gameDir) return;
  fs.writeFileSync(path.join(larpDir, 'game-dir.txt'), `${gameDir}\r\n`, 'utf8');
}

/**
 * Updates specific keys in LarpCity's data\<TitleID>\settings.ini while preserving all comments and structure.
 */
export function updateLarpPictureSettings(
  larpDir: string,
  updates: Record<string, string>
): void {
  const dataDir = path.join(larpDir, 'data');
  if (!fs.existsSync(dataDir)) return;

  // Find title folder containing settings.ini (e.g. 7952987A)
  const entries = fs.readdirSync(dataDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const settingsPath = path.join(dataDir, entry.name, 'settings.ini');
    if (!fs.existsSync(settingsPath)) continue;

    const lines = fs.readFileSync(settingsPath, 'utf8').split(/\r?\n/);
    const seen = new Set<string>();
    const updated = lines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#') || trimmed.startsWith('[')) {
        return line;
      }
      const eq = trimmed.indexOf('=');
      if (eq === -1) return line;
      const key = trimmed.slice(0, eq).trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(updates, key)) {
        seen.add(key);
        const value = updates[key];
        if (!value || value === 'default') return line;
        return `${key} = ${value}`;
      }
      return line;
    });
    for (const [key, value] of Object.entries(updates)) {
      if (!seen.has(key) && value && value !== 'default') updated.push(`${key} = ${value}`);
    }
    fs.writeFileSync(settingsPath, updated.join('\r\n'), 'utf8');
  }
}
