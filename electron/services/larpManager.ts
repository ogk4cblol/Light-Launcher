import fs from 'fs';
import os from 'os';
import path from 'path';
import { ChildProcess, spawn } from 'child_process';
import {
  ConsolePreset,
  CrashReport,
  GpuVendor,
  InstallManifest,
  InstallPlan,
  InstalledRuntimeVersion,
  LauncherSettings
} from './types';
import { DownloadManager, computeFileSha256, safeExtractZip } from './downloadManager';
import { updateLarpPictureSettings, writeLarpGameDirTxt, writeLarpOptionsIni } from './config';

export const REQUIRED_LARP_FILES = [
  path.join('bin', 'larp.exe'),
  path.join('bin', 'D3D12', 'D3D12Core.dll')
];

export function validateLarpInstallation(larpDir: string): {
  valid: boolean;
  version: string | null;
  gpuVendor: GpuVendor;
  missingFiles: string[];
  manifest: InstallManifest | null;
} {
  if (!larpDir || !fs.existsSync(larpDir)) {
    return {
      valid: false,
      version: null,
      gpuVendor: 'unknown',
      missingFiles: [...REQUIRED_LARP_FILES],
      manifest: null
    };
  }

  const missingFiles = REQUIRED_LARP_FILES.filter((rel) => !fs.existsSync(path.join(larpDir, rel)));

  let manifest: InstallManifest | null = null;
  const manifestPath = path.join(larpDir, '.light-launcher-manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as InstallManifest;
    } catch {
      // ignore
    }
  }

  let version: string | null = manifest?.finalVersion || null;
  let gpuVendor: GpuVendor = manifest?.gpuVendor || 'unknown';

  const buildTxt = path.join(larpDir, 'BUILD.txt');
  if (fs.existsSync(buildTxt)) {
    try {
      const firstLine = fs.readFileSync(buildTxt, 'utf8').split(/\r?\n/)[0] || '';
      const vm = firstLine.match(/v\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?/i);
      if (vm && !version) version = vm[0];
      const lower = firstLine.toLowerCase();
      if (gpuVendor === 'unknown') {
        if (lower.includes('nvidia')) gpuVendor = 'nvidia';
        else if (lower.includes('amd')) gpuVendor = 'amd';
        else if (lower.includes('intel')) gpuVendor = 'intel';
      }
    } catch {
      // ignore
    }
  }

  return {
    valid: missingFiles.length === 0,
    version,
    gpuVendor,
    missingFiles,
    manifest
  };
}

/**
 * Automatically detects existing LarpCity installations across configured & common user locations,
 * including installations created manually outside Save Editor / Light Launcher.
 */
export function detectLarpInstallations(configuredLarpDir?: string): string[] {
  const found = new Set<string>();
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');

  const candidates = [
    path.join(home, 'Downloads', 'larpc'),
    configuredLarpDir,
    path.join(home, 'Downloads', 'Larp'),
    path.join(home, 'Downloads', 'LarpCity'),
    path.join(home, 'Desktop', 'larpc'),
    path.join(home, 'Desktop', 'Larp'),
    path.join(home, 'Games', 'larpc'),
    path.join(home, 'Games', 'Larp'),
    path.join(localAppData, 'larpc'),
    path.join(localAppData, 'Larp'),
    'C:\\larpc',
    'C:\\Larp',
    'C:\\Games\\Larp',
    'D:\\Larp',
    'D:\\Games\\Larp'
  ].filter((c): c is string => Boolean(c && c.trim()));

  for (const dir of candidates) {
    try {
      const resolved = path.resolve(dir);
      const exe = path.join(resolved, 'bin', 'larp.exe');
      if (fs.existsSync(exe) && fs.statSync(exe).isFile()) {
        found.add(resolved);
      }
    } catch {
      // ignore unreadable paths
    }
  }
  return Array.from(found);
}

