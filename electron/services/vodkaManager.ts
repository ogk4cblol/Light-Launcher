import fs from 'fs';
import os from 'os';
import path from 'path';
import { ChildProcess, spawn } from 'child_process';
import { CrashReport, LauncherSettings } from './types';
import { DownloadManager, computeFileSha256, safeExtractZip } from './downloadManager';
import { fetchGitHubReleases } from './releaseResolver';
import { buildCrashReport } from './larpManager';

export const VODKA_REPO = 'skuza-oss/vodka';

export const VODKA_DEFAULTS = {
  console: 'series-s' as const,
  resolution: 'default',
  skipIntro: true,
  streamBudget: 'default',
  prepareMode: 'full',
  subrenderWorkers: 8,
  lazyPipelines: false,
  perfOverlay: false,
  hidePipelineBanner: false,
  ultrawide: false,
  allowTearing: true,
  vsync: false,
  asyncCompute: true,
  weatherFix: false,
  gpuCrashDiagnostics: false,
  rt: 'hardware',
  dsInput: 'auto',
  dsTriggers: true,
  dsTriggerStrength: 'strong',
  dsLightbar: 'dynamic',
  dsHaptics: true,
  useMfgUnlocker: true,
  autoMinimize: true,
  gameLanguage: 'auto',
  displayMode: 'default',
  rayReconstruction: 'default',
  motionBlur: 'default',
  depthOfField: 'default',
  vignette: 'default',
  aimVignette: 'default',
  darkEdges: 'default',
  heatHaze: 'default',
  firstPersonFov: 'default',
  frameWarp: 'off',
  panelScale: 'default',
  upscalerSharpening: 'default'
};

export interface VodkaInspection {
  installed: boolean;
  valid: boolean;
  installDir: string;
  installedVersion: string | null;
  missingFiles: string[];
  detectedExternally: boolean;
  latestVersion: string | null;
  updateAvailable: boolean;
  availableReleases: Array<{
    tagName: string;
    name: string;
    prerelease: boolean;
    isLatestStable: boolean;
    publishedAt: string;
    htmlUrl: string;
    assetName: string;
    sizeBytes: number;
    body: string;
  }>;
  fetchError: string | null;
  running: boolean;
  dataDir: string;
  mods: Array<{ name: string; enabled: boolean; path: string }>;
  runtimes: Array<{ name: string; present: boolean; path: string }>;
}

function existsFile(p: string): boolean {
  try {
    return fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function defaultVodkaDir(settings: LauncherSettings): string {
  if (settings.vodkaDir && existsFile(path.join(settings.vodkaDir, 'vodka.exe'))) return settings.vodkaDir;
  const candidates = [
    settings.vodkaDir,
    path.join(os.homedir(), 'Downloads', 'vodka'),
    path.join(settings.versionsRootDir || '', 'vodka')
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsFile(path.join(dir, 'vodka.exe'))) return dir;
  }
  return settings.vodkaDir || path.join(settings.versionsRootDir || path.join(os.homedir(), 'AppData', 'Roaming', 'Light Launcher', 'runtimes'), 'vodka');
}

export function vodkaDataDir(installDir: string): string {
  const cfgPath = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'app.skuza.vodka', 'launcher-config.json');
  try {
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { paths?: { larpExe?: string; dataDir?: string } };
      const exe = cfg.paths?.larpExe ? path.resolve(cfg.paths.larpExe) : '';
      if (cfg.paths?.dataDir && exe && path.resolve(path.dirname(exe)).toLowerCase() === path.resolve(installDir).toLowerCase()) {
        return cfg.paths.dataDir;
      }
    }
  } catch {
    // fall through
  }
  if (fs.existsSync(path.join(installDir, 'data'))) return path.join(installDir, 'data');
  const roaming = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'app.skuza.vodka', 'data');
  if (path.resolve(installDir).toLowerCase() === path.resolve(path.join(os.homedir(), 'Downloads', 'vodka')).toLowerCase() && fs.existsSync(roaming)) {
    return roaming;
  }
  return path.join(installDir, 'data');
}

