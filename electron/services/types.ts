export type ConsolePreset = 'series-x' | 'series-s';
export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'unknown';
export type ReleaseChannel = 'stable' | 'experimental';
export type NavTab = 'play' | 'servers' | 'mods' | 'saves' | 'save-garage' | 'settings' | 'log' | 'crash';
export type RuntimeId = 'larpcity' | 'larp-amd' | 'darner' | 'vodka';

export interface RuntimeReleaseOption {
  tagName: string;
  name: string;
  prerelease: boolean;
  isLatestStable: boolean;
  isLatestPrerelease: boolean;
  publishedAt: string;
  htmlUrl: string;
  assetName: string;
  sizeBytes: number;
  body: string;
}
export type SavePlatformId = 'pcport' | 'xbox' | 'ps5' | 'jsav' | 'unknown';

export interface DiscoveredSaveSlot {
  id: string;
  slot: string;
  containerName: string;
  displayName: string;
  missionName?: string;
  isAutosave?: boolean;
  completionPercent?: number | null;
  slotIndex?: number;
  savedAt?: string | null;
  asavVersion?: number | null;
  checksumOk?: boolean | null;
  filePath: string;
  containerDir?: string;
  versionFolder: string | null;
  fileCount: number;
  sizeBytes: number;
  lastModified: string;
  hasManifest: boolean;
  platform: SavePlatformId;
  editable: boolean;
  compatibilityNote: string;
}

export interface SaveSourceInfo {
  id: string;
  runtime: 'larpcity' | 'larp-amd' | 'darner' | 'vodka' | 'xbox-cloud' | 'ps5-console' | 'custom' | 'manual';
  runtimeLabel: string;
  buildLabel: string;
  profileLabel?: string;
  platform: SavePlatformId;
  platformLabel: string;
  saveRoot: string;
  exists: boolean;
  editable: boolean;
  directApplySupported: boolean;
  compatibilityNote: string;
  slots: DiscoveredSaveSlot[];
}

export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized?: boolean;
}

export interface LauncherSettings {
  onboardingCompleted: boolean;
  gameDir: string;
  larpDir: string;
  larpAmdDir: string;
  darnerDir: string;
  vodkaDir: string;
  activeRuntime: RuntimeId;
  vodkaConsole: ConsolePreset;
  vodkaFrameRate: string;
  vodkaResolution: string;
  vodkaDisplayMode: string;
  vodkaPrepareMode: 'full' | 'balanced' | 'fast';
  vodkaSubrenderWorkers: number;
  vodkaLazyPipelines: boolean;
  vodkaPerfOverlay: boolean;
  vodkaHidePipelineBanner: boolean;
  vodkaUltrawide: boolean;
  vodkaAllowTearing: boolean;
  vodkaVsync: boolean;
  vodkaAsyncCompute: boolean;
  vodkaWeatherFix: boolean;
  vodkaGpuCrashDiagnostics: boolean;
  vodkaRt: string;
  vodkaDsInput: 'auto' | 'native' | 'sdl';
  vodkaDsTriggers: boolean;
  vodkaDsTriggerStrength: string;
  vodkaDsLightbar: string;
  vodkaDsHaptics: boolean;
  vodkaUseMfgUnlocker: boolean;
  vodkaGameLanguage: string;
  vodkaDisableNativeMods: boolean;
  vodkaRayReconstruction: string;
  vodkaMotionBlur: string;
  vodkaDepthOfField: string;
  vodkaVignette: string;
  vodkaAimVignette: string;
  vodkaDarkEdges: string;
  vodkaHeatHaze: string;
  vodkaFirstPersonFov: string;
  vodkaFrameWarp: string;
  vodkaPanelScale: string;
  vodkaUpscalerSharpening: string;
  versionsRootDir: string;
  downloadCacheDir: string;
  backupDir: string;
  customSaveDir: string;
  saveEditorSourceId: string;
  saveEditorPlatformFilter: 'all' | 'pcport' | 'xbox' | 'ps5';
  saveEditorCustomDir: string;
  saveGarageDir: string;
  consolePreset: ConsolePreset;
  preferredGpuVendor: GpuVendor | 'auto';
  frameRate: '30' | '40' | '60';
  streamBudget: string; // 'default' or MB string
  resolution: string;
  upscaler: string;
  upscalerMode: string;
  frameGeneration: string;
  frameGenerator: string;
  reflex: string;
  hdr: string;
  textureDetail: string;
  skipIntro: boolean;
  customLaunchArgs: string;
  checkUpdatesOnStartup: boolean;
  autoDownloadUpdates: boolean;
  autoInstallUpdates: boolean;
  releaseChannel: ReleaseChannel;
  notifyNewReleases: boolean;
  skippedLarpVersions: string[];
  skippedLauncherVersions: string[];
  launcherUpdateServerUrl: string;
  launcherUpdateChannel: 'stable' | 'beta';
  autoDownloadLauncherUpdates: boolean;
  autoInstallLauncherUpdates: boolean;
  uiAccent: 'purple' | 'blue' | 'pink' | 'amber';
  uiDensity: 'comfortable' | 'compact';
  reducedMotion: boolean;
  larpRepoSlug: string; // default: 'larpcity/larp'
  larpAmdRepoSlug: string; // default: 'iceboerg00/larp-amd'
  menyooRepoSlug: string; // default: 'joeplenty/menyoo-dx12'
  launcherRepoSlug: string; // empty until public repo is configured
  launchOnStartup: boolean;
  minimizeOnPlay: boolean;
  closeOnPlay: boolean;
  rememberWindowSize: boolean;
  notificationsEnabled: boolean;
  autoBackupBeforeUpdate: boolean;
  autoBackupAfterExit: boolean;
  autoBackupBeforeModChange: boolean;
  backupRetentionCount: number;
  language: string;
  sidebarCollapsed: boolean;
  windowBounds: WindowBounds;
}