export interface LarpUninstallPreview {
  installDir: string;
  itemsToRemove: string[];
  preservedItems: string[];
}

const LARP_PROTECTED_PREFIXES = [
  'data',
  'profiles',
  'logs',
  '_optimization_backups',
  'options.ini',
  'controls.ini',
  'user.env',
  'user.ps1',
  'game-dir.txt',
  'game_scarlett_master.exe'
];

function isProtectedLarpPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (!norm || norm.endsWith('.rpf')) return true;
  return LARP_PROTECTED_PREFIXES.some((p) => norm === p || norm.startsWith(`${p}/`));
}

export function buildLarpUninstallPreview(larpDir: string): LarpUninstallPreview {
  const resolved = path.resolve(larpDir);
  const itemsToRemove: string[] = [];
  const manifestPath = path.join(resolved, '.light-launcher-manifest.json');

  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as InstallManifest;
      for (const rel of manifest.installedFiles || []) {
        if (isProtectedLarpPath(rel)) continue;
        if (fs.existsSync(path.join(resolved, rel))) {
          itemsToRemove.push(rel);
        }
      }
      itemsToRemove.push('.light-launcher-manifest.json');
    } catch {
      // fall through to standard runtime files
    }
  }

  if (itemsToRemove.length === 0) {
    const standardRuntimeItems = [
      'bin',
      'BUILD.txt',
      'series-s.cmd',
      'series-x.cmd',
      'configure.cmd',
      'update-from-old-folder.cmd',
      'FRAME-GENERATION.md',
      'README.txt',
      'LICENSE.txt',
      '.light-launcher-manifest.json'
    ];
    for (const item of standardRuntimeItems) {
      if (fs.existsSync(path.join(resolved, item))) {
        itemsToRemove.push(item);
      }
    }
  }

  return {
    installDir: resolved,
    itemsToRemove: Array.from(new Set(itemsToRemove)),
    preservedItems: [
      'Game saves & title data (data\\7952987A\\saves)',
      'User configuration files (options.ini, controls.ini, user.env, profiles\\)',
      'Save backups created by Light Launcher',
      'GTA VI game files & .rpf archives',
      'Darner runtime & unrelated mods'
    ]
  };
}

export function safeUninstallLarp(
  larpDir: string,
  onLog?: (msg: string, level?: 'info' | 'warn' | 'error') => void
): { removedItems: string[]; preservedItems: string[] } {
  const resolved = path.resolve(larpDir);
  const preview = buildLarpUninstallPreview(resolved);
  const removedItems: string[] = [];

  for (const rel of preview.itemsToRemove) {
    if (isProtectedLarpPath(rel)) continue;
    const abs = path.resolve(resolved, rel);
    if (!abs.toLowerCase().startsWith(resolved.toLowerCase() + path.sep)) continue;
    if (!fs.existsSync(abs)) continue;
    try {
      fs.rmSync(abs, { recursive: true, force: true });
      removedItems.push(rel);
    } catch (err) {
      onLog?.(`Could not remove ${rel}: ${err instanceof Error ? err.message : String(err)}`, 'warn');
    }
  }

  onLog?.(
    `Safely uninstalled LarpCity runtime (${removedItems.length} runtime item(s) removed). Saves, configs, game files, and Darner were preserved.`
  );
  return { removedItems, preservedItems: preview.preservedItems };
}

export class LarpManager {
  private gameProc: ChildProcess | null = null;
  private launching = false;
  private installLock = false;

  isGameRunning(): boolean {
    return Boolean(this.gameProc && !this.gameProc.killed);
  }

  isLaunching(): boolean {
    return this.launching;
  }