export function vodkaCacheDir(installDir: string): string {
  if (fs.existsSync(path.join(installDir, 'cache'))) return path.join(installDir, 'cache');
  const data = vodkaDataDir(installDir);
  if (data.includes(`${path.sep}app.skuza.vodka${path.sep}`)) {
    return path.join(path.dirname(data), 'cache');
  }
  return path.join(installDir, 'cache');
}

export function validateVodkaInstallation(installDir: string): { valid: boolean; version: string | null; missingFiles: string[] } {
  const missing: string[] = [];
  if (!existsFile(path.join(installDir, 'vodka.exe'))) missing.push('vodka.exe');
  if (!fs.existsSync(path.join(installDir, 'shader-replace'))) missing.push('shader-replace');
  let version: string | null = null;
  const manifest = path.join(installDir, '.light-launcher-vodka.json');
  if (fs.existsSync(manifest)) {
    try {
      version = (JSON.parse(fs.readFileSync(manifest, 'utf8')) as { version?: string }).version || null;
    } catch {
      version = null;
    }
  }
  if (!version && fs.existsSync(path.join(installDir, 'CHANGELOG.md'))) {
    const head = fs.readFileSync(path.join(installDir, 'CHANGELOG.md'), 'utf8').slice(0, 400);
    const m = head.match(/v?\d+\.\d+\.\d+/);
    if (m) version = m[0].startsWith('v') ? m[0] : `v${m[0]}`;
  }
  return { valid: missing.length === 0, version, missingFiles: missing };
}

function listMods(installDir: string): VodkaInspection['mods'] {
  const dir = path.join(installDir, 'mods');
  if (!fs.existsSync(dir)) return [];
  try {
    return fs.readdirSync(dir)
      .filter((name) => /\.(dll|asi)(\.disabled)?$/i.test(name))
      .map((name) => ({
        name: name.replace(/\.disabled$/i, ''),
        enabled: !/\.disabled$/i.test(name),
        path: path.join(dir, name)
      }));
  } catch {
    return [];
  }
}

function listRuntimes(installDir: string): VodkaInspection['runtimes'] {
  const items = [
    ['Direct3D 12', path.join(installDir, 'D3D12', 'D3D12Core.dll')],
    ['DLSS', path.join(installDir, 'dlss')],
    ['FidelityFX', path.join(installDir, 'fsr')],
    ['Streamline', path.join(installDir, 'streamline')],
    ['XeSS', path.join(installDir, 'xess')],
    ['SDL3', path.join(installDir, 'SDL3.dll')],
    ['MFG Unlocker', path.join(installDir, 'mfg', 'MFGUnlocker.dll')]
  ] as const;
  return items.map(([name, p]) => ({ name, present: fs.existsSync(p), path: p }));
}

export async function inspectVodka(settings: LauncherSettings, running: boolean): Promise<VodkaInspection> {
  const installDir = defaultVodkaDir(settings);
  const check = validateVodkaInstallation(installDir);
  let latestVersion: string | null = null;
  let fetchError: string | null = null;
  let availableReleases: VodkaInspection['availableReleases'] = [];
  const fetched = await fetchGitHubReleases(VODKA_REPO, 2);
  if (fetched.error) fetchError = fetched.error;
  const stable = fetched.releases.filter((r) => !r.draft && !r.prerelease);
  const latest = stable[0] || null;
  latestVersion = latest?.tag_name || null;
  availableReleases = stable.slice(0, 20).map((r, idx) => {
    const asset = r.assets.find((a) => a.name === 'vodka-win64.zip');
    return {
      tagName: r.tag_name,
      name: r.name,
      prerelease: r.prerelease,
      isLatestStable: idx === 0,
      publishedAt: r.published_at,
      htmlUrl: r.html_url,
      assetName: asset?.name || 'vodka-win64.zip',
      sizeBytes: asset?.size || 0,
      body: r.body || ''
    };
  });
  const installed = existsFile(path.join(installDir, 'vodka.exe'));
  return {
    installed,
    valid: check.valid,
    installDir,
    installedVersion: check.version,
    missingFiles: check.missingFiles,
    detectedExternally: installed && !fs.existsSync(path.join(installDir, '.light-launcher-vodka.json')),
    latestVersion,
    updateAvailable: Boolean(check.valid && latestVersion && check.version && latestVersion !== check.version && !check.version.endsWith(latestVersion.replace(/^v/, ''))),
    availableReleases,
    fetchError,
    running,
    dataDir: vodkaDataDir(installDir),
    mods: listMods(installDir),
    runtimes: listRuntimes(installDir)
  };
}