export interface GpuInfo {
  name: string;
  vendor: GpuVendor;
  vramMB: number;
  driverVersion: string;
}

export interface HardwareInfo {
  gpus: GpuInfo[];
  primaryGpu: GpuInfo;
  cpuName: string;
  cpuCores: number;
  totalRamGB: number;
  osVersion: string;
  diskFreeGB: number;
  recommendedConsole: ConsolePreset;
  recommendedReason: string;
  recommendedGpuBuild: GpuVendor;
}

export interface GameValidationResult {
  valid: boolean;
  gameDir: string;
  executablePath: string;
  missingRequired: string[];
  missingOptional: string[];
  totalSizeBytes: number;
  rpfCount: number;
  splashPath: string | null;
  logoPath: string | null;
  iconPath: string | null;
  warnings: string[];
}

export type PackageKind = 'full' | 'update' | 'exe' | 'source' | 'unknown';

export interface GitHubAsset {
  id: number;
  name: string;
  size: number;
  browser_download_url: string;
  content_type?: string;
}

export interface GitHubRelease {
  id: number;
  tag_name: string;
  name: string;
  body: string;
  prerelease: boolean;
  draft: boolean;
  published_at: string;
  html_url: string;
  assets: GitHubAsset[];
}

export interface ClassifiedAsset {
  releaseTag: string;
  releaseName: string;
  publishedAt: string;
  prerelease: boolean;
  releaseBody: string;
  htmlUrl: string;
  asset: GitHubAsset;
  kind: PackageKind;
  gpuVendor: GpuVendor | 'any';
  requiredBaseVersion: string | null;
  expectedSha256: string | null;
}

export interface InstallStep {
  order: number;
  releaseTag: string;
  assetName: string;
  downloadUrl: string;
  size: number;
  kind: PackageKind;
  gpuVendor: GpuVendor | 'any';
  expectedSha256: string | null;
  assetId: number;
}

export interface InstallPlan {
  resolvable: boolean;
  targetVersion: string;
  baseVersion: string | null;
  gpuVendor: GpuVendor;
  prerelease: boolean;
  steps: InstallStep[];
  totalDownloadBytes: number;
  warnings: string[];
  errorReason: string | null;
  releaseNotes: string;
  publishedAt: string;
  htmlUrl: string;
}

export interface InstallManifest {
  baseVersion: string;
  intermediateUpdates: string[];
  finalVersion: string;
  gpuVendor: GpuVendor;
  assetIds: number[];
  fileHashes: Record<string, string>;
  installedAt: string;
  installedFiles: string[];
  installDir: string;
  source: 'github' | 'local-zip' | 'imported';
}

export interface InstalledRuntimeVersion {
  version: string;
  dir: string;
  isActive: boolean;
  gpuVendor: GpuVendor;
  installedAt: string;
  valid: boolean;
  missingFiles: string[];
  manifest: InstallManifest | null;
}

export interface DownloadTask {
  id: string;
  label: string;
  fileName: string;
  url: string;
  destPath: string;
  status: 'queued' | 'downloading' | 'paused' | 'verifying' | 'extracting' | 'completed' | 'failed' | 'cancelled';
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  expectedSha256: string | null;
  error?: string;
}