  /**
   * Applies an InstallPlan (FULL -> intermediate UPDATE -> final UPDATE/EXE) with automatic backup & rollback.
   */
  async executeInstallPlan(params: {
    plan: InstallPlan;
    targetDir: string;
    downloadCacheDir: string;
    downloadManager: DownloadManager;
    onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
    onProgress?: (percent: number, detail: string) => void;
  }): Promise<InstallManifest> {
    if (this.installLock) {
      throw new Error('Another installation or update is already in progress.');
    }
    if (this.isGameRunning()) {
      throw new Error('Close GTA VI before installing or updating LarpCity.');
    }
    if (!params.plan.resolvable || params.plan.steps.length === 0) {
      throw new Error(params.plan.errorReason || 'Installation plan could not be resolved.');
    }

    this.installLock = true;
    const backupBinDir = path.join(params.targetDir, `_rollback_bin_${Date.now()}`);
    const binDir = path.join(params.targetDir, 'bin');
    let createdBackup = false;

    try {
      fs.mkdirSync(params.targetDir, { recursive: true });
      fs.mkdirSync(params.downloadCacheDir, { recursive: true });

      // Back up existing bin\ before modifying so we can roll back cleanly if anything fails
      if (fs.existsSync(binDir)) {
        params.onLog('Backing up existing LarpCity bin\\ directory for rollback safety...');
        fs.cpSync(binDir, backupBinDir, { recursive: true });
        createdBackup = true;
      }

      const installedFiles = new Set<string>();
      const assetIds: number[] = [];
      const intermediateUpdates: string[] = [];

      for (let i = 0; i < params.plan.steps.length; i++) {
        const step = params.plan.steps[i];
        assetIds.push(step.assetId);
        if (i > 0 && i < params.plan.steps.length - 1) {
          intermediateUpdates.push(step.releaseTag);
        }

        const localFile = path.join(params.downloadCacheDir, `${step.releaseTag}_${step.assetName}`);
        params.onLog(`[${i + 1}/${params.plan.steps.length}] Downloading ${step.assetName}...`);

        await params.downloadManager.downloadFile({
          label: `LarpCity ${step.releaseTag} (${step.kind.toUpperCase()})`,
          url: step.downloadUrl,
          destPath: localFile,
          expectedSha256: step.expectedSha256,
          expectedSizeBytes: step.size
        });

        if (step.kind === 'exe') {
          fs.mkdirSync(binDir, { recursive: true });
          const targetExe = path.join(binDir, 'larp.exe');
          const tmp = `${targetExe}.lltmp`;
          fs.copyFileSync(localFile, tmp);
          fs.renameSync(tmp, targetExe);
          installedFiles.add('bin/larp.exe');
          params.onLog(`Applied standalone executable update ${step.releaseTag}.`);
        } else {
          params.onLog(`Extracting ${step.assetName} into ${params.targetDir}...`);
          const files = safeExtractZip(localFile, params.targetDir, {
            unwrapSingleTopDir: ['Larp', 'larp'],
            onProgress: (pct, entry) => params.onProgress?.(pct, `Extracting ${entry}`)
          });
          files.forEach((f) => installedFiles.add(f));
        }
      }

      // Verify installation after applying all steps
      const check = validateLarpInstallation(params.targetDir);
      if (!check.valid) {
        throw new Error(
          `Post-install verification failed — missing required files: ${check.missingFiles.join(', ')}`
        );
      }

      const larpExeHash = await computeFileSha256(path.join(binDir, 'larp.exe'));
      const manifest: InstallManifest = {
        baseVersion: params.plan.baseVersion || params.plan.targetVersion,
        intermediateUpdates,
        finalVersion: params.plan.targetVersion,
        gpuVendor: params.plan.gpuVendor,
        assetIds,
        fileHashes: { 'bin/larp.exe': larpExeHash },
        installedAt: new Date().toISOString(),
        installedFiles: Array.from(installedFiles),
        installDir: params.targetDir,
        source: 'github'
      };
      fs.writeFileSync(
        path.join(params.targetDir, '.light-launcher-manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf8'
      );

      // Remove rollback backup after successful verification
      if (createdBackup && fs.existsSync(backupBinDir)) {
        fs.rmSync(backupBinDir, { recursive: true, force: true });
      }
      params.onLog(`LarpCity ${params.plan.targetVersion} installed and verified successfully.`);
      return manifest;
    } catch (err) {
      params.onLog(
        `Installation failed: ${err instanceof Error ? err.message : String(err)}. Rolling back...`,
        'error'
      );
      if (createdBackup && fs.existsSync(backupBinDir)) {
        try {
          if (fs.existsSync(binDir)) fs.rmSync(binDir, { recursive: true, force: true });
          fs.renameSync(backupBinDir, binDir);
          params.onLog('Previous working LarpCity runtime restored cleanly.', 'warn');
        } catch (rbErr) {
          params.onLog(`Rollback warning: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`, 'error');
        }
      }
      throw err;
    } finally {
      this.installLock = false;
    }
  }

  /**
   * Installs from one or more local ZIP files (automatically ordering FULL packages before UPDATE packages).
   */
  async installFromLocalZips(params: {
    zipPaths: string[];
    targetDir: string;
    onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  }): Promise<InstallManifest> {
    if (this.installLock) throw new Error('Another installation is already running.');
    if (this.isGameRunning()) throw new Error('Close the game before installing packages.');

    this.installLock = true;
    try {
      fs.mkdirSync(params.targetDir, { recursive: true });
      // Order FULL archives before UPDATE archives
      const ordered = [...params.zipPaths].sort((a, b) => {
        const aIsUpd = /update|patch/i.test(path.basename(a)) ? 1 : 0;
        const bIsUpd = /update|patch/i.test(path.basename(b)) ? 1 : 0;
        return aIsUpd - bIsUpd;
      });

      const installedFiles = new Set<string>();
      for (const z of ordered) {
        params.onLog(`Extracting local package ${path.basename(z)}...`);
        const files = safeExtractZip(z, params.targetDir, { unwrapSingleTopDir: ['Larp', 'larp'] });
        files.forEach((f) => installedFiles.add(f));
      }

      const check = validateLarpInstallation(params.targetDir);
      if (!check.valid) {
        throw new Error(
          `Incomplete local install — missing required files: ${check.missingFiles.join(', ')}. Make sure you include a FULL LarpCity package.`
        );
      }

      const larpExeHash = await computeFileSha256(path.join(params.targetDir, 'bin', 'larp.exe'));
      const manifest: InstallManifest = {
        baseVersion: check.version || 'local',
        intermediateUpdates: [],
        finalVersion: check.version || 'local',
        gpuVendor: check.gpuVendor,
        assetIds: [],
        fileHashes: { 'bin/larp.exe': larpExeHash },
        installedAt: new Date().toISOString(),
        installedFiles: Array.from(installedFiles),
        installDir: params.targetDir,
        source: 'local-zip'
      };
      fs.writeFileSync(
        path.join(params.targetDir, '.light-launcher-manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf8'
      );
      params.onLog(`Local LarpCity package (${manifest.finalVersion}) verified and ready.`);
      return manifest;
    } finally {
      this.installLock = false;
    }
  }

  listInstalledVersions(versionsRootDir: string, activeLarpDir: string): InstalledRuntimeVersion[] {
    const dirs = new Set<string>();
    if (activeLarpDir && fs.existsSync(activeLarpDir)) {
      dirs.add(path.resolve(activeLarpDir));
    }
    if (versionsRootDir && fs.existsSync(versionsRootDir)) {
      for (const entry of fs.readdirSync(versionsRootDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          dirs.add(path.resolve(path.join(versionsRootDir, entry.name)));
        }
      }
    }

    const activeResolved = activeLarpDir ? path.resolve(activeLarpDir).toLowerCase() : '';
    const list: InstalledRuntimeVersion[] = [];
    for (const dir of dirs) {
      const check = validateLarpInstallation(dir);
      list.push({
        version: check.version || path.basename(dir),
        dir,
        isActive: dir.toLowerCase() === activeResolved,
        gpuVendor: check.gpuVendor,
        installedAt: check.manifest?.installedAt || fs.statSync(dir).mtime.toISOString(),
        valid: check.valid,
        missingFiles: check.missingFiles,
        manifest: check.manifest
      });
    }
    return list;
  }

  /**
   * Launches GTA VI directly through bin\larp.exe using the exact verified arguments & environment
   * from upstream bin\launch.ps1, streaming real process output and detecting exit codes.
   */
  launchGame(params: {
    settings: LauncherSettings;
    gpuName: string;
    withoutMods?: boolean;
    onLog: (line: string, level?: 'info' | 'warn' | 'error') => void;
    onStarted: () => void;
    onExited: (exitCode: number | null, crashReport: CrashReport | null) => void;
  }): void {
    if (this.isGameRunning() || this.launching) {
      throw new Error('GTA VI is already launching or running.');
    }

    const { settings } = params;
    const larpExe = path.join(settings.larpDir, 'bin', 'larp.exe');
    const titleExe = path.join(settings.gameDir, 'game_scarlett_master.exe');
    if (!fs.existsSync(larpExe)) {
      throw new Error(`LarpCity executable not found at ${larpExe}`);
    }
    if (!fs.existsSync(titleExe)) {
      throw new Error(`GTA VI executable not found at ${titleExe}`);
    }

    // Sync options.ini, game-dir.txt, and picture settings before launch
    writeLarpGameDirTxt(settings.larpDir, settings.gameDir);
    writeLarpOptionsIni(settings.larpDir, settings.frameRate, settings.streamBudget);
    updateLarpPictureSettings(settings.larpDir, {
      resolution: settings.resolution,
      upscaler: settings.upscaler,
      upscaler_mode: settings.upscalerMode,
      frame_generation: settings.frameGeneration,
      frame_generator: settings.frameGenerator,
      reflex: settings.reflex,
      hdr: settings.hdr,
      texture_detail: settings.textureDetail,
      display_mode: settings.vodkaDisplayMode,
      ray_reconstruction: settings.vodkaRayReconstruction,
      motion_blur: settings.vodkaMotionBlur,
      depth_of_field: settings.vodkaDepthOfField,
      vignette: settings.vodkaVignette,
      aim_vignette: settings.vodkaAimVignette,
      dark_edges: settings.vodkaDarkEdges,
      heat_haze: settings.vodkaHeatHaze,
      first_person_fov: settings.vodkaFirstPersonFov,
      frame_warp: settings.vodkaFrameWarp,
      panel_scale: settings.vodkaPanelScale,
      upscaler_sharpening: settings.vodkaUpscalerSharpening
    });

    const binDir = path.join(settings.larpDir, 'bin');
    const cacheDir = path.join(settings.larpDir, 'cache');
    const dataDir = path.join(settings.larpDir, 'data');
    const logsDir = path.join(settings.larpDir, 'logs');
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });

    const logFile = path.join(logsDir, 'play.log');
    const logStream = fs.createWriteStream(logFile, { flags: 'w' });

    // Clean inherited LARP_* variables and build exact upstream environment
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) {
      if (key.startsWith('LARP_')) delete env[key];
    }
    env.LARP_CACHE_DIR = cacheDir;
    env.LARP_DATA_DIR = dataDir;
    env.LARP_FRAME_RATE = settings.frameRate;
    env.LARP_DLSS_PATH = path.join(binDir, 'dlss');
    env.LARP_FSR_PATH = path.join(binDir, 'fsr');
    env.LARP_DS_TRIGGERS = '1';
    env.LARP_PROMPTS = 'auto';
    env.LARP_TRAINER = '1';
    if (params.withoutMods) {
      env.MENYOO_DX12 = '0';
    }