function parseSha256Sums(text: string, fileName: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (m && path.basename(m[2].trim()) === fileName) return m[1].toLowerCase();
  }
  return null;
}

export async function installVodkaRelease(params: {
  settings: LauncherSettings;
  downloads: DownloadManager;
  tag?: string;
}): Promise<{ version: string; installDir: string }> {
  const fetched = await fetchGitHubReleases(VODKA_REPO, 2, true);
  if (fetched.error) throw new Error(fetched.error);
  const stable = fetched.releases.filter((r) => !r.draft && !r.prerelease);
  const release = params.tag ? stable.find((r) => r.tag_name === params.tag) : stable[0];
  if (!release) throw new Error('No matching VODKA release was found.');
  const zipAsset = release.assets.find((a) => a.name === 'vodka-win64.zip');
  const sumsAsset = release.assets.find((a) => a.name === 'SHA256SUMS.txt');
  if (!zipAsset) throw new Error(`VODKA ${release.tag_name} has no vodka-win64.zip.`);
  if (!sumsAsset) throw new Error(`VODKA ${release.tag_name} has no SHA256SUMS.txt.`);

  const installDir = defaultVodkaDir(params.settings);
  fs.mkdirSync(installDir, { recursive: true });
  const cacheDir = params.settings.downloadCacheDir;
  fs.mkdirSync(cacheDir, { recursive: true });
  const sumsPath = path.join(cacheDir, `vodka-${release.tag_name}-SHA256SUMS.txt`);
  const zipPath = path.join(cacheDir, `vodka-${release.tag_name}-win64.zip`);
  await params.downloads.downloadFile({
    label: `VODKA ${release.tag_name} checksums`,
    url: sumsAsset.browser_download_url,
    destPath: sumsPath
  });
  const expected = parseSha256Sums(fs.readFileSync(sumsPath, 'utf8'), 'vodka-win64.zip');
  if (!expected) throw new Error('SHA256SUMS.txt did not list vodka-win64.zip.');
  await params.downloads.downloadFile({
    label: `VODKA ${release.tag_name}`,
    url: zipAsset.browser_download_url,
    destPath: zipPath,
    expectedSha256: expected,
    expectedSizeBytes: zipAsset.size
  });
  const actual = await computeFileSha256(zipPath);
  if (actual !== expected) throw new Error('VODKA download failed SHA-256 verification.');

  const staging = path.join(cacheDir, `vodka-extract-${Date.now()}`);
  safeExtractZip(zipPath, staging, { unwrapSingleTopDir: ['vodka'] });
  const sourceRoot = existsFile(path.join(staging, 'vodka.exe'))
    ? staging
    : fs.existsSync(path.join(staging, 'vodka', 'vodka.exe'))
      ? path.join(staging, 'vodka')
      : staging;
  if (!existsFile(path.join(sourceRoot, 'vodka.exe'))) {
    throw new Error('VODKA archive did not contain vodka.exe.');
  }

  const preserve = new Set(['data', 'cache', 'mods', 'settings.ini', 'bindings.ini', 'launcher-config.json', 'ultrawide']);
  for (const name of fs.readdirSync(sourceRoot)) {
    if (preserve.has(name) && fs.existsSync(path.join(installDir, name))) continue;
    const from = path.join(sourceRoot, name);
    const to = path.join(installDir, name);
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(from, to, { recursive: true });
  }
  fs.writeFileSync(
    path.join(installDir, '.light-launcher-vodka.json'),
    JSON.stringify({ version: release.tag_name, installedAt: new Date().toISOString(), sha256: actual }, null, 2)
  );
  fs.rmSync(staging, { recursive: true, force: true });
  const check = validateVodkaInstallation(installDir);
  if (!check.valid) throw new Error(`VODKA install is missing ${check.missingFiles.join(', ')}.`);
  return { version: release.tag_name, installDir };
}

