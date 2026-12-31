import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { ConfigManager, readLarpOptionsIni, updateLarpPictureSettings, writeLarpGameDirTxt, writeLarpOptionsIni } from './services/config';
import { detectHardware } from './services/hardware';
import { autoDetectDirectories, validateGameDirectory } from './services/gameValidator';
import { buildReleaseCatalog, fetchGitHubReleases, fetchGitHubTags, resolveInstallPlan } from './services/releaseResolver';
import { DownloadManager } from './services/downloadManager';
import {
  buildLarpUninstallPreview,
  detectLarpInstallations,
  LarpManager,
  safeUninstallLarp,
  validateLarpInstallation
} from './services/larpManager';
import {
  buildDarnerUninstallPreview,
  compareDarnerVersions,
  DarnerManager,
  fetchDarnerReleases,
  inspectDarnerInstallation,
  resolveDarnerInstallDir
} from './services/darnerManager';
import {
  createSaveBackup,
  deleteSaveContainer,
  importExternalSaves,
  listSaveBackups,
  renameSaveBackup,
  resolveActiveSaveRoot,
  restoreSaveBackup,
  scanRealSaves
} from './services/saveManager';
import { MenyooManager } from './services/menyooManager';
import { SaveGarageManager } from './services/saveGarageManager';
import {
  deleteDiscoveredSaveWithBackup,
  discoverAllSaveSources,
  duplicateDiscoveredSave
} from './services/saveDiscovery';
import { LauncherUpdater } from './services/launcherUpdater';
import { DiagnosticsService } from './services/diagnostics';
import { buildJoinLink, isAmericasMInstalled, PublicServerList } from './services/publicServers';
import {
  VodkaManager,
  checkVodkaPcSetup,
  applyVodkaPictureSettings,
  defaultVodkaDir,
  importLarpCitySavesIntoVodka,
  inspectVodka,
  installVodkaRelease,
  toggleVodkaMod,
  validateVodkaInstallation
} from './services/vodkaManager';
import { HardwareInfo, LauncherSettings, LauncherStateSnapshot, PublicServersResult } from './services/types';

let mainWindow: BrowserWindow | null = null;
let configManager: ConfigManager;
let diagnostics: DiagnosticsService;
let downloadManager: DownloadManager;
let larpManager: LarpManager;
let darnerManager: DarnerManager;
let vodkaManager: VodkaManager;
let runtimeInstallBusy = 0;

async function duringRuntimeInstall<T>(work: () => Promise<T>): Promise<T> {
  runtimeInstallBusy += 1;
  try {
    return await work();
  } finally {
    runtimeInstallBusy = Math.max(0, runtimeInstallBusy - 1);
  }
}
let menyooManager: MenyooManager;
let saveGarageManager: SaveGarageManager;
let launcherUpdater: LauncherUpdater;
let cachedHardware: HardwareInfo | null = null;
let saveWatcher: fs.FSWatcher | null = null;

function notifyStateChanged(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('event:state-changed');
  }
}

function setupSaveWatcher(larpDir: string, customSaveDir?: string): void {
  if (saveWatcher) {
    saveWatcher.close();
    saveWatcher = null;
  }
  const saveRoot = resolveActiveSaveRoot(larpDir, customSaveDir);
  if (!saveRoot || !fs.existsSync(saveRoot)) return;
  let timer: NodeJS.Timeout | null = null;
  try {
    saveWatcher = fs.watch(saveRoot, { recursive: true }, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => notifyStateChanged(), 800);
    });
  } catch {
    // ignore watcher failures on unsupported filesystems
  }
}

async function getHardware(): Promise<HardwareInfo> {
  if (!cachedHardware) {
    const s = configManager.getSettings();
    cachedHardware = await detectHardware(s.larpDir || s.gameDir || 'C:\\');
  }
  return cachedHardware;
}

function menyooTargetDirs(settings: LauncherSettings): string[] {
  const dirs: string[] = [];
  const addBin = (root: string) => {
    if (!root) return;
    const bin = path.join(root, 'bin');
    if (fs.existsSync(bin)) dirs.push(bin);
  };
  addBin(settings.larpDir);
  addBin(settings.larpAmdDir);
  const vodka = defaultVodkaDir(settings);
  if (vodka && fs.existsSync(path.join(vodka, 'vodka.exe'))) dirs.push(vodka);
  const darnerDirs = [settings.darnerDir, settings.gameDir].filter(Boolean);
  for (const dir of darnerDirs) {
    if (fs.existsSync(path.join(dir, 'darner.exe'))) dirs.push(dir);
  }
  return [...new Set(dirs.map((dir) => path.resolve(dir)))];
}

function activeMenyooDir(settings: LauncherSettings): string {
  if (settings.activeRuntime === 'vodka') return defaultVodkaDir(settings);
  if (settings.activeRuntime === 'larp-amd') return path.join(settings.larpAmdDir || settings.larpDir || '', 'bin');
  if (settings.activeRuntime === 'darner') {
    if (settings.darnerDir && fs.existsSync(path.join(settings.darnerDir, 'darner.exe'))) return settings.darnerDir;
    if (settings.gameDir && fs.existsSync(path.join(settings.gameDir, 'darner.exe'))) return settings.gameDir;
    return settings.darnerDir || settings.gameDir || '';
  }
  return path.join(settings.larpDir || '', 'bin');
}

function menyooStatusFor(settings: LauncherSettings) {
  const active = activeMenyooDir(settings);
  if (active && fs.existsSync(active)) return menyooManager.getStatus(`direct:${active}`);
  const fallback = menyooTargetDirs(settings).find((dir) => menyooManager.getStatus(`direct:${dir}`).installed);
  if (fallback) return menyooManager.getStatus(`direct:${fallback}`);
  return menyooManager.getStatus(`direct:${active || path.join(settings.larpDir || '', 'bin')}`);
}

function requireMenyooTargets(settings: LauncherSettings): string[] {
  const dirs = menyooTargetDirs(settings);
  if (!dirs.length) throw new Error('Install VODKA, LarpCity, LarpCity AMD, or Darner before installing Menyoo DX12.');
  return dirs;
}

async function activeRuntimeCheck(
  settings: LauncherSettings,
  larpCheck: ReturnType<typeof validateLarpInstallation>
): Promise<{ runtimeValid: boolean; runtimeVersion: string | null; runtimeMissingFiles: string[] }> {
  if (settings.activeRuntime === 'vodka') {
    const check = validateVodkaInstallation(defaultVodkaDir(settings));
    return { runtimeValid: check.valid, runtimeVersion: check.version, runtimeMissingFiles: check.missingFiles };
  }
  if (settings.activeRuntime === 'larp-amd') {
    const dir =
      settings.larpAmdDir && fs.existsSync(path.join(settings.larpAmdDir, 'bin', 'larp.exe'))
        ? settings.larpAmdDir
        : path.join(os.homedir(), 'Downloads', 'larp-amd');
    const check = validateLarpInstallation(dir);
    return { runtimeValid: check.valid, runtimeVersion: check.version, runtimeMissingFiles: check.missingFiles };
  }
  if (settings.activeRuntime === 'darner') {
    const status = await inspectDarnerInstallation({
      gameDir: settings.gameDir,
      configuredDarnerDir: settings.darnerDir,
      larpDir: settings.larpDir
    });
    return {
      runtimeValid: status.valid,
      runtimeVersion: status.installedVersion,
      runtimeMissingFiles: status.missingItems
    };
  }
  return {
    runtimeValid: larpCheck.valid,
    runtimeVersion: larpCheck.version,
    runtimeMissingFiles: larpCheck.missingFiles
  };
}

async function buildStateSnapshot(): Promise<LauncherStateSnapshot> {
  const settings = configManager.getSettings();
  const hardware = await getHardware();
  const gameValidation = validateGameDirectory(settings.gameDir);
  const runtimeCheck = validateLarpInstallation(settings.larpDir);
  const menyoo = menyooStatusFor(settings);

  return {
    appVersion: app.getVersion(),
    settings,
    hardware,
    gameValidation,
    ...(await activeRuntimeCheck(settings, runtimeCheck)),
    gameRunning: larpManager.isGameRunning() || darnerManager.isRunning() || vodkaManager.isRunning(),
    gameLaunching: larpManager.isLaunching() || vodkaManager.isLaunching(),
    playtime: configManager.getPlaytime(),
    menyoo,
    activeDownloads: downloadManager.getTasks()
  };
}