    // Read optional user.env overrides if present
    const userEnvPath = path.join(settings.larpDir, 'user.env');
    if (fs.existsSync(userEnvPath)) {
      try {
        for (const rawLine of fs.readFileSync(userEnvPath, 'utf8').split(/\r?\n/)) {
          const t = rawLine.trim();
          if (!t || t.startsWith('#') || t.startsWith(';')) continue;
          const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
          if (!m) continue;
          const k = m[1];
          const v = m[2].replace(/^["']|["']$/g, '');
          if (v) env[k] = v;
          else delete env[k];
        }
      } catch {
        // non-fatal
      }
    }

    const args: string[] = ['run', titleExe, '--execute'];
    if (settings.consolePreset === 'series-s') {
      args.push('--console', 'series-s');
    }
    if (settings.streamBudget && settings.streamBudget !== 'default') {
      args.push('--stream-budget', settings.streamBudget);
    }
    args.push('--');
    if (settings.skipIntro) {
      args.push('-skipToIIS');
    }
    if (settings.customLaunchArgs.trim()) {
      const extra = settings.customLaunchArgs.trim().split(/\s+/).filter(Boolean);
      args.push(...extra);
    }

    this.launching = true;
    const runtimeCheck = validateLarpInstallation(settings.larpDir);
    const runtimeVersion = runtimeCheck.version || 'unknown';
    params.onLog(
      `Launching GTA VI (${settings.consolePreset === 'series-s' ? 'Xbox Series S' : 'Xbox Series X'}, ${settings.frameRate} fps, budget: ${settings.streamBudget})...`
    );

    const recentOutput: string[] = [];
    const recordLine = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString('utf8');
      logStream.write(text);
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        recentOutput.push(trimmed);
        if (recentOutput.length > 80) recentOutput.shift();
        params.onLog(trimmed, isErr ? 'warn' : 'info');
      }
    };