function writeIniValue(filePath: string, updates: Record<string, string>): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const lines = existing ? existing.split(/\r?\n/) : [];
  const seen = new Set<string>();
  const next = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#') || !trimmed.includes('=')) return line;
    const key = trimmed.slice(0, trimmed.indexOf('=')).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      seen.add(key);
      if (!updates[key] || updates[key] === 'default') return '';
      return `${key} = ${updates[key]}`;
    }
    return line;
  }).filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));
  for (const [key, value] of Object.entries(updates)) {
    if (!seen.has(key) && value && value !== 'default') next.push(`${key} = ${value}`);
  }
  fs.writeFileSync(filePath, next.filter((l, i, a) => !(l === '' && i === a.length - 1)).join('\r\n') + '\r\n', 'utf8');
}

export function applyVodkaPictureSettings(settings: LauncherSettings, installDir: string): void {
  const dataDir = vodkaDataDir(installDir);
  const ini = path.join(dataDir, '7952987A', 'settings.ini');
  const updates: Record<string, string> = {};
  const put = (key: string, value: string | undefined, allowDefault = true) => {
    if (value === undefined || value === '') return;
    if (!allowDefault && value === 'default') return;
    updates[key] = value;
  };
  put('resolution', settings.vodkaResolution || settings.resolution);
  put('display_mode', settings.vodkaDisplayMode);
  put('upscaler', settings.upscaler);
  put('upscaler_mode', settings.upscalerMode);
  put('frame_generation', settings.frameGeneration);
  put('frame_generator', settings.frameGenerator);
  put('reflex', settings.reflex);
  put('hdr', settings.hdr);
  put('texture_detail', settings.textureDetail);
  put('ray_reconstruction', settings.vodkaRayReconstruction);
  put('motion_blur', settings.vodkaMotionBlur);
  put('depth_of_field', settings.vodkaDepthOfField);
  put('vignette', settings.vodkaVignette);
  put('aim_vignette', settings.vodkaAimVignette);
  put('dark_edges', settings.vodkaDarkEdges);
  put('heat_haze', settings.vodkaHeatHaze);
  put('first_person_fov', settings.vodkaFirstPersonFov);
  put('frame_warp', settings.vodkaFrameWarp);
  put('panel_scale', settings.vodkaPanelScale);
  put('upscaler_sharpening', settings.vodkaUpscalerSharpening);
  if (settings.frameRate) updates.frame_rate = settings.vodkaFrameRate || settings.frameRate;
  if (Object.keys(updates).length) writeIniValue(ini, updates);
}

function setEnv(env: NodeJS.ProcessEnv, key: string, value: string | undefined): void {
  if (value !== undefined) env[key] = value;
}

export class VodkaManager {
  private proc: ChildProcess | null = null;
  private launching = false;

  isRunning(): boolean {
    return Boolean(this.proc && !this.proc.killed);
  }

  isLaunching(): boolean {
    return this.launching;
  }

  stop(): void {
    if (this.proc && !this.proc.killed) this.proc.kill();
  }