function createWindow(): void {
  const settings = configManager.getSettings();
  const bounds = settings.windowBounds;

  const rawW = bounds.width || 1280;
  const rawH = bounds.height || 800;
  // Restore compact 1280x800 launcher sizing (reverting oversized 1440-wide v1.2 default)
  const wasOversizedV12 = rawW >= 1400 && !bounds.maximized && bounds.height <= 920;
  const initW = wasOversizedV12 ? 1280 : Math.max(rawW, 960);
  const initH = wasOversizedV12 ? 800 : Math.max(rawH, 620);

  mainWindow = new BrowserWindow({
    title: 'Light Launcher',
    width: initW,
    height: initH,
    x: bounds.x,
    y: bounds.y,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#0c0d11',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (bounds.maximized) {
    mainWindow.maximize();
  }

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!configManager.getSettings().rememberWindowSize) return;
    const isMax = mainWindow.isMaximized();
    const b = mainWindow.getNormalBounds();
    configManager.updateSettings({
      windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: isMax }
    });
  };
  mainWindow.on('resized', saveBounds);
  mainWindow.on('moved', saveBounds);
  mainWindow.on('maximize', () => {
    saveBounds();
    mainWindow?.webContents.send('event:window-maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    saveBounds();
    mainWindow?.webContents.send('event:window-maximized', false);
  });

  const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());

  ipcMain.handle('app:get-state', () => buildStateSnapshot());
  ipcMain.handle('app:detect-dirs', () => autoDetectDirectories());

  ipcMain.handle('settings:update', async (_e, patch: Partial<LauncherSettings>) => {
    const prev = configManager.getSettings();
    const updated = configManager.updateSettings(patch);

    // Sync LarpCity options.ini / game-dir.txt when relevant settings change
    if (updated.larpDir && fs.existsSync(updated.larpDir) && (patch.frameRate || patch.streamBudget)) {
      writeLarpOptionsIni(updated.larpDir, updated.frameRate, updated.streamBudget);
    }
    if (updated.larpAmdDir && fs.existsSync(updated.larpAmdDir) && (patch.frameRate || patch.streamBudget)) {
      writeLarpOptionsIni(updated.larpAmdDir, updated.frameRate, updated.streamBudget);
    }
    if (updated.larpDir && fs.existsSync(updated.larpDir)) {
      if (
        patch.resolution || patch.vodkaResolution || patch.upscaler || patch.upscalerMode || patch.frameGeneration ||
        patch.frameGenerator || patch.reflex || patch.hdr || patch.textureDetail ||
        patch.vodkaDisplayMode || patch.vodkaRayReconstruction || patch.vodkaMotionBlur ||
        patch.vodkaDepthOfField || patch.vodkaVignette || patch.vodkaAimVignette ||
        patch.vodkaDarkEdges || patch.vodkaHeatHaze || patch.vodkaFirstPersonFov ||
        patch.vodkaFrameWarp || patch.vodkaPanelScale || patch.vodkaUpscalerSharpening
      ) {
        updateLarpPictureSettings(updated.larpDir, {
          resolution: updated.resolution,
          upscaler: updated.upscaler,
          upscaler_mode: updated.upscalerMode,
          frame_generation: updated.frameGeneration,
          frame_generator: updated.frameGenerator,
          reflex: updated.reflex,
          hdr: updated.hdr,
          texture_detail: updated.textureDetail,
          display_mode: updated.vodkaDisplayMode,
          ray_reconstruction: updated.vodkaRayReconstruction,
          motion_blur: updated.vodkaMotionBlur,
          depth_of_field: updated.vodkaDepthOfField,
          vignette: updated.vodkaVignette,
          aim_vignette: updated.vodkaAimVignette,
          dark_edges: updated.vodkaDarkEdges,
          heat_haze: updated.vodkaHeatHaze,
          first_person_fov: updated.vodkaFirstPersonFov,
          frame_warp: updated.vodkaFrameWarp,
          panel_scale: updated.vodkaPanelScale,
          upscaler_sharpening: updated.vodkaUpscalerSharpening
        });
        if (updated.larpAmdDir) updateLarpPictureSettings(updated.larpAmdDir, {
          resolution: updated.resolution,
          upscaler: updated.upscaler,
          upscaler_mode: updated.upscalerMode,
          frame_generation: updated.frameGeneration,
          frame_generator: updated.frameGenerator,
          reflex: updated.reflex,
          hdr: updated.hdr,
          texture_detail: updated.textureDetail,
          display_mode: updated.vodkaDisplayMode,
          ray_reconstruction: updated.vodkaRayReconstruction,
          motion_blur: updated.vodkaMotionBlur,
          depth_of_field: updated.vodkaDepthOfField,
          vignette: updated.vodkaVignette,
          aim_vignette: updated.vodkaAimVignette,
          dark_edges: updated.vodkaDarkEdges,
          heat_haze: updated.vodkaHeatHaze,
          first_person_fov: updated.vodkaFirstPersonFov,
          frame_warp: updated.vodkaFrameWarp,
          panel_scale: updated.vodkaPanelScale,
          upscaler_sharpening: updated.vodkaUpscalerSharpening
        });
      }
      if (patch.gameDir) {
        writeLarpGameDirTxt(updated.larpDir, updated.gameDir);
      }
      if (patch.larpDir && patch.larpDir !== prev.larpDir) {
        const ini = readLarpOptionsIni(updated.larpDir);
        configManager.updateSettings({ frameRate: ini.frameRate, streamBudget: ini.streamBudget });
        setupSaveWatcher(updated.larpDir, updated.customSaveDir);
      }
    }

    const pictureChanged = Boolean(
      patch.resolution || patch.vodkaResolution || patch.upscaler || patch.upscalerMode || patch.frameGeneration ||
      patch.frameGenerator || patch.reflex || patch.hdr || patch.textureDetail || patch.frameRate || patch.vodkaFrameRate ||
      patch.vodkaDisplayMode || patch.vodkaRayReconstruction || patch.vodkaMotionBlur ||
      patch.vodkaDepthOfField || patch.vodkaVignette || patch.vodkaAimVignette ||
      patch.vodkaDarkEdges || patch.vodkaHeatHaze || patch.vodkaFirstPersonFov ||
      patch.vodkaFrameWarp || patch.vodkaPanelScale || patch.vodkaUpscalerSharpening
    );
    if (pictureChanged && updated.larpAmdDir && fs.existsSync(updated.larpAmdDir) && !(updated.larpDir && fs.existsSync(updated.larpDir))) {
      updateLarpPictureSettings(updated.larpAmdDir, {
        resolution: updated.resolution,
        upscaler: updated.upscaler,
        upscaler_mode: updated.upscalerMode,
        frame_generation: updated.frameGeneration,
        frame_generator: updated.frameGenerator,
        reflex: updated.reflex,
        hdr: updated.hdr,
        texture_detail: updated.textureDetail,
        display_mode: updated.vodkaDisplayMode,
        ray_reconstruction: updated.vodkaRayReconstruction,
        motion_blur: updated.vodkaMotionBlur,
        depth_of_field: updated.vodkaDepthOfField,
        vignette: updated.vodkaVignette,
        aim_vignette: updated.vodkaAimVignette,
        dark_edges: updated.vodkaDarkEdges,
        heat_haze: updated.vodkaHeatHaze,
        first_person_fov: updated.vodkaFirstPersonFov,
        frame_warp: updated.vodkaFrameWarp,
        panel_scale: updated.vodkaPanelScale,
        upscaler_sharpening: updated.vodkaUpscalerSharpening
      });
    }
    if (pictureChanged) {
      const vodkaDir = defaultVodkaDir(updated);
      if (vodkaDir && fs.existsSync(path.join(vodkaDir, 'vodka.exe'))) {
        try {
          applyVodkaPictureSettings(updated, vodkaDir);
        } catch {
          // VODKA data folder may not exist until the runtime has been started once.
        }
      }
    }

    if (typeof patch.launchOnStartup === 'boolean' && app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: patch.launchOnStartup });
    }

    notifyStateChanged();
    return configManager.getSettings();
  });

  ipcMain.handle('settings:reset', () => {
    const reset = configManager.resetSettings();
    notifyStateChanged();
    return reset;
  });

  ipcMain.handle('dialog:pick-folder', async (_e, title?: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: title || 'Select Folder',
      properties: ['openDirectory']
    });
    return res.canceled ? null : res.filePaths[0];
  });

  ipcMain.handle('dialog:pick-files', async (_e, title?: string, extensions?: string[]) => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: title || 'Select Files',
      properties: ['openFile', 'multiSelections'],
      filters: extensions ? [{ name: 'Archives', extensions }] : undefined
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('shell:open-path', async (_e, target: string) => {
    if (!target || !fs.existsSync(target)) {
      throw new Error(`Path does not exist: ${target || '(not configured)'}`);
    }
    await shell.openPath(target);
  });

  ipcMain.handle('shell:open-external', async (_e, url: string) => {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Only HTTP/HTTPS URLs can be opened externally.');
    }
    await shell.openExternal(url);
  });

  // Public multiplayer servers (AmericasM, a separate program)
  const publicServers = new PublicServerList(app.getVersion());
  const americasMInstalled = () => isAmericasMInstalled((url) => app.getApplicationInfoForProtocol(url));

  ipcMain.handle('servers:list', async (_e, refresh?: boolean): Promise<PublicServersResult> => {
    const [list, installed] = await Promise.all([publicServers.get(refresh === true), americasMInstalled()]);
    return { ...list, installed };
  });

  ipcMain.handle('servers:join', async (_e, id: unknown) => {
    const link = buildJoinLink(id);
    if (!link) throw new Error('This server cannot be opened: its address is not valid.');
    if (
      larpManager.isGameRunning() || larpManager.isLaunching() || darnerManager.isRunning() ||
      vodkaManager.isRunning() || vodkaManager.isLaunching()
    ) {
      throw new Error('Close the running game before joining a server.');
    }
    if (!(await americasMInstalled())) throw new Error('AmericasM is not installed on this PC.');
    await shell.openExternal(link);
  });

  ipcMain.handle('fs:read-image-data-url', async (_e, filePath: string) => {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return null;
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const b64 = fs.readFileSync(filePath).toString('base64');
    return `data:${mime};base64,${b64}`;
  });

  // Game Launch & Stop
  ipcMain.handle('game:launch', async (_e, withoutMods?: boolean) => {
    if (runtimeInstallBusy > 0) throw new Error('A runtime update is still installing. The game was not started.');
    const rawSettings = configManager.getSettings();
    if (rawSettings.activeRuntime === 'vodka') {
      const hardware = await getHardware();
      const detected = defaultVodkaDir(rawSettings);
      if (detected && detected !== rawSettings.vodkaDir) configManager.updateSettings({ vodkaDir: detected });
      vodkaManager.launch({
        settings: { ...configManager.getSettings(), vodkaDir: detected },
        gpuName: hardware.primaryGpu.name,
        withoutMods: Boolean(withoutMods),
        onLog: (line, level) => diagnostics.log('game', line, level || 'info'),
        onStarted: () => {
          configManager.startPlaySession();
          if (rawSettings.minimizeOnPlay || rawSettings.vodkaConsole) {
            if (rawSettings.minimizeOnPlay) mainWindow?.minimize();
          }
          notifyStateChanged();
        },
        onExited: (code, crashReport) => {
          configManager.endPlaySession(rawSettings.vodkaConsole || 'series-s', validateVodkaInstallation(detected).version || 'vodka', code);
          if (crashReport) {
            diagnostics.recordCrash(crashReport);
            diagnostics.log('runtime', `VODKA exited with code ${code}. Crash report saved.`, 'error');
          } else {
            diagnostics.log('game', 'GTA VI exited cleanly.', 'info');
          }
          notifyStateChanged();
        }
      });
      notifyStateChanged();
      return;
    }
    const effectiveLarpDir =
      rawSettings.activeRuntime === 'larp-amd' && rawSettings.larpAmdDir
        ? rawSettings.larpAmdDir
        : rawSettings.larpDir;
    const settings = { ...rawSettings, larpDir: effectiveLarpDir };
    const hardware = await getHardware();
    larpManager.launchGame({
      settings,
      gpuName: hardware.primaryGpu.name,
      withoutMods: Boolean(withoutMods),
      onLog: (line, level) => diagnostics.log('game', line, level || 'info'),
      onStarted: () => {
        configManager.startPlaySession();
        if (settings.minimizeOnPlay) mainWindow?.minimize();
        notifyStateChanged();
      },
      onExited: async (code, crashReport) => {
        const runtimeCheck = validateLarpInstallation(settings.larpDir);
        configManager.endPlaySession(settings.consolePreset, runtimeCheck.version || 'unknown', code);
        if (crashReport) {
          diagnostics.recordCrash(crashReport);
          diagnostics.log('runtime', `Game exited with code ${code}. Crash report saved.`, 'error');
        } else {
          diagnostics.log('game', 'GTA VI exited cleanly.', 'info');
          if (settings.autoBackupAfterExit && settings.larpDir) {
            try {
              await createSaveBackup({
                larpDir: settings.larpDir,
                customSaveDir: settings.customSaveDir,
                backupDir: settings.backupDir,
                reason: 'post-exit-auto',
                runtimeVersion: runtimeCheck.version || 'unknown',
                consolePreset: settings.consolePreset,
                retentionCount: settings.backupRetentionCount
              });
              diagnostics.log('save', 'Automatic post-exit save backup completed.', 'info');
            } catch {
              // ignore if no saves exist yet
            }
          }
        }
        notifyStateChanged();
      }
    });
    notifyStateChanged();
  });

  ipcMain.handle('game:stop', () => {
    larpManager.stopGame();
    vodkaManager.stop();
    diagnostics.log('game', 'User requested game termination.', 'warn');
    notifyStateChanged();
  });

  // Runtime Verification, Updates & Version Management
  ipcMain.handle('runtime:verify', async (_e, requested?: string) => {
    const s = configManager.getSettings();
    const game = validateGameDirectory(s.gameDir);
    const target = requested || s.activeRuntime || 'larpcity';
    let runtime: {
      valid: boolean;
      version: string | null;
      missingFiles: string[];
      name: string;
      gpuVendor?: string;
      manifest?: unknown;
    };
    if (target === 'vodka') {
      const check = validateVodkaInstallation(defaultVodkaDir(s));
      runtime = { ...check, name: 'VODKA' };
    } else if (target === 'larp-amd') {
      const dir =
        s.larpAmdDir && fs.existsSync(path.join(s.larpAmdDir, 'bin', 'larp.exe'))
          ? s.larpAmdDir
          : path.join(os.homedir(), 'Downloads', 'larp-amd');
      runtime = { ...validateLarpInstallation(dir), name: 'LarpCity AMD' };
    } else if (target === 'darner') {
      const status = await inspectDarnerInstallation({
        gameDir: s.gameDir,
        configuredDarnerDir: s.darnerDir,
        larpDir: s.larpDir
      });
      runtime = {
        valid: status.valid,
        version: status.installedVersion,
        missingFiles: status.missingItems,
        name: 'Darner'
      };
    } else {
      runtime = { ...validateLarpInstallation(s.larpDir), name: 'LarpCity' };
    }
    diagnostics.log(
      'runtime',
      `Verification: Game=${game.valid ? 'OK' : 'MISSING'}, ${runtime.name}=${runtime.valid ? runtime.version || 'OK' : 'MISSING'}`,
      game.valid && runtime.valid ? 'info' : 'warn'
    );
    return { game, runtime };
  });

  ipcMain.handle('runtime:check-updates', async () => {
    const s = configManager.getSettings();
    const hw = await getHardware();
    const gpuVendor = s.preferredGpuVendor === 'auto' ? hw.recommendedGpuBuild : s.preferredGpuVendor;
    const runtimeCheck = validateLarpInstallation(s.larpDir);

    diagnostics.log('update', `Checking GitHub releases for ${s.larpRepoSlug}...`);
    const fetched = await fetchGitHubReleases(s.larpRepoSlug);
    if (fetched.error) {
      diagnostics.log('update', fetched.error, 'warn');
      return { error: fetched.error, rateLimited: fetched.rateLimited, plan: null, releases: [] };
    }

    const plan = resolveInstallPlan(fetched.releases, {
      gpuVendor,
      channel: 'stable',
      installedBaseVersion: runtimeCheck.manifest?.baseVersion || runtimeCheck.version,
      installedGpuVendor: runtimeCheck.gpuVendor === 'unknown' ? null : runtimeCheck.gpuVendor
    });

    return { error: null, rateLimited: false, plan, releases: fetched.releases };
  });

  ipcMain.handle('runtime:install-plan', async (_e, targetVersion?: string) => {
    runtimeInstallBusy += 1;
    try {
    const s = configManager.getSettings();
    const hw = await getHardware();
    const gpuVendor = s.preferredGpuVendor === 'auto' ? hw.recommendedGpuBuild : s.preferredGpuVendor;
    const fetched = await fetchGitHubReleases(s.larpRepoSlug, 5, true);
    if (fetched.error) throw new Error(fetched.error);

    const runtimeCheck = validateLarpInstallation(s.larpDir);
    const plan = resolveInstallPlan(fetched.releases, {
      gpuVendor,
      channel: targetVersion ? 'experimental' : 'stable',
      targetVersion,
      installedBaseVersion: targetVersion ? null : runtimeCheck.manifest?.baseVersion || runtimeCheck.version,
      installedGpuVendor: runtimeCheck.gpuVendor === 'unknown' ? null : runtimeCheck.gpuVendor
    });

    if (!plan.resolvable) {
      throw new Error(plan.errorReason || 'Could not resolve compatible LarpCity installation chain.');
    }

    if (s.autoBackupBeforeUpdate && s.larpDir) {
      try {
        await createSaveBackup({
          larpDir: s.larpDir,
          customSaveDir: s.customSaveDir,
          backupDir: s.backupDir,
          reason: 'pre-update',
          runtimeVersion: runtimeCheck.version || 'unknown',
          consolePreset: s.consolePreset,
          retentionCount: s.backupRetentionCount
        });
      } catch {
        // ignore if no saves yet
      }
    }

    const targetDir = s.larpDir || path.join(s.versionsRootDir, plan.targetVersion);
    const manifest = await larpManager.executeInstallPlan({
      plan,
      targetDir,
      downloadCacheDir: s.downloadCacheDir,
      downloadManager,
      onLog: (msg, level) => diagnostics.log('install', msg, level || 'info')
    });

    if (!s.larpDir) {
      configManager.updateSettings({ larpDir: targetDir });
    }
    notifyStateChanged();
    return manifest;
    } finally {
      runtimeInstallBusy = Math.max(0, runtimeInstallBusy - 1);
    }
  });

  ipcMain.handle('runtime:install-local-zips', async (_e, zipPaths: string[]) => {
    const s = configManager.getSettings();
    const targetDir = s.larpDir || path.join(s.versionsRootDir, 'local-larp');
    const manifest = await larpManager.installFromLocalZips({
      zipPaths,
      targetDir,
      onLog: (msg, level) => diagnostics.log('install', msg, level || 'info')
    });
    if (!s.larpDir) {
      configManager.updateSettings({ larpDir: targetDir });
    }
    notifyStateChanged();
    return manifest;
  });

  ipcMain.handle('runtime:list-versions', () => {
    const s = configManager.getSettings();
    return larpManager.listInstalledVersions(s.versionsRootDir, s.larpDir);
  });

  ipcMain.handle('runtime:switch-version', (_e, dir: string) => {
    configManager.updateSettings({ larpDir: dir });
    setupSaveWatcher(dir, configManager.getSettings().customSaveDir);
    diagnostics.log('runtime', `Switched active LarpCity runtime to ${dir}`);
    notifyStateChanged();
  });

  ipcMain.handle('runtime:remove-version', (_e, dir: string) => {
    const s = configManager.getSettings();
    if (path.resolve(dir).toLowerCase() === path.resolve(s.larpDir || '').toLowerCase()) {
      throw new Error('Cannot remove the currently active LarpCity version. Switch to another version first.');
    }
    // Preserve saves: refuse if directory has saves unless user moves them
    const savesPath = path.join(dir, 'data');
    if (fs.existsSync(savesPath) && fs.readdirSync(savesPath).length > 0) {
      throw new Error('This runtime folder contains save data in data\\. Back up or move saves before removing.');
    }
    fs.rmSync(dir, { recursive: true, force: true });
    diagnostics.log('runtime', `Removed unused runtime directory: ${dir}`);
    notifyStateChanged();
  });

  ipcMain.handle('runtime:clear-shader-cache', () => {
    const s = configManager.getSettings();
    if (!s.larpDir) return;
    const cacheDir = path.join(s.larpDir, 'cache');
    if (fs.existsSync(cacheDir)) {
      fs.rmSync(cacheDir, { recursive: true, force: true });
      fs.mkdirSync(cacheDir, { recursive: true });
      diagnostics.log('runtime', 'Cleared LarpCity shader cache.');
    }
  });

  ipcMain.handle('runtime:clear-download-cache', () => {
    const s = configManager.getSettings();
    if (fs.existsSync(s.downloadCacheDir)) {
      fs.rmSync(s.downloadCacheDir, { recursive: true, force: true });
      fs.mkdirSync(s.downloadCacheDir, { recursive: true });
      diagnostics.log('download', 'Cleared download cache.');
    }
  });

  ipcMain.handle('runtime:nv-heap-fix', () => {
    const s = configManager.getSettings();
    const exe = path.join(s.larpDir, 'bin', 'larp.exe');
    if (!fs.existsSync(exe)) throw new Error('larp.exe not found.');
    return new Promise((resolve, reject) => {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `Start-Process -FilePath '${exe.replace(/'/g, "''")}' -ArgumentList 'nv-profile','--mb','2048' -Verb RunAs -Wait`
        ],
        (err) => {
          if (err) reject(err);
          else {
            diagnostics.log('runtime', 'Applied NVIDIA shader heap profile (2048 MB).');
            resolve(true);
          }
        }
      );
    });
  });

  // Downloads
  ipcMain.handle('downloads:pause', (_e, id: string) => downloadManager.pauseTask(id));
  ipcMain.handle('downloads:resume', (_e, id: string) => downloadManager.resumeTask(id));
  ipcMain.handle('downloads:cancel', (_e, id: string) => downloadManager.cancelTask(id));
  ipcMain.handle('downloads:clear-completed', () => downloadManager.clearCompleted());

  // Saves
  ipcMain.handle('saves:list', () => {
    const s = configManager.getSettings();
    const { saveRoot, saves } = scanRealSaves(s.larpDir, s.customSaveDir);
    const backups = listSaveBackups(s.backupDir);
    return { saveRoot, saves, backups };
  });

  ipcMain.handle('saves:backup', async (_e, reason?: string, singleContainerPath?: string) => {
    const s = configManager.getSettings();
    const rt = validateLarpInstallation(s.larpDir);
    const backup = await createSaveBackup({
      larpDir: s.larpDir,
      customSaveDir: s.customSaveDir,
      backupDir: s.backupDir,
      reason: reason || 'manual',
      runtimeVersion: rt.version || 'unknown',
      consolePreset: s.consolePreset,
      retentionCount: s.backupRetentionCount,
      singleContainerPath
    });
    diagnostics.log('save', `Created save backup: ${backup.name} (${backup.fileCount} files).`);
    notifyStateChanged();
    return backup;
  });

  ipcMain.handle('saves:restore', async (_e, zipPath: string) => {
    const s = configManager.getSettings();
    const rt = validateLarpInstallation(s.larpDir);
    await restoreSaveBackup({
      zipPath,
      larpDir: s.larpDir,
      customSaveDir: s.customSaveDir,
      backupDir: s.backupDir,
      runtimeVersion: rt.version || 'unknown',
      consolePreset: s.consolePreset,
      gameRunning: larpManager.isGameRunning()
    });
    diagnostics.log('save', `Restored save backup from ${path.basename(zipPath)}.`);
    notifyStateChanged();
  });

  ipcMain.handle('saves:import', async (_e, sourcePath: string) => {
    const s = configManager.getSettings();
    const rt = validateLarpInstallation(s.larpDir);
    const res = await importExternalSaves({
      sourcePath,
      larpDir: s.larpDir,
      customSaveDir: s.customSaveDir,
      backupDir: s.backupDir,
      runtimeVersion: rt.version || 'unknown',
      consolePreset: s.consolePreset,
      gameRunning: larpManager.isGameRunning()
    });
    diagnostics.log('save', `Imported ${res.importedFiles} save file(s).`);
    notifyStateChanged();
    return res;
  });

  ipcMain.handle('saves:rename-backup', (_e, zipPath: string, newName: string) => {
    const renamed = renameSaveBackup(zipPath, newName);
    notifyStateChanged();
    return renamed;
  });

  ipcMain.handle('saves:delete', (_e, containerPath: string) => {
    deleteSaveContainer(containerPath, larpManager.isGameRunning());
    diagnostics.log('save', `Deleted save container: ${path.basename(containerPath)}`, 'warn');
    notifyStateChanged();
  });

  // Save Editor (Headless Save Engine + Multi-Runtime / Multi-Platform Save Discovery)
  ipcMain.handle('save-editor:discover-sources', () => {
    const s = configManager.getSettings();
    const sources = discoverAllSaveSources({
      larpDir: s.larpDir,
      larpAmdDir: s.larpAmdDir,
      darnerDir: s.darnerDir,
      gameDir: s.gameDir,
      versionsRootDir: s.versionsRootDir,
      customSaveDir: s.customSaveDir,
      saveEditorCustomDir: s.saveEditorCustomDir,
      vodkaDir: s.vodkaDir
    });
    return {
      sources,
      selectedSourceId: s.saveEditorSourceId || sources[0]?.id || '',
      platformFilter: s.saveEditorPlatformFilter || 'all',
      customSaveDir: s.saveEditorCustomDir || ''
    };
  });

  ipcMain.handle('save-editor:pick-save-dir', async () => {
    if (!mainWindow) return { canceled: true, dir: null };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Save Directory',
      properties: ['openDirectory']
    });
    if (res.canceled || res.filePaths.length === 0) return { canceled: true, dir: null };
    const dir = res.filePaths[0];
    const sourceId = `custom:${path.resolve(dir).toLowerCase()}`;
    configManager.updateSettings({ saveEditorCustomDir: dir, saveEditorSourceId: sourceId });
    notifyStateChanged();
    return { canceled: false, dir, sourceId };
  });

  ipcMain.handle(
    'save-editor:duplicate-slot',
    (_e, opts: { slotPath: string; containerDir?: string }) => {
      const gameRunning = larpManager.isGameRunning() || darnerManager.isRunning();
      const res = duplicateDiscoveredSave({
        slotPath: opts.slotPath,
        containerDir: opts.containerDir,
        gameRunning
      });
      diagnostics.log('save', `Duplicated save slot to ${res.newSlot}`);
      notifyStateChanged();
      return res;
    }
  );

  ipcMain.handle(
    'save-editor:delete-slot',
    (_e, opts: { slotPath: string; containerDir?: string; slotLabel: string }) => {
      const s = configManager.getSettings();
      const gameRunning = larpManager.isGameRunning() || darnerManager.isRunning();
      const res = deleteDiscoveredSaveWithBackup({
        slotPath: opts.slotPath,
        containerDir: opts.containerDir,
        slotLabel: opts.slotLabel,
        backupDir: s.backupDir,
        gameRunning
      });
      diagnostics.log('save', `Backed up and deleted save (${opts.slotLabel}) -> ${path.basename(res.backupZipPath)}`, 'warn');
      notifyStateChanged();
      return res;
    }
  );

  ipcMain.handle('save-editor:delete-backup', (_e, zipPath: string) => {
    const s = configManager.getSettings();
    const resolved = path.resolve(zipPath);
    const backupRoot = path.resolve(s.backupDir);
    if (!resolved.toLowerCase().startsWith(backupRoot.toLowerCase())) {
      throw new Error('Can only delete backup archives inside the configured backup folder.');
    }
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    notifyStateChanged();
    return { ok: true };
  });

  ipcMain.handle('save-garage:status', async () => {
    const s = configManager.getSettings();
    return saveGarageManager.getStatus(s.saveGarageDir, s.larpDir);
  });

  ipcMain.handle('save-garage:start', async () => {
    const s = configManager.getSettings();
    return saveGarageManager.start(s.saveGarageDir, s.larpDir);
  });

  ipcMain.handle('save-garage:stop', () => {
    saveGarageManager.stop();
    const s = configManager.getSettings();
    return saveGarageManager.getStatus(s.saveGarageDir, s.larpDir);
  });

  ipcMain.handle('save-garage:restart', async () => {
    const s = configManager.getSettings();
    return saveGarageManager.restart(s.saveGarageDir, s.larpDir);
  });

  ipcMain.handle('save-garage:inspect-pc', async (_e, overrideSaveRoot?: string) => {
    const s = configManager.getSettings();
    return saveGarageManager.inspectPcSaves(s.larpDir, s.customSaveDir, s.saveGarageDir, overrideSaveRoot);
  });

  ipcMain.handle(
    'save-garage:load-pc',
    async (_e, arg?: string | { slot?: string; saveRoot?: string; runtimeLabel?: string }) => {
      const s = configManager.getSettings();
      const opts = typeof arg === 'string' ? { slot: arg } : arg || {};
      return saveGarageManager.loadPcSaveIntoEditor({
        larpDir: s.larpDir,
        customSaveDir: s.customSaveDir,
        configuredDir: s.saveGarageDir,
        overrideSaveRoot: opts.saveRoot,
        runtimeLabel: opts.runtimeLabel,
        slot: opts.slot
      });
    }
  );

  ipcMain.handle(
    'save-garage:apply-pc',
    async (_e, arg?: string | { targetSlot?: string; saveRoot?: string; runtimeLabel?: string }) => {
      const s = configManager.getSettings();
      const rt = validateLarpInstallation(s.larpDir);
      const opts = typeof arg === 'string' ? { targetSlot: arg } : arg || {};
      const res = await saveGarageManager.applyEditedSaveToPc({
        larpDir: s.larpDir,
        customSaveDir: s.customSaveDir,
        overrideSaveRoot: opts.saveRoot,
        runtimeLabel: opts.runtimeLabel,
        backupDir: s.backupDir,
        runtimeVersion: rt.version || 'unknown',
        consolePreset: s.consolePreset,
        retentionCount: s.backupRetentionCount,
        gameRunning: larpManager.isGameRunning() || darnerManager.isRunning(),
        targetSlot: opts.targetSlot
      });
      notifyStateChanged();
      return res;
    }
  );

  ipcMain.handle(
    'save-editor:api',
    async (_e, method: 'GET' | 'POST', endpoint: string, body?: unknown) => {
      const s = configManager.getSettings();
      return saveGarageManager.apiRequest(method, endpoint, body, s.saveGarageDir, s.larpDir);
    }
  );

  ipcMain.handle(
    'save-editor:import-file',
    async (_e, filePath?: string, preferredPlatform?: 'pcport' | 'xbox' | 'ps5') => {
      const s = configManager.getSettings();
      let chosen = filePath;
      if (!chosen) {
        const pick = await dialog.showOpenDialog(mainWindow!, {
          title: 'Import Save File or Backup Archive',
          properties: ['openFile'],
          filters: [
            { name: 'Save Files & Archives', extensions: ['zip', 'dat', 'sav', 'bin', 'json'] },
            { name: 'All Files', extensions: ['*'] }
          ]
        });
        if (pick.canceled || pick.filePaths.length === 0) return { ok: false, canceled: true };
        chosen = pick.filePaths[0];
      }
      const res = await saveGarageManager.importSaveFile(chosen, s.saveGarageDir, s.larpDir, preferredPlatform);
      return {
        ok: true,
        canceled: false,
        name: res.openedName,
        slot: res.slot,
        platform: res.platform,
        platformLabel: res.platformLabel,
        compatibilityNote: res.compatibilityNote,
        filePath: chosen
      };
    }
  );

  ipcMain.handle(
    'save-editor:export-file',
    async (_e, target: 'pcport' | 'xbox' | 'ps5-file' | 'ps5-container', targetSlot?: string) => {
      const defaultName =
        target === 'pcport'
          ? 'GTA6-SaveEditor-PC-Port.zip'
          : target === 'xbox'
            ? 'GTA6-SaveEditor-Xbox.zip'
            : 'GTA6-SaveEditor-PS5.zip';
      const saveDlg = await dialog.showSaveDialog(mainWindow!, {
        title: 'Export Edited Save',
        defaultPath: defaultName,
        filters: [
          { name: 'ZIP Archive', extensions: ['zip'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      });
      if (saveDlg.canceled || !saveDlg.filePath) return { ok: false, canceled: true };
      const res = await saveGarageManager.exportEditedSaveToFile(target, saveDlg.filePath, targetSlot);
      return { ok: true, canceled: false, savedPath: res.destPath, bytes: res.bytes };
    }
  );

  // Unified Runtime Management (Darner + LarpCity Auto-Detection, Install, Update, Repair, Safe Uninstall)
  ipcMain.handle('runtime:inspect-all', async () => {
    const s = configManager.getSettings();
    const hw = await getHardware();
    const gpuVendor = s.preferredGpuVendor === 'auto' ? hw.recommendedGpuBuild : s.preferredGpuVendor;

    // Auto-detect LarpCity even if installed outside Save Editor
    const detectedLarpPaths = detectLarpInstallations(s.larpDir);
    const activeLarpDir =
      (s.larpDir && fs.existsSync(path.join(s.larpDir, 'bin', 'larp.exe')) ? s.larpDir : null) ||
      detectedLarpPaths[0] ||
      s.larpDir ||
      '';
    if (activeLarpDir && activeLarpDir !== s.larpDir && fs.existsSync(path.join(activeLarpDir, 'bin', 'larp.exe'))) {
      configManager.updateSettings({ larpDir: activeLarpDir });
    }

    const larpCheck = validateLarpInstallation(activeLarpDir);
    const darnerStatus = await inspectDarnerInstallation({
      gameDir: s.gameDir,
      configuredDarnerDir: s.darnerDir,
      larpDir: activeLarpDir
    });
    if (darnerStatus.installed && darnerStatus.installDir && darnerStatus.installDir !== s.darnerDir) {
      configManager.updateSettings({ darnerDir: darnerStatus.installDir });
    }

    const larpAmdRepo = s.larpAmdRepoSlug || 'iceboerg00/larp-amd';
    const defaultLarpAmdDir = path.join(os.homedir(), 'Downloads', 'larp-amd');
    const activeLarpAmdDir =
      (s.larpAmdDir && fs.existsSync(path.join(s.larpAmdDir, 'bin', 'larp.exe')) ? s.larpAmdDir : null) ||
      (fs.existsSync(path.join(defaultLarpAmdDir, 'bin', 'larp.exe')) ? defaultLarpAmdDir : null) ||
      s.larpAmdDir ||
      defaultLarpAmdDir;
    if (
      activeLarpAmdDir &&
      activeLarpAmdDir !== s.larpAmdDir &&
      fs.existsSync(path.join(activeLarpAmdDir, 'bin', 'larp.exe'))
    ) {
      configManager.updateSettings({ larpAmdDir: activeLarpAmdDir });
    }
    const larpAmdCheck = validateLarpInstallation(activeLarpAmdDir);

    const [darnerFeed, larpFeed, larpTags, larpAmdFeed] = await Promise.all([
      fetchDarnerReleases(20),
      fetchGitHubReleases(s.larpRepoSlug),
      fetchGitHubTags(s.larpRepoSlug, 10),
      fetchGitHubReleases(larpAmdRepo)
    ]);

    // Always default to LATEST STABLE (never auto-update to pre-release/experimental)
    const larpPlan = resolveInstallPlan(larpFeed.releases, {
      gpuVendor,
      channel: 'stable',
      installedBaseVersion: larpCheck.manifest?.baseVersion || larpCheck.version,
      installedGpuVendor: larpCheck.gpuVendor === 'unknown' ? null : larpCheck.gpuVendor
    });
    const larpAvailableReleases = buildReleaseCatalog(larpFeed.releases, gpuVendor);

    const larpAmdPlan = resolveInstallPlan(larpAmdFeed.releases, {
      gpuVendor: 'amd',
      channel: 'stable',
      installedBaseVersion: larpAmdCheck.manifest?.baseVersion || larpAmdCheck.version,
      installedGpuVendor: 'amd'
    });
    const larpAmdAvailableReleases = buildReleaseCatalog(larpAmdFeed.releases, 'any');

    // Determine Darner latest STABLE version & build version catalog
    const darnerLatestTag = darnerFeed.latest?.tagName || null;
    const darnerLatestPre = darnerFeed.releases.find((r) => r.prerelease && r.exeAsset)?.tagName || null;
    const darnerAvailableReleases = darnerFeed.releases
      .filter((r) => Boolean(r.exeAsset))
      .map((r) => ({
        tagName: r.tagName,
        name: r.name,
        prerelease: r.prerelease,
        isLatestStable: r.tagName === darnerLatestTag && !r.prerelease,
        isLatestPrerelease: r.tagName === darnerLatestPre && r.prerelease,
        publishedAt: r.publishedAt,
        htmlUrl: r.htmlUrl,
        assetName: r.exeAsset?.name || 'darner.exe',
        sizeBytes: r.exeAsset?.size || 0,
        body: r.body
      }))
      .sort((a, b) => {
        if (a.isLatestStable !== b.isLatestStable) return a.isLatestStable ? -1 : 1;
        if (a.isLatestPrerelease !== b.isLatestPrerelease) return a.isLatestPrerelease ? -1 : 1;
        return compareDarnerVersions(b.tagName, a.tagName);
      });

    const darnerUpdateAvailable = Boolean(
      darnerStatus.installed &&
        darnerLatestTag &&
        (!darnerStatus.manifest?.version ||
          compareDarnerVersions(darnerLatestTag, darnerStatus.manifest.version) > 0)
    );

    const larpLatestTag = larpPlan.resolvable
      ? larpPlan.targetVersion
      : larpTags.tags[0]?.name || null;
    const larpUpdateAvailable = Boolean(
      larpCheck.valid &&
        larpPlan.resolvable &&
        larpPlan.targetVersion &&
        larpPlan.targetVersion !== larpCheck.version
    );

    const larpAmdLatestTag = larpAmdPlan.resolvable
      ? larpAmdPlan.targetVersion
      : larpAmdAvailableReleases[0]?.tagName || null;
    const larpAmdUpdateAvailable = Boolean(
      larpAmdCheck.valid &&
        larpAmdPlan.resolvable &&
        larpAmdPlan.targetVersion &&
        larpAmdPlan.targetVersion !== larpAmdCheck.version
    );

    const larpConflicts: string[] = [];
    if (
      activeLarpDir &&
      darnerStatus.installed &&
      path.resolve(activeLarpDir).toLowerCase() === path.resolve(darnerStatus.installDir).toLowerCase()
    ) {
      larpConflicts.push('LarpCity and Darner share the same folder. Separate directories are recommended.');
    }

    return {
      darner: {
        status: darnerStatus,
        latestRelease: darnerFeed.latest,
        releases: darnerFeed.releases,
        availableReleases: darnerAvailableReleases,
        updateAvailable: darnerUpdateAvailable,
        fetchError: darnerFeed.error,
        running: darnerManager.isRunning()
      },
      larp: {
        installed: larpCheck.valid || Boolean(activeLarpDir && fs.existsSync(path.join(activeLarpDir, 'bin', 'larp.exe'))),
        valid: larpCheck.valid,
        installDir: activeLarpDir,
        installedVersion: larpCheck.version,
        gpuVendor: larpCheck.gpuVendor,
        missingFiles: larpCheck.missingFiles,
        manifest: larpCheck.manifest,
        detectedExternally: Boolean(larpCheck.valid && !larpCheck.manifest),
        detectedPaths: detectedLarpPaths,
        conflicts: larpConflicts,
        latestVersion: larpLatestTag,
        updateAvailable: larpUpdateAvailable,
        plan: larpPlan,
        availableReleases: larpAvailableReleases,
        releases: larpFeed.releases,
        tags: larpTags.tags,
        fetchError: larpFeed.error,
        running: larpManager.isGameRunning()
      },
      larpAmd: {
        installed:
          larpAmdCheck.valid || Boolean(activeLarpAmdDir && fs.existsSync(path.join(activeLarpAmdDir, 'bin', 'larp.exe'))),
        valid: larpAmdCheck.valid,
        installDir: activeLarpAmdDir,
        installedVersion: larpAmdCheck.version,
        gpuVendor: 'amd',
        missingFiles: larpAmdCheck.missingFiles,
        manifest: larpAmdCheck.manifest,
        detectedExternally: Boolean(larpAmdCheck.valid && !larpAmdCheck.manifest),
        latestVersion: larpAmdLatestTag,
        updateAvailable: larpAmdUpdateAvailable,
        plan: larpAmdPlan,
        availableReleases: larpAmdAvailableReleases,
        fetchError: larpAmdFeed.error,
        running: larpManager.isGameRunning() && s.activeRuntime === 'larp-amd'
      },
      hardware: {
        gpuName: hw.primaryGpu.name,
        gpuVendor: hw.primaryGpu.vendor,
        osVersion: hw.osVersion
      },
      vodka: await inspectVodka(configManager.getSettings(), vodkaManager.isRunning())
    };
  });

  ipcMain.handle('vodka:install', async (_e, tag?: string) => {
    return duringRuntimeInstall(async () => {
      const s = configManager.getSettings();
      const res = await installVodkaRelease({ settings: s, downloads: downloadManager, tag });
      configManager.updateSettings({ vodkaDir: res.installDir });
      diagnostics.log('install', `Installed VODKA ${res.version} into ${res.installDir}.`);
      notifyStateChanged();
      return res;
    });
  });
  ipcMain.handle('vodka:prepare-shaders', async () => {
    const s = configManager.getSettings();
    return vodkaManager.prepareShaders(s, (line) => diagnostics.log('runtime', line));
  });
  ipcMain.handle('vodka:pc-setup', () => checkVodkaPcSetup(configManager.getSettings()));
  ipcMain.handle('vodka:import-saves', () => {
    const s = configManager.getSettings();
    return importLarpCitySavesIntoVodka(s.larpDir, s);
  });
  ipcMain.handle('vodka:toggle-mod', (_e, modPath: string, enabled: boolean) => {
    const s = configManager.getSettings();
    toggleVodkaMod(defaultVodkaDir(s), modPath, enabled);
    return inspectVodka(configManager.getSettings(), vodkaManager.isRunning());
  });
  ipcMain.handle('vodka:open-mods', async () => {
    const dir = path.join(defaultVodkaDir(configManager.getSettings()), 'mods');
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
  });

  ipcMain.handle('runtime:install-larp-amd', async (_e, targetVersion?: string) => {
    return duringRuntimeInstall(async () => {
    const s = configManager.getSettings();
    const repo = s.larpAmdRepoSlug || 'iceboerg00/larp-amd';
    const fetched = await fetchGitHubReleases(repo, 5, true);
    if (fetched.error) throw new Error(fetched.error);

    const targetDir = s.larpAmdDir || path.join(os.homedir(), 'Downloads', 'larp-amd');
    const plan = resolveInstallPlan(fetched.releases, {
      gpuVendor: 'amd',
      channel: targetVersion ? 'experimental' : 'stable',
      targetVersion,
      installedBaseVersion: null,
      installedGpuVendor: 'amd'
    });
    if (!plan.resolvable) {
      throw new Error(plan.errorReason || `Could not resolve ${targetVersion || 'latest stable'} release from ${repo}.`);
    }

    const manifest = await larpManager.executeInstallPlan({
      plan,
      targetDir,
      downloadCacheDir: s.downloadCacheDir,
      downloadManager,
      onLog: (m, l) => diagnostics.log('runtime', m, l || 'info')
    });
    if (s.gameDir) writeLarpGameDirTxt(targetDir, s.gameDir);
    configManager.updateSettings({ larpAmdDir: targetDir });
    notifyStateChanged();
    return manifest;
    });
  });

  ipcMain.handle('larp-amd:uninstall-preview', () => {
    const s = configManager.getSettings();
    const dir = s.larpAmdDir || path.join(os.homedir(), 'Downloads', 'larp-amd');
    return buildLarpUninstallPreview(dir);
  });

  ipcMain.handle('larp-amd:uninstall', () => {
    const s = configManager.getSettings();
    const dir = s.larpAmdDir || path.join(os.homedir(), 'Downloads', 'larp-amd');
    if (larpManager.isGameRunning() && s.activeRuntime === 'larp-amd') {
      throw new Error('Close GTA VI before uninstalling LarpCity AMD.');
    }
    const res = safeUninstallLarp(dir, (m, l) => diagnostics.log('runtime', m, l));
    diagnostics.log('runtime', `Safely uninstalled LarpCity AMD (${res.removedItems.length} items removed).`);
    notifyStateChanged();
    return { removed: res.removedItems, ...res };
  });

  ipcMain.handle('darner:install', async (_e, opts?: { targetDir?: string; targetVersion?: string }) => {
    return duringRuntimeInstall(async () => {
    const s = configManager.getSettings();
    const targetDir = opts?.targetDir || resolveDarnerInstallDir({ gameDir: s.gameDir, configuredDarnerDir: s.darnerDir });
    const manifest = await darnerManager.installOrUpdate({
      targetDir,
      downloadCacheDir: s.downloadCacheDir,
      downloadManager,
      targetVersion: opts?.targetVersion,
      larpDir: s.larpDir,
      onLog: (m, l) => diagnostics.log('runtime', m, l)
    });
    configManager.updateSettings({ darnerDir: targetDir });
    notifyStateChanged();
    return manifest;
    });
  });

  ipcMain.handle('darner:install-deps', async (_e, kind: 'fsr' | 'd3d12') => {
    const s = configManager.getSettings();
    const status = await inspectDarnerInstallation({ gameDir: s.gameDir, configuredDarnerDir: s.darnerDir, larpDir: s.larpDir });
    if (!status.installed) throw new Error('Install Darner first before installing optional dependencies.');
    const res = await darnerManager.installDependency({
      installDir: status.installDir,
      kind,
      onLog: (m, l) => diagnostics.log('runtime', m, l)
    });
    notifyStateChanged();
    return res;
  });

  ipcMain.handle('darner:uninstall-preview', async () => {
    const s = configManager.getSettings();
    const status = await inspectDarnerInstallation({ gameDir: s.gameDir, configuredDarnerDir: s.darnerDir, larpDir: s.larpDir });
    return buildDarnerUninstallPreview(status.installDir);
  });

  ipcMain.handle('darner:uninstall', async () => {
    const s = configManager.getSettings();
    const status = await inspectDarnerInstallation({ gameDir: s.gameDir, configuredDarnerDir: s.darnerDir, larpDir: s.larpDir });
    if (!status.installed) throw new Error('No Darner installation was found to uninstall.');
    const res = darnerManager.uninstall({
      installDir: status.installDir,
      onLog: (m, l) => diagnostics.log('runtime', m, l)
    });
    notifyStateChanged();
    return res;
  });

  ipcMain.handle('darner:launch', async () => {
    if (runtimeInstallBusy > 0) throw new Error('A runtime update is still installing. The game was not started.');
    const s = configManager.getSettings();
    const status = await inspectDarnerInstallation({ gameDir: s.gameDir, configuredDarnerDir: s.darnerDir, larpDir: s.larpDir });
    if (!status.installed) throw new Error('Install Darner first before launching.');
    darnerManager.launchDarner({
      installDir: status.installDir,
      onLog: (m, l) => diagnostics.log('game', m, l),
      onExited: () => notifyStateChanged()
    });
    notifyStateChanged();
    return { ok: true };
  });

  ipcMain.handle('larp:uninstall-preview', () => {
    const s = configManager.getSettings();
    const dir = s.larpDir || detectLarpInstallations()[0] || '';
    if (!dir) return { installDir: '', itemsToRemove: [], preservedItems: [] };
    return buildLarpUninstallPreview(dir);
  });

  ipcMain.handle('larp:uninstall', () => {
    if (larpManager.isGameRunning()) {
      throw new Error('Close GTA VI before uninstalling LarpCity.');
    }
    const s = configManager.getSettings();
    const dir = s.larpDir || detectLarpInstallations()[0] || '';
    if (!dir || !fs.existsSync(dir)) {
      throw new Error('No LarpCity installation directory was found.');
    }
    const res = safeUninstallLarp(dir, (m, l) => diagnostics.log('runtime', m, l));
    notifyStateChanged();
    return res;
  });

  ipcMain.handle('larp:auto-detect', () => {
    const s = configManager.getSettings();
    const larpPaths = detectLarpInstallations(s.larpDir);
    if (larpPaths[0] && larpPaths[0] !== s.larpDir) {
      configManager.updateSettings({ larpDir: larpPaths[0] });
      notifyStateChanged();
    }
    return { larpPaths };
  });

  // Menyoo & Mods
  ipcMain.handle('mods:menyoo-check', async () => {
    const s = configManager.getSettings();
    const res = await menyooManager.checkLatestRelease(s.menyooRepoSlug);
    notifyStateChanged();
    return { status: menyooStatusFor(s), error: res.error };
  });

  ipcMain.handle('mods:menyoo-install', async () => {
    const s = configManager.getSettings();
    const dirs = requireMenyooTargets(s);
    let status = menyooStatusFor(s);
    for (const dir of dirs) {
      status = await menyooManager.installFromGitHub({
        larpDir: `direct:${dir}`,
        downloadCacheDir: s.downloadCacheDir,
        downloadManager,
        repoSlug: s.menyooRepoSlug,
        onLog: (msg) => diagnostics.log('mod', msg)
      });
    }
    notifyStateChanged();
    return menyooStatusFor(s) || status;
  });

  ipcMain.handle('mods:menyoo-install-local', (_e, zipPath: string) => {
    const s = configManager.getSettings();
    const dirs = requireMenyooTargets(s);
    for (const dir of dirs) {
      menyooManager.installFromLocalZip({
        zipPath,
        version: path.basename(zipPath, '.zip'),
        larpDir: `direct:${dir}`,
        onLog: (msg) => diagnostics.log('mod', msg)
      });
    }
    notifyStateChanged();
    return menyooStatusFor(s);
  });

  ipcMain.handle('mods:menyoo-toggle', (_e, enabled: boolean) => {
    const s = configManager.getSettings();
    for (const dir of menyooTargetDirs(s)) menyooManager.setEnabled(`direct:${dir}`, enabled);
    const status = menyooStatusFor(s);
    diagnostics.log('mod', `Menyoo DX12 ${enabled ? 'enabled' : 'disabled'}.`);
    notifyStateChanged();
    return status;
  });

  ipcMain.handle('mods:menyoo-open-key', (_e, key: string) => {
    const s = configManager.getSettings();
    for (const dir of menyooTargetDirs(s)) menyooManager.setOpenKey(`direct:${dir}`, key);
    diagnostics.log('mod', `Updated Menyoo open hotkey to ${key}.`);
    notifyStateChanged();
  });

  ipcMain.handle('mods:menyoo-uninstall', () => {
    const s = configManager.getSettings();
    for (const dir of menyooTargetDirs(s)) menyooManager.uninstall(`direct:${dir}`);
    const status = menyooStatusFor(s);
    diagnostics.log('mod', 'Uninstalled Menyoo DX12 cleanly.');
    notifyStateChanged();
    return status;
  });

  ipcMain.handle('mods:relay-start', (_e, bindAddr?: string) => {
    const s = configManager.getSettings();
    const dir = activeMenyooDir(s);
    const ok = menyooManager.startRelay(`direct:${dir}`, bindAddr, (line) => diagnostics.log('mod', line));
    diagnostics.log('mod', `Started Menyoo Co-Op relay on ${bindAddr || '0.0.0.0:27019'}.`);
    notifyStateChanged();
    return ok;
  });

  ipcMain.handle('mods:relay-stop', () => {
    menyooManager.stopRelay();
    diagnostics.log('mod', 'Stopped Menyoo Co-Op relay.');
    notifyStateChanged();
  });

  ipcMain.handle('mods:list-managed', () => menyooManager.listManagedMods(configManager.getAppDir()));
  ipcMain.handle('mods:import-local', (_e, zipPath: string) => {
    const s = configManager.getSettings();
    const targets = requireMenyooTargets(s);
    const importDir = s.activeRuntime === 'vodka' ? path.join(defaultVodkaDir(s), 'mods') : activeMenyooDir(s);
    if (s.activeRuntime === 'vodka') fs.mkdirSync(importDir, { recursive: true });
    const mod = menyooManager.importLocalModZip({
      zipPath,
      larpDir: `direct:${importDir || targets[0]}`,
      appDataDir: configManager.getAppDir()
    });
    diagnostics.log('mod', `Imported local mod: ${mod.name} (${mod.files.length} files).`);
    notifyStateChanged();
    return mod;
  });
  ipcMain.handle('mods:remove-managed', (_e, modId: string) => {
    const s = configManager.getSettings();
    const removeDir = s.activeRuntime === 'vodka' ? path.join(defaultVodkaDir(s), 'mods') : activeMenyooDir(s);
    const list = menyooManager.removeManagedMod(modId, `direct:${removeDir}`, configManager.getAppDir());
    diagnostics.log('mod', `Removed managed mod ${modId}.`);
    notifyStateChanged();
    return list;
  });

  // Logs & Crashes
  ipcMain.handle('launcher-updater:state', () => launcherUpdater.getState());
  ipcMain.handle('launcher-updater:check', async () => {
    const s = configManager.getSettings();
    return launcherUpdater.checkForUpdates({
      serverUrl: s.launcherUpdateServerUrl,
      channel: s.launcherUpdateChannel,
      skippedVersions: s.skippedLauncherVersions
    });
  });
  ipcMain.handle('launcher-updater:download', async () => {
    const s = configManager.getSettings();
    return launcherUpdater.downloadUpdate(s.downloadCacheDir);
  });
  ipcMain.handle('launcher-updater:cancel', () => {
    launcherUpdater.cancelDownload();
    return launcherUpdater.getState();
  });
  ipcMain.handle('launcher-updater:install', async (_e, force?: boolean) => {
    const s = configManager.getSettings();
    const sg = await saveGarageManager.getStatus(s.saveGarageDir, s.larpDir);
    return launcherUpdater.installDownloadedUpdate({
      gameRunning: larpManager.isGameRunning(),
      saveEditorModified: Boolean(sg.activeSaveOpen && sg.activeSaveModified),
      force: Boolean(force),
      onBeforeQuit: () => {
        saveGarageManager?.stop();
        menyooManager?.stopRelay();
        app.quit();
      }
    });
  });
  ipcMain.handle('launcher-updater:skip', (_e, version: string) => {
    const s = configManager.getSettings();
    if (version && !s.skippedLauncherVersions.includes(version)) {
      configManager.updateSettings({
        skippedLauncherVersions: [...s.skippedLauncherVersions, version]
      });
    }
    notifyStateChanged();
    return launcherUpdater.getState();
  });

  ipcMain.handle('logs:get', () => ({
    logs: diagnostics.getLogs(),
    logFilePath: diagnostics.getLogFilePath()
  }));
  ipcMain.handle('logs:clear', () => diagnostics.clearLogs());
  ipcMain.handle('crashes:get', () => diagnostics.getCrashes());
  ipcMain.handle('crashes:refresh', () => {
    const s = configManager.getSettings();
    return {
      crashes: diagnostics.refreshCrashes(),
      crashDir: diagnostics.getCrashDirectory(),
      runtimeCrashLogs: diagnostics.findVerifiedRuntimeCrashLogs({ larpDir: s.larpDir, darnerDir: s.darnerDir })
    };
  });
  ipcMain.handle('crashes:delete', (_e, id: string) => {
    const res = diagnostics.deleteCrash(id);
    if (res.deleted) {
      diagnostics.log('launcher', `Deleted crash report ${id}.`);
      notifyStateChanged();
    }
    return res;
  });
  ipcMain.handle('crashes:clear-all', (_e, clearRuntimeCrashLogs?: boolean) => {
    const s = configManager.getSettings();
    const res = diagnostics.clearAllCrashes({
      clearRuntimeCrashLogs: Boolean(clearRuntimeCrashLogs),
      larpDir: s.larpDir,
      darnerDir: s.darnerDir
    });
    diagnostics.log(
      'launcher',
      `Cleared ${res.clearedCount} crash report(s)${res.removedLogFiles.length ? ` and ${res.removedLogFiles.length} verified crash log file(s)` : ''}.`
    );
    notifyStateChanged();
    return res;
  });
  ipcMain.handle('crashes:export-one', async (_e, id: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Crash Report',
      defaultPath: `light-launcher-crash-${id.slice(0, 16)}.txt`,
      filters: [{ name: 'Text Files', extensions: ['txt'] }]
    });
    if (res.canceled || !res.filePath) return null;
    return diagnostics.exportSingleCrashReport(id, res.filePath);
  });
  ipcMain.handle('crashes:open-dir', async () => {
    const dir = diagnostics.getCrashDirectory();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return dir;
  });
  ipcMain.handle('diagnostics:export', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Sanitized Diagnostics',
      defaultPath: `light-launcher-diagnostics-${Date.now()}.txt`,
      filters: [{ name: 'Text Files', extensions: ['txt'] }]
    });
    if (res.canceled || !res.filePath) return null;
    const hw = await getHardware();
    return diagnostics.exportSanitizedDiagnostics(res.filePath, configManager.getSettings(), hw);
  });
}