export interface SaveEntry {
  id: string;
  containerName: string;
  displayName: string;
  saveType: 'player-save' | 'profile-settings' | 'other';
  titleId: string;
  userId: string;
  scid: string;
  fullPath: string;
  fileCount: number;
  totalSizeBytes: number;
  lastModified: string;
  hasManifest: boolean;
  compatibilityStatus: 'verified' | 'unverified';
}

export interface SaveBackupEntry {
  id: string;
  name: string;
  zipPath: string;
  createdAt: string;
  reason: string;
  runtimeVersion: string;
  consolePreset: ConsolePreset;
  sizeBytes: number;
  fileCount: number;
}

export interface PlaytimeSession {
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  consolePreset: ConsolePreset;
  runtimeVersion: string;
  exitCode: number | null;
}

export interface PlaytimeData {
  totalSeconds: number;
  lastPlayedAt: string | null;
  activeSessionStart: string | null;
  sessions: PlaytimeSession[];
}

export interface MenyooStatus {
  installed: boolean;
  enabled: boolean;
  installedVersion: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  installPath: string;
  dllPath: string;
  hasChainedDll: boolean;
  conflicts: string[];
  openKey: string;
  relayExePath: string | null;
  relayRunning: boolean;
  latestReleaseNotes: string;
  latestReleaseUrl: string;
}

export interface ManagedMod {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  installedAt: string;
  files: string[];
  sourceArchive: string;
  conflicts: string[];
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  category: 'launcher' | 'runtime' | 'game' | 'download' | 'install' | 'update' | 'mod' | 'save';
  message: string;
}

export interface CrashReport {
  id: string;
  timestamp: string;
  runtimeVersion: string;
  consolePreset: ConsolePreset;
  gpuName: string;
  exitCode: number | null;
  confirmedErrors: string[];
  possibleCauses: string[];
  suggestions: string[];
  logExcerpt: string;
  crashLogPath: string | null;
}

export interface SaveGaragePcSaveInfo {
  id: string;
  slot: string;
  title: string;
  percent?: number | null;
  modified?: string | null;
}

export interface SaveGarageStatus {
  installed: boolean;
  running: boolean;
  starting: boolean;
  url: string | null;
  port: number | null;
  saveGarageDir: string | null;
  pythonExe: string | null;
  xboxKeysReady: boolean;
  activeSaveOpen: boolean;
  activeSaveName: string | null;
  activeSaveSlot: string | null;
  activeSaveModified: boolean;
  lastError: string | null;
}

export interface SaveGarageApplyResult {
  appliedSlot: string;
  versionFolder: string;
  backupName: string;
  destPath: string;
  filesWritten: number;
}

export type LauncherUpdaterStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'downloading'
  | 'verifying'
  | 'ready-to-install'
  | 'installing'
  | 'restarting'
  | 'failed'
  | 'offline';

export interface LauncherReleaseInfo {
  app: string;
  version: string;
  tag?: string;
  channel: 'stable' | 'beta';
  releaseNotes: string;
  required?: boolean;
  publishedAt: string;
  installerFileName: string;
  installerUrl: string;
  portableUrl?: string | null;
  htmlUrl?: string;
  sizeBytes: number;
  sha256: string;
  signature: string;
  signatureAlgorithm?: string;
}

export interface LauncherDownloadProgress {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  remainingBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  stage: string;
  verified: boolean;
}

export interface LauncherUpdateState {
  status: LauncherUpdaterStatus;
  currentVersion: string;
  latestVersion: string | null;
  channel: 'stable' | 'beta';
  serverUrl: string;
  serverOnline: boolean | null;
  lastCheckedAt: string | null;
  release: LauncherReleaseInfo | null;
  download: LauncherDownloadProgress | null;
  downloadedInstallerPath: string | null;
  error: string | null;
}

export interface PublicServer {
  id: string;
  name: string;
  description: string;
  tags: string[];
  players: number;
  maxPlayers: number;
  whitelisted: boolean;
}

export interface PublicServersResult {
  /** null when there is no list; `error` says why. */
  servers: PublicServer[] | null;
  error: 'offline' | 'answer' | null;
  /** Whether AmericasM is installed on this PC. */
  installed: boolean;
}

export interface LauncherStateSnapshot {
  appVersion: string;
  settings: LauncherSettings;
  hardware: HardwareInfo;
  gameValidation: GameValidationResult;
  runtimeValid: boolean;
  runtimeVersion: string | null;
  runtimeMissingFiles: string[];
  gameRunning: boolean;
  gameLaunching: boolean;
  playtime: PlaytimeData;
  menyoo: MenyooStatus;
  activeDownloads: DownloadTask[];
}