  launch(params: {
    settings: LauncherSettings;
    gpuName: string;
    withoutMods?: boolean;
    onLog: (line: string, level?: 'info' | 'warn' | 'error') => void;
    onStarted: () => void;
    onExited: (exitCode: number | null, crashReport: CrashReport | null) => void;
  }): void {
    if (this.isRunning() || this.launching) throw new Error('GTA VI is already launching or running.');
    const settings = params.settings;
    const installDir = defaultVodkaDir(settings);
    const exe = path.join(installDir, 'vodka.exe');
    const titleExe = path.join(settings.gameDir, 'game_scarlett_master.exe');
    if (!existsFile(exe)) throw new Error(`VODKA executable not found at ${exe}`);
    if (!existsFile(titleExe)) throw new Error(`GTA VI executable not found at ${titleExe}`);

    applyVodkaPictureSettings(settings, installDir);
    const dataDir = vodkaDataDir(installDir);
    const cacheDir = vodkaCacheDir(installDir);
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(path.join(installDir, 'logs'), { recursive: true });
    const logStream = fs.createWriteStream(path.join(installDir, 'logs', 'play.log'), { flags: 'w' });

    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) {
      if (key.startsWith('LARP_')) delete env[key];
    }
    env.LARP_LOG = 'info';
    env.NO_COLOR = '1';
    env.LARP_GAME_DIR = settings.gameDir;
    env.LARP_CACHE_DIR = cacheDir;
    env.LARP_DATA_DIR = dataDir;
    env.LARP_SHADER_REPLACE = path.join(installDir, 'shader-replace');
    env.LARP_DLSS_PATH = path.join(installDir, 'dlss');
    env.LARP_FSR_PATH = path.join(installDir, 'fsr');
    env.LARP_XESS_PATH = path.join(installDir, 'xess');
    if (fs.existsSync(path.join(installDir, 'streamline'))) env.LARP_STREAMLINE_DIR = path.join(installDir, 'streamline');
    env.LARP_FRAME_RATE = settings.vodkaFrameRate || settings.frameRate || '60';
    if (settings.vodkaResolution && settings.vodkaResolution !== 'default') env.LARP_RESOLUTION = settings.vodkaResolution;
    setEnv(env, 'LARP_RT', settings.vodkaRt || 'hardware');
    setEnv(env, 'LARP_ULTRAWIDE', settings.vodkaUltrawide ? '1' : '0');
    setEnv(env, 'LARP_SUBRENDER_WORKERS', String(settings.vodkaSubrenderWorkers || 8));
    setEnv(env, 'LARP_LAZY_PIPELINES', settings.vodkaLazyPipelines ? '1' : '0');
    setEnv(env, 'LARP_PERF_OVERLAY', settings.vodkaPerfOverlay ? '1' : '0');
    if (settings.vodkaHidePipelineBanner) env.LARP_HIDE_PIPELINE_BANNER = '1';
    if (settings.vodkaGameLanguage && settings.vodkaGameLanguage !== 'auto') env.LARP_GAME_LANGUAGE = settings.vodkaGameLanguage;
    if (settings.vodkaAllowTearing === false) env.LARP_NO_TEARING = '1';
    if (settings.vodkaVsync) env.LARP_VSYNC = '1';
    if (settings.vodkaAsyncCompute === false) env.LARP_ASYNC_COMPUTE = '0';
    if (settings.vodkaWeatherFix) env.LARP_WEATHER_FIX = '1';
    if (settings.vodkaGpuCrashDiagnostics) env.LARP_D3D12_DRED = '1';
    if (settings.vodkaDsTriggers === false) env.LARP_DS_TRIGGERS = '0';
    if (settings.vodkaDsHaptics === false) env.LARP_DS_HAPTICS = '0';
    env.LARP_DS_TRIGGER_STRENGTH = settings.vodkaDsTriggerStrength || 'strong';
    env.LARP_DS_LIGHTBAR = settings.vodkaDsLightbar || 'dynamic';
    if (settings.vodkaDsInput === 'sdl') {
      env.LARP_DUALSENSE = 'auto';
      env.LARP_DS_SDL = '1';
    } else if (settings.vodkaDsInput === 'native') {
      env.LARP_DUALSENSE = 'native';
      env.LARP_DS_SDL = '0';
    }
    const mfg = path.join(installDir, 'mfg', 'MFGUnlocker.dll');
    if (settings.vodkaUseMfgUnlocker !== false && fs.existsSync(mfg)) env.LARP_MFG_UNLOCKER = mfg;
    if (params.withoutMods || settings.vodkaDisableNativeMods) env.LARP_NO_MODS = '1';
    const modsDir = path.join(installDir, 'mods');
    if (fs.existsSync(modsDir)) env.LARP_MODS_DIR = modsDir;

