import { contextBridge, ipcRenderer } from 'electron';
import {
  DownloadTask,
  LauncherSettings,
  LogEntry,
  PublicServersResult
} from './services/types';

const api = {
  // Window controls
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  onWindowMaximized: (cb: (maximized: boolean) => void) => {
    const listener = (_: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
    ipcRenderer.on('event:window-maximized', listener);
    return () => ipcRenderer.removeListener('event:window-maximized', listener);
  },

  // Core state & hardware
  getState: () => ipcRenderer.invoke('app:get-state'),
  detectDirectories: () => ipcRenderer.invoke('app:detect-dirs'),
  updateSettings: (patch: Partial<LauncherSettings>) => ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  pickFolder: (title?: string) => ipcRenderer.invoke('dialog:pick-folder', title),
  pickFiles: (title?: string, extensions?: string[]) => ipcRenderer.invoke('dialog:pick-files', title, extensions),
  openPath: (target: string) => ipcRenderer.invoke('shell:open-path', target),
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
  readImageDataUrl: (filePath: string) => ipcRenderer.invoke('fs:read-image-data-url', filePath),

  // Public multiplayer servers (AmericasM)
  listServers: (refresh?: boolean): Promise<PublicServersResult> => ipcRenderer.invoke('servers:list', refresh),
  joinServer: (id: string): Promise<void> => ipcRenderer.invoke('servers:join', id),

  // Game & Runtime
  launchGame: (withoutMods?: boolean) => ipcRenderer.invoke('game:launch', withoutMods),
  stopGame: () => ipcRenderer.invoke('game:stop'),
  vodkaInstall: (tag?: string) => ipcRenderer.invoke('vodka:install', tag),
  vodkaPrepareShaders: () => ipcRenderer.invoke('vodka:prepare-shaders'),
  vodkaPcSetup: () => ipcRenderer.invoke('vodka:pc-setup'),
  vodkaImportSaves: () => ipcRenderer.invoke('vodka:import-saves'),
  vodkaToggleMod: (modPath: string, enabled: boolean) => ipcRenderer.invoke('vodka:toggle-mod', modPath, enabled),
  vodkaOpenMods: () => ipcRenderer.invoke('vodka:open-mods'),
  verifyInstallation: (runtime?: string) => ipcRenderer.invoke('runtime:verify', runtime),
  checkLarpUpdates: () => ipcRenderer.invoke('runtime:check-updates'),
  installLarpPlan: (targetVersion?: string) => ipcRenderer.invoke('runtime:install-plan', targetVersion),
  installLarpLocalZips: (zipPaths: string[]) => ipcRenderer.invoke('runtime:install-local-zips', zipPaths),
  listInstalledVersions: () => ipcRenderer.invoke('runtime:list-versions'),
  switchRuntimeVersion: (dir: string) => ipcRenderer.invoke('runtime:switch-version', dir),
  removeRuntimeVersion: (dir: string) => ipcRenderer.invoke('runtime:remove-version', dir),
  clearShaderCache: () => ipcRenderer.invoke('runtime:clear-shader-cache'),
  clearDownloadCache: () => ipcRenderer.invoke('runtime:clear-download-cache'),
  runNvidiaHeapFix: () => ipcRenderer.invoke('runtime:nv-heap-fix'),

  // Unified Runtime Management (Darner + LarpCity)
  inspectAllRuntimes: () => ipcRenderer.invoke('runtime:inspect-all'),
  darnerInstall: (opts?: { targetDir?: string; targetVersion?: string }) =>
    ipcRenderer.invoke('darner:install', opts),
  darnerInstallDeps: (kind: 'fsr' | 'd3d12') => ipcRenderer.invoke('darner:install-deps', kind),
  darnerUninstallPreview: () => ipcRenderer.invoke('darner:uninstall-preview'),
  darnerUninstall: () => ipcRenderer.invoke('darner:uninstall'),
  darnerLaunch: () => ipcRenderer.invoke('darner:launch'),
  larpUninstallPreview: () => ipcRenderer.invoke('larp:uninstall-preview'),
  larpUninstall: () => ipcRenderer.invoke('larp:uninstall'),
  larpAutoDetect: () => ipcRenderer.invoke('larp:auto-detect'),

  // Downloads
  pauseDownload: (id: string) => ipcRenderer.invoke('downloads:pause', id),
  resumeDownload: (id: string) => ipcRenderer.invoke('downloads:resume', id),
  cancelDownload: (id: string) => ipcRenderer.invoke('downloads:cancel', id),
  clearCompletedDownloads: () => ipcRenderer.invoke('downloads:clear-completed'),

  // Real Save Management
  listSaves: () => ipcRenderer.invoke('saves:list'),
  backupSaves: (reason?: string, singleContainerPath?: string) =>
    ipcRenderer.invoke('saves:backup', reason, singleContainerPath),
  restoreBackup: (zipPath: string) => ipcRenderer.invoke('saves:restore', zipPath),
  importSaves: (sourcePath: string) => ipcRenderer.invoke('saves:import', sourcePath),
  renameBackup: (zipPath: string, newName: string) => ipcRenderer.invoke('saves:rename-backup', zipPath, newName),
  deleteSave: (containerPath: string) => ipcRenderer.invoke('saves:delete', containerPath),

  // Save Editor (Headless Save Engine + Multi-Runtime / Multi-Platform Save Bridge)
  saveEditorDiscoverSources: () => ipcRenderer.invoke('save-editor:discover-sources'),
  saveEditorPickSaveDir: () => ipcRenderer.invoke('save-editor:pick-save-dir'),
  saveEditorDuplicateSlot: (opts: { slotPath: string; containerDir?: string }) =>
    ipcRenderer.invoke('save-editor:duplicate-slot', opts),
  saveEditorDeleteSlot: (opts: { slotPath: string; containerDir?: string; slotLabel: string }) =>
    ipcRenderer.invoke('save-editor:delete-slot', opts),
  saveEditorDeleteBackup: (zipPath: string) => ipcRenderer.invoke('save-editor:delete-backup', zipPath),
  saveGarageStatus: () => ipcRenderer.invoke('save-garage:status'),
  saveGarageStart: () => ipcRenderer.invoke('save-garage:start'),
  saveGarageStop: () => ipcRenderer.invoke('save-garage:stop'),
  saveGarageRestart: () => ipcRenderer.invoke('save-garage:restart'),
  saveGarageInspectPc: (overrideSaveRoot?: string) => ipcRenderer.invoke('save-garage:inspect-pc', overrideSaveRoot),
  saveGarageLoadPc: (arg?: string | { slot?: string; saveRoot?: string; runtimeLabel?: string }) =>
    ipcRenderer.invoke('save-garage:load-pc', arg),
  saveGarageApplyPc: (arg?: string | { targetSlot?: string; saveRoot?: string; runtimeLabel?: string }) =>
    ipcRenderer.invoke('save-garage:apply-pc', arg),
  saveEditorApi: <T = unknown>(method: 'GET' | 'POST', endpoint: string, body?: unknown): Promise<{ statusCode: number; data: T }> =>
    ipcRenderer.invoke('save-editor:api', method, endpoint, body),
  saveEditorImportFile: (filePath?: string, preferredPlatform?: 'pcport' | 'xbox' | 'ps5') =>
    ipcRenderer.invoke('save-editor:import-file', filePath, preferredPlatform),
  saveEditorExportFile: (target: 'pcport' | 'xbox' | 'ps5-file' | 'ps5-container', targetSlot?: string) =>
    ipcRenderer.invoke('save-editor:export-file', target, targetSlot),

  // Menyoo & Mod Manager
  checkMenyooUpdate: () => ipcRenderer.invoke('mods:menyoo-check'),
  installMenyoo: () => ipcRenderer.invoke('mods:menyoo-install'),
  installMenyooLocalZip: (zipPath: string) => ipcRenderer.invoke('mods:menyoo-install-local', zipPath),
  setMenyooEnabled: (enabled: boolean) => ipcRenderer.invoke('mods:menyoo-toggle', enabled),
  setMenyooOpenKey: (key: string) => ipcRenderer.invoke('mods:menyoo-open-key', key),
  uninstallMenyoo: () => ipcRenderer.invoke('mods:menyoo-uninstall'),
  startMenyooRelay: (bindAddr?: string) => ipcRenderer.invoke('mods:relay-start', bindAddr),
  stopMenyooRelay: () => ipcRenderer.invoke('mods:relay-stop'),
  listManagedMods: () => ipcRenderer.invoke('mods:list-managed'),
  importLocalMod: (zipPath: string) => ipcRenderer.invoke('mods:import-local', zipPath),
  removeManagedMod: (modId: string) => ipcRenderer.invoke('mods:remove-managed', modId),

  // Light Launcher Self-Updater (HTTPS VPS API + Ed25519 Signed Releases)
  installLarpAmdPlan: (targetVersion?: string) => ipcRenderer.invoke('runtime:install-larp-amd', targetVersion),
  larpAmdUninstallPreview: () => ipcRenderer.invoke('larp-amd:uninstall-preview'),
  larpAmdUninstall: () => ipcRenderer.invoke('larp-amd:uninstall'),
  launcherUpdaterGetState: () => ipcRenderer.invoke('launcher-updater:state'),
  launcherUpdaterCheck: () => ipcRenderer.invoke('launcher-updater:check'),
  launcherUpdaterDownload: () => ipcRenderer.invoke('launcher-updater:download'),
  launcherUpdaterCancel: () => ipcRenderer.invoke('launcher-updater:cancel'),
  launcherUpdaterInstall: (force?: boolean) => ipcRenderer.invoke('launcher-updater:install', force),
  launcherUpdaterSkip: (version: string) => ipcRenderer.invoke('launcher-updater:skip', version),
  onLauncherUpdate: (cb: (state: import('./services/types').LauncherUpdateState) => void) => {
    const listener = (_: Electron.IpcRendererEvent, st: import('./services/types').LauncherUpdateState) => cb(st);
    ipcRenderer.on('event:launcher-update', listener);
    return () => ipcRenderer.removeListener('event:launcher-update', listener);
  },

  // Logs & Crashes
  getLogs: () => ipcRenderer.invoke('logs:get'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  getCrashes: () => ipcRenderer.invoke('crashes:get'),
  refreshCrashes: () => ipcRenderer.invoke('crashes:refresh'),
  deleteCrash: (id: string) => ipcRenderer.invoke('crashes:delete', id),
  clearAllCrashes: (clearRuntimeCrashLogs?: boolean) => ipcRenderer.invoke('crashes:clear-all', clearRuntimeCrashLogs),
  exportSingleCrash: (id: string) => ipcRenderer.invoke('crashes:export-one', id),
  openCrashDir: () => ipcRenderer.invoke('crashes:open-dir'),
  exportDiagnostics: () => ipcRenderer.invoke('diagnostics:export'),

  // Push events
  onLog: (cb: (entry: LogEntry) => void) => {
    const listener = (_: Electron.IpcRendererEvent, entry: LogEntry) => cb(entry);
    ipcRenderer.on('event:log', listener);
    return () => ipcRenderer.removeListener('event:log', listener);
  },
  onDownloadsUpdate: (cb: (tasks: DownloadTask[]) => void) => {
    const listener = (_: Electron.IpcRendererEvent, tasks: DownloadTask[]) => cb(tasks);
    ipcRenderer.on('event:downloads', listener);
    return () => ipcRenderer.removeListener('event:downloads', listener);
  },
  onStateChanged: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('event:state-changed', listener);
    return () => ipcRenderer.removeListener('event:state-changed', listener);
  }
};

contextBridge.exposeInMainWorld('lightLauncher', api);
export type LightLauncherApi = typeof api;