app.whenReady().then(async () => {
  configManager = new ConfigManager();
  diagnostics = new DiagnosticsService(configManager.getAppDir(), (entry) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('event:log', entry);
    }
  });
  downloadManager = new DownloadManager((tasks) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('event:downloads', tasks);
    }
  });
  larpManager = new LarpManager();
  darnerManager = new DarnerManager();
  vodkaManager = new VodkaManager();
  menyooManager = new MenyooManager();
  saveGarageManager = new SaveGarageManager((msg, level) => {
    diagnostics.log('save', msg, level || 'info');
  });
  const initSettings = configManager.getSettings();
  launcherUpdater = new LauncherUpdater(app.getVersion(), {
    serverUrl: initSettings.launcherUpdateServerUrl,
    channel: initSettings.launcherUpdateChannel,
    onUpdate: (st) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('event:launcher-update', st);
      }
    },
    onLog: (msg, level) => diagnostics.log('update', msg, level || 'info')
  });

  // Auto-detect Game, LarpCity (@larpc preferred), and Darner directories whenever missing or invalid
  const s = configManager.getSettings();
  const patch: Partial<LauncherSettings> = {};
  if (!s.gameDir || !fs.existsSync(path.join(s.gameDir, 'game_scarlett_master.exe'))) {
    const detected = autoDetectDirectories();
    if (detected.gameDirs[0]) patch.gameDir = detected.gameDirs[0];
  }
  const preferredLarpc = path.join(os.homedir(), 'Downloads', 'larpc');
  const legacyLarp = path.join(os.homedir(), 'Downloads', 'Larp');
  const hasPreferredLarpc = fs.existsSync(path.join(preferredLarpc, 'bin', 'larp.exe'));
  const larpMissing = !s.larpDir || !fs.existsSync(path.join(s.larpDir, 'bin', 'larp.exe'));
  const isOnLegacyLarp =
    Boolean(s.larpDir) && path.resolve(s.larpDir).toLowerCase() === path.resolve(legacyLarp).toLowerCase();

  if (hasPreferredLarpc && (larpMissing || isOnLegacyLarp)) {
    patch.larpDir = preferredLarpc;
    const ini = readLarpOptionsIni(preferredLarpc);
    patch.frameRate = ini.frameRate;
    patch.streamBudget = ini.streamBudget;
  } else if (larpMissing) {
    const detectedLarp = detectLarpInstallations(s.larpDir);
    if (detectedLarp[0]) {
      patch.larpDir = detectedLarp[0];
      const ini = readLarpOptionsIni(detectedLarp[0]);
      patch.frameRate = ini.frameRate;
      patch.streamBudget = ini.streamBudget;
    }
  }
  const effectiveGameDir = patch.gameDir || s.gameDir;
  if (!s.darnerDir || !fs.existsSync(path.join(s.darnerDir, 'darner.exe'))) {
    const darnerInspect = await inspectDarnerInstallation({
      gameDir: effectiveGameDir,
      configuredDarnerDir: s.darnerDir,
      larpDir: patch.larpDir || s.larpDir
    });
    if (darnerInspect.installed) {
      patch.darnerDir = darnerInspect.installDir;
    }
  }
  if (Object.keys(patch).length > 0) {
    configManager.updateSettings(patch);
  }

  setupSaveWatcher(configManager.getSettings().larpDir, configManager.getSettings().customSaveDir);
  registerIpcHandlers();
  createWindow();
  diagnostics.log('launcher', `Light Launcher v${app.getVersion()} started.`);
});

app.on('before-quit', () => {
  saveGarageManager?.stop();
  menyooManager?.stopRelay();
});

app.on('window-all-closed', () => {
  saveGarageManager?.stop();
  menyooManager?.stopRelay();
  if (saveWatcher) saveWatcher.close();
  app.quit();
});