    const consolePreset = settings.vodkaConsole || 'series-s';
    const args = ['run', titleExe, '--execute', '--console', consolePreset];
    if (settings.streamBudget && settings.streamBudget !== 'default') args.push('--stream-budget', settings.streamBudget);
    args.push('--');
    if (settings.skipIntro !== false) args.push('-skipToIIS');
    if (settings.customLaunchArgs.trim()) args.push(...settings.customLaunchArgs.trim().split(/\s+/).filter(Boolean));

    this.launching = true;
    const version = validateVodkaInstallation(installDir).version || 'vodka';
    params.onLog(`Launching GTA VI with VODKA (${consolePreset}, ${env.LARP_FRAME_RATE} fps)...`);
    const recent: string[] = [];
    const record = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString('utf8');
      logStream.write(text);
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        recent.push(trimmed);
        if (recent.length > 120) recent.shift();
        params.onLog(trimmed, isErr ? 'warn' : 'info');
      }
    };
    const proc = spawn(exe, args, { cwd: installDir, env, windowsHide: false });
    this.proc = proc;
    proc.stdout?.on('data', (d) => record(d, false));
    proc.stderr?.on('data', (d) => record(d, true));
    proc.on('spawn', () => {
      this.launching = false;
      params.onStarted();
    });
    const finish = (code: number | null, extra?: string) => {
      this.launching = false;
      this.proc = null;
      logStream.end();
      let report: CrashReport | null = null;
      if (extra || (code !== 0 && code !== null)) {
        report = buildCrashReport({
          runtimeVersion: version,
          consolePreset: consolePreset === 'series-x' ? 'series-x' : 'series-s',
          gpuName: params.gpuName,
          exitCode: code,
          logLines: extra ? [extra, ...recent] : recent,
          larpDir: installDir
        });
      }
      params.onExited(code, report);
    };
    proc.on('error', (err) => finish(-1, err.message));
    proc.on('exit', (code) => finish(code));
  }

  prepareShaders(settings: LauncherSettings, onLog: (line: string) => void): Promise<{ ok: boolean; code: number | null }> {
    const installDir = defaultVodkaDir(settings);
    const exe = path.join(installDir, 'vodka.exe');
    if (!existsFile(exe)) return Promise.reject(new Error('VODKA is not installed.'));
    const mode = settings.vodkaPrepareMode || 'full';
    const args = ['prepare-shaders', settings.gameDir];
    if (mode === 'balanced') args.push('--prepare-mode', 'balanced');
    else if (mode === 'fast') args.push('--prepare-mode', 'fast');
    else args.push('--pipelines');
    const env = { ...process.env, LARP_DATA_DIR: vodkaDataDir(installDir), LARP_CACHE_DIR: vodkaCacheDir(installDir), LARP_GAME_DIR: settings.gameDir };
    return new Promise((resolve, reject) => {
      const child = spawn(exe, args, { cwd: installDir, env, windowsHide: true });
      child.stdout?.on('data', (d) => onLog(String(d).trim()));
      child.stderr?.on('data', (d) => onLog(String(d).trim()));
      child.on('error', reject);
      child.on('exit', (code) => resolve({ ok: code === 0, code }));
    });
  }
}