    const proc = spawn(larpExe, args, {
      cwd: settings.larpDir,
      env,
      windowsHide: false
    });

    this.gameProc = proc;
    proc.stdout?.on('data', (d) => recordLine(d, false));
    proc.stderr?.on('data', (d) => recordLine(d, true));

    proc.on('spawn', () => {
      this.launching = false;
      params.onStarted();
    });

    proc.on('error', (err) => {
      this.launching = false;
      this.gameProc = null;
      logStream.end();
      const report = buildCrashReport({
        runtimeVersion,
        consolePreset: settings.consolePreset,
        gpuName: params.gpuName,
        exitCode: -1,
        logLines: [err.message, ...recentOutput],
        larpDir: settings.larpDir
      });
      params.onExited(-1, report);
    });

    proc.on('exit', (code) => {
      this.launching = false;
      this.gameProc = null;
      logStream.end();
      let crashReport: CrashReport | null = null;
      if (code !== 0 && code !== null) {
        crashReport = buildCrashReport({
          runtimeVersion,
          consolePreset: settings.consolePreset,
          gpuName: params.gpuName,
          exitCode: code,
          logLines: recentOutput,
          larpDir: settings.larpDir
        });
      }
      params.onExited(code, crashReport);
    });
  }

  stopGame(): void {
    if (this.gameProc && !this.gameProc.killed) {
      this.gameProc.kill();
    }
  }
}