export function toggleVodkaMod(installDir: string, modPath: string, enabled: boolean): void {
  const resolved = path.resolve(modPath);
  const modsRoot = path.resolve(installDir, 'mods');
  if (!resolved.toLowerCase().startsWith(modsRoot.toLowerCase())) throw new Error('Mod path is outside the VODKA mods folder.');
  if (!fs.existsSync(resolved)) throw new Error('Mod file was not found.');
  const disabled = resolved.toLowerCase().endsWith('.disabled');
  if (enabled && disabled) fs.renameSync(resolved, resolved.slice(0, -'.disabled'.length));
  if (!enabled && !disabled) fs.renameSync(resolved, `${resolved}.disabled`);
}

export function checkVodkaPcSetup(settings: LauncherSettings): Array<{ id: string; label: string; ok: boolean; detail: string }> {
  const installDir = defaultVodkaDir(settings);
  const checks: Array<{ id: string; label: string; ok: boolean; detail: string }> = [];
  const ramGB = os.totalmem() / 1024 ** 3;
  checks.push({ id: 'ram', label: 'System memory', ok: ramGB >= 15, detail: `${ramGB.toFixed(1)} GB installed` });
  checks.push({
    id: 'runtime',
    label: 'VODKA runtime',
    ok: validateVodkaInstallation(installDir).valid,
    detail: validateVodkaInstallation(installDir).valid ? installDir : `Missing ${validateVodkaInstallation(installDir).missingFiles.join(', ') || 'vodka.exe'}`
  });
  checks.push({
    id: 'shaders',
    label: 'Replacement shaders',
    ok: fs.existsSync(path.join(installDir, 'shader-replace')),
    detail: fs.existsSync(path.join(installDir, 'shader-replace')) ? 'shader-replace is present' : 'shader-replace folder is missing'
  });
  checks.push({
    id: 'game',
    label: 'Game executable',
    ok: existsFile(path.join(settings.gameDir, 'game_scarlett_master.exe')),
    detail: settings.gameDir || 'Game folder is not set'
  });
  const foreign = path.join(installDir, 'shader-replace');
  let foreignCount = 0;
  if (fs.existsSync(foreign)) {
    try {
      foreignCount = fs.readdirSync(foreign).filter((n) => /victory|larpcity|larp-city/i.test(n)).length;
    } catch {
      foreignCount = 0;
    }
  }
  checks.push({
    id: 'foreign-shaders',
    label: 'Foreign shader packs',
    ok: foreignCount === 0,
    detail: foreignCount === 0 ? 'No Victory or LarpCity shader files detected by name' : `${foreignCount} foreign shader file(s) found`
  });
  return checks;
}

export function importLarpCitySavesIntoVodka(larpDir: string, settings: LauncherSettings): { copied: number; dest: string; backup: string | null } {
  const installDir = defaultVodkaDir(settings);
  const destRoot = path.join(vodkaDataDir(installDir), '7952987A', 'saves');
  const srcCandidates = [
    path.join(larpDir, 'data', '7952987A', 'saves'),
    path.join(process.env.LOCALAPPDATA || '', 'larp', 'data', '7952987A', 'saves')
  ];
  const src = srcCandidates.find((p) => p && fs.existsSync(p));
  if (!src) throw new Error('No LarpCity saves were found to import.');
  let backup: string | null = null;
  if (fs.existsSync(destRoot)) {
    backup = `${destRoot}-backup-${Date.now()}`;
    fs.cpSync(destRoot, backup, { recursive: true });
  }
  fs.mkdirSync(destRoot, { recursive: true });
  fs.cpSync(src, destRoot, { recursive: true });
  return { copied: 1, dest: destRoot, backup };
}