export function buildCrashReport(params: {
  runtimeVersion: string;
  consolePreset: ConsolePreset;
  gpuName: string;
  exitCode: number | null;
  logLines: string[];
  larpDir: string;
}): CrashReport {
  const joined = params.logLines.join('\n');
  const lower = joined.toLowerCase();
  const confirmedErrors: string[] = [];
  const possibleCauses: string[] = [];
  const suggestions: string[] = [];

  if (lower.includes('0x887a0005') || lower.includes('device_removed') || lower.includes('device lost')) {
    confirmedErrors.push('DirectX 12 Device Removed / Device Lost (0x887A0005).');
    suggestions.push('NVIDIA GPUs: Raise NVIDIA shader heap to 2048 MB (`larp.exe nv-profile --mb 2048`).');
    suggestions.push('Switch Console preset to Xbox Series S or lower Stream Budget in Settings -> Graphics.');
  }
  if (lower.includes('out of memory') || lower.includes('e_outofmemory')) {
    confirmedErrors.push('GPU or system ran out of memory.');
    suggestions.push('Switch to Xbox Series S preset and set Texture Detail to 1 level down.');
  }
  if (lower.includes('dxgi.dll') || lower.includes('menyoo')) {
    possibleCauses.push('A DXGI proxy mod (Menyoo / OptiScaler / ReShade) was active during the crash.');
    suggestions.push('Try launching without managed mods via the three-dot menu to isolate mod conflicts.');
  }
  if (lower.includes('execute 0x0') || lower.includes('nothing mapped there') && lower.includes('at 0x0')) {
    confirmedErrors.push(
      'The compatibility layer called a null function pointer (access violation 0xC0000005 at address 0x0). This happened inside the game runtime, not in the Light Launcher window.'
    );
    possibleCauses.push(
      'A missing or unloaded runtime callback, a GPU driver fault, or a hitch while the card was already busy. The frame log before the fault is the useful part: frame time, VRAM use, and GPU busy percent.'
    );
    suggestions.push('Update the active runtime, test once without mods, and lower texture detail or switch to the Series S preset if VRAM was near its budget.');
    suggestions.push('If this repeats at the same place, turn on GPU crash details for one run and keep the log.');
  }
  if (lower.includes('of a budget of') && lower.includes("card's own in use")) {
    const mem = joined.match(/card's own in use\s+(\d+)\s+MB of a budget of\s+(\d+)\s+MB/i);
    if (mem) {
      const used = Number(mem[1]);
      const budget = Number(mem[2]);
      if (budget > 0 && used / budget >= 0.8) {
        possibleCauses.push(`Card memory was ${used} MB of a ${budget} MB budget shortly before the exit.`);
        suggestions.push('Lower texture detail or resolution if the card memory stays above about 80% of its budget.');
      }
    }
  }
  if (
    params.exitCode === 3221225477 ||
    params.exitCode === -1073741819 ||
    lower.includes('0xc0000005') ||
    lower.includes('backtracebreakpad')
  ) {
    confirmedErrors.push(
      `Game engine Access Violation (0xC0000005 / exit code ${params.exitCode ?? 3221225477}) inside the game runtime — this crash occurred inside GTA VI / the compatibility layer itself, not Light Launcher.`
    );
    possibleCauses.push(
      'Internal GTA VI or compatibility-layer stability bug, corrupted shader cache, GPU driver timeout/overclock, or an incompatible mod/menu.'
    );
    suggestions.push(
      'If you have a 12 GB+ GPU (e.g., RTX 4070 SUPER), try the Series X preset instead of Series S, test once without mods, and verify your game files if it crashes in the same spot.'
    );
  }
  if (confirmedErrors.length === 0) {
    confirmedErrors.push(`Process exited unexpectedly with exit code ${params.exitCode ?? 'unknown'}.`);
    possibleCauses.push('Incomplete shader cache compilation, GPU driver timeout, or incompatible runtime/mod combination.');
    suggestions.push('Check the LOG tab for the last lines before exit and try verifying the installation.');
  }

  let crashLogPath: string | null = null;
  const candidate = path.join(params.larpDir, 'data', '7952987A', 'crashes.log');
  if (fs.existsSync(candidate)) crashLogPath = candidate;

  return {
    id: `crash_${Date.now()}`,
    timestamp: new Date().toISOString(),
    runtimeVersion: params.runtimeVersion,
    consolePreset: params.consolePreset,
    gpuName: params.gpuName,
    exitCode: params.exitCode,
    confirmedErrors,
    possibleCauses,
    suggestions,
    logExcerpt: joined.slice(-3000),
    crashLogPath
  };
}
