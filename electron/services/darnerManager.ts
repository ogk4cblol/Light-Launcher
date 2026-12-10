import fs from 'fs';
import os from 'os';
import path from 'path';
import { ChildProcess, spawn } from 'child_process';
import { DownloadManager, computeFileSha256 } from './downloadManager';

export const DARNER_REPO_URL = 'https://git.gtahub.st/TrustNo1/Darner';
export const DARNER_API_RELEASES_URL = 'https://git.gtahub.st/api/v1/repos/TrustNo1/Darner/releases';
const USER_AGENT = 'Light-Launcher/1.4.0';

export interface DarnerReleaseAsset {
  id: number;
  name: string;
  size: number;
  downloadUrl: string;
  uuid?: string;
}

export interface DarnerReleaseInfo {
  id: number;
  tagName: string;
  name: string;
  body: string;
  prerelease: boolean;
  publishedAt: string;
  htmlUrl: string;
  exeAsset: DarnerReleaseAsset | null;
  assets: DarnerReleaseAsset[];
}

export interface DarnerManifest {
  runtime: 'darner';
  version: string;
  installedAt: string;
  installDir: string;
  exePath: string;
  exeSha256: string;
  assetName: string;
  downloadUrl: string;
  installedFiles: string[];
  installedDirs: string[];
  source: 'gitea' | 'detected';
}

export interface DarnerStatus {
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
  manifest: DarnerManifest | null;
  missingItems: string[];
  conflicts: string[];
  detectedPaths: string[];
}

export interface DarnerUninstallPreview {
  installDir: string;
  filesToRemove: string[];
  preservedItems: string[];
}

const DARNER_MANIFEST_FILE = '.darner-manifest.json';

/**
 * Compares Darner calendar/semver tags like v2026.12.08.01 vs v2026.12.06.03.
 */
export function compareDarnerVersions(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map(Number);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na !== nb) return na - nb;
  }
  return a.localeCompare(b, undefined, { numeric: true });
}

/**
 * Fetches live Darner releases directly from the official Gitea release API.
 * Never hardcodes release versions or download URLs.
 */
export async function fetchDarnerReleases(limit = 20): Promise<{
  releases: DarnerReleaseInfo[];
  latest: DarnerReleaseInfo | null;
  error: string | null;
}> {
  try {
    const res = await fetch(`${DARNER_API_RELEASES_URL}?limit=${limit}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json'
      }
    });
    if (!res.ok) {
      return {
        releases: [],
        latest: null,
        error: `Darner release API returned HTTP ${res.status}.`
      };
    }
    const raw = (await res.json()) as Array<{
      id: number;
      tag_name: string;
      name: string;
      body: string;
      draft?: boolean;
      prerelease?: boolean;
      published_at?: string;
      created_at?: string;
      html_url?: string;
      assets?: Array<{
        id: number;
        name: string;
        size: number;
        browser_download_url: string;
        uuid?: string;
      }>;
    }>;

    if (!Array.isArray(raw)) {
      return { releases: [], latest: null, error: 'Unexpected response format from Darner releases API.' };
    }

    const releases: DarnerReleaseInfo[] = raw
      .filter((r) => !r.draft)
      .map((r) => {
        const assets: DarnerReleaseAsset[] = (r.assets || []).map((a) => ({
          id: a.id,
          name: a.name,
          size: Number(a.size || 0),
          downloadUrl: a.browser_download_url,
          uuid: a.uuid
        }));
        const exeAsset =
          assets.find((a) => a.name.toLowerCase() === 'darner.exe') ||
          assets.find((a) => a.name.toLowerCase().endsWith('.exe')) ||
          null;
        return {
          id: r.id,
          tagName: r.tag_name,
          name: r.name || r.tag_name,
          body: r.body || '',
          prerelease: Boolean(r.prerelease) || /-(rc|alpha|beta|test|pre)/i.test(r.tag_name),
          publishedAt: r.published_at || r.created_at || '',
          htmlUrl: r.html_url || `${DARNER_REPO_URL}/releases/tag/${encodeURIComponent(r.tag_name)}`,
          exeAsset,
          assets
        };
      })
      .sort((a, b) => compareDarnerVersions(b.tagName, a.tagName));

    const latest =
      releases.find((r) => !r.prerelease && r.exeAsset) ||
      releases.find((r) => r.exeAsset) ||
      releases[0] ||
      null;

    return { releases, latest, error: null };
  } catch (err) {
    return {
      releases: [],
      latest: null,
      error: `Unable to contact Darner release server: ${err instanceof Error ? err.message : String(err)}`
    };
  }
}

export function getDarnerDataDir(): string {
  const customHome = process.env.DARNER_HOME;
  if (customHome && customHome.trim()) {
    return path.join(customHome.trim(), 'data');
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'darner', 'data');
}

export function getDarnerLogsDir(): string {
  const customHome = process.env.DARNER_HOME;
  if (customHome && customHome.trim()) {
    return path.join(customHome.trim(), 'logs');
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'darner', 'logs');
}

/**
 * Automatically detects existing Darner installations across the game folder, configured folder,
 * and common user directories (including installations created outside Save Editor).
 */
export function detectDarnerInstallations(opts: {
  gameDir?: string;
  configuredDarnerDir?: string;
}): string[] {
  const found = new Set<string>();
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');

  const candidates = [
    opts.configuredDarnerDir,
    opts.gameDir,
    path.join(home, 'Downloads', 'Darner'),
    path.join(home, 'Downloads', 'GTA VI'),
    path.join(home, 'Desktop', 'Darner'),
    path.join(localAppData, 'darner'),
    'C:\\Darner',
    'D:\\Darner'
  ].filter((c): c is string => Boolean(c && c.trim()));

  for (const dir of candidates) {
    try {
      const resolved = path.resolve(dir);
      const exe = path.join(resolved, 'darner.exe');
      if (fs.existsSync(exe) && fs.statSync(exe).isFile()) {
        found.add(resolved);
      }
    } catch {
      // ignore unreadable paths
    }
  }

  return Array.from(found);
}

/**
 * Resolves the recommended installation directory for Darner.
 * Per official Darner docs, darner.exe runs directly next to game_scarlett_master.exe.
 */
export function resolveDarnerInstallDir(opts: {
  gameDir?: string;
  configuredDarnerDir?: string;
}): string {
  if (opts.configuredDarnerDir && opts.configuredDarnerDir.trim()) {
    return path.resolve(opts.configuredDarnerDir.trim());
  }
  if (opts.gameDir && opts.gameDir.trim() && fs.existsSync(opts.gameDir)) {
    return path.resolve(opts.gameDir.trim());
  }
  const detected = detectDarnerInstallations(opts);
  if (detected.length > 0) return detected[0];
  return path.join(os.homedir(), 'Downloads', 'Darner');
}

export async function inspectDarnerInstallation(opts: {
  gameDir?: string;
  configuredDarnerDir?: string;
  larpDir?: string;
}): Promise<DarnerStatus> {
  const detectedPaths = detectDarnerInstallations(opts);
  const installDir =
    (opts.configuredDarnerDir && fs.existsSync(path.join(opts.configuredDarnerDir, 'darner.exe'))
      ? path.resolve(opts.configuredDarnerDir)
      : null) ||
    detectedPaths[0] ||
    resolveDarnerInstallDir(opts);

  const exePath = path.join(installDir, 'darner.exe');
  const installed = fs.existsSync(exePath) && fs.statSync(exePath).isFile();

  let manifest: DarnerManifest | null = null;
  const manifestPath = path.join(installDir, DARNER_MANIFEST_FILE);
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as DarnerManifest;
    } catch {
      manifest = null;
    }
  }

  let exeSha256: string | null = null;
  let exeSizeBytes = 0;
  if (installed) {
    try {
      exeSizeBytes = fs.statSync(exePath).size;
      exeSha256 = await computeFileSha256(exePath);
    } catch {
      // ignore
    }
  }

  const gameExePresent = Boolean(
    fs.existsSync(path.join(installDir, 'game_scarlett_master.exe')) ||
      (opts.gameDir && fs.existsSync(path.join(opts.gameDir, 'game_scarlett_master.exe')))
  );

  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const fsrCandidates = [
    path.join(installDir, 'fidelityfx', 'amd_fidelityfx_framegeneration_dx12.dll'),
    path.join(localAppData, 'darner', 'fidelityfx', 'amd_fidelityfx_framegeneration_dx12.dll'),
    path.join(localAppData, 'darner', 'fsr', 'amd_fidelityfx_framegeneration_dx12.dll')
  ];
  const hasFsrDlls = fsrCandidates.some((p) => fs.existsSync(p));
  const hasD3d12Agility = fs.existsSync(path.join(installDir, 'D3D12', 'D3D12Core.dll'));

  const missingItems: string[] = [];
  if (!installed) missingItems.push('darner.exe');
  if (!gameExePresent) missingItems.push('game_scarlett_master.exe (game folder)');

  const conflicts: string[] = [];
  if (opts.larpDir && opts.larpDir.trim()) {
    const resolvedLarp = path.resolve(opts.larpDir.trim()).toLowerCase();
    if (resolvedLarp === installDir.toLowerCase()) {
      conflicts.push(
        'Darner and LarpCity are pointing to the exact same folder. Keep LarpCity in its own folder (e.g., Larp) and Darner in the game directory to avoid file conflicts.'
      );
    }
  }
  if (installed && fs.existsSync(path.join(installDir, 'bin', 'larp.exe'))) {
    conflicts.push(
      'LarpCity bin\\larp.exe was detected inside the Darner folder. Separate runtime directories are recommended.'
    );
  }

  // If Darner exists without our manifest, mark it as detected externally
  const detectedExternally = installed && (!manifest || manifest.source === 'detected');
  let installedVersion: string | null = manifest?.version || null;
  if (installed && manifest && exeSha256 && manifest.exeSha256 && manifest.exeSha256 !== exeSha256) {
    // User replaced darner.exe externally after our install
    installedVersion = `${manifest.version} (modified)`;
  } else if (installed && !installedVersion) {
    // External install without manifest -> read modified date as clean label
    const mtime = fs.statSync(exePath).mtime;
    const yyyy = mtime.getFullYear();
    const mm = String(mtime.getMonth() + 1).padStart(2, '0');
    const dd = String(mtime.getDate()).padStart(2, '0');
    installedVersion = `Detected (${yyyy}.${mm}.${dd})`;
  }

  return {
    installed,
    valid: installed && exeSizeBytes > 1024 * 1024 && gameExePresent,
    installDir,
    exePath: installed ? exePath : null,
    installedVersion,
    exeSha256,
    exeSizeBytes,
    detectedExternally,
    gameExePresent,
    hasFsrDlls,
    hasD3d12Agility,
    dataDir: getDarnerDataDir(),
    logsDir: getDarnerLogsDir(),
    manifest,
    missingItems,
    conflicts,
    detectedPaths
  };
}

export function buildDarnerUninstallPreview(installDir: string): DarnerUninstallPreview {
  const filesToRemove: string[] = [];
  const manifestPath = path.join(installDir, DARNER_MANIFEST_FILE);

  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as DarnerManifest;
      for (const rel of m.installedFiles || []) {
        const abs = path.join(installDir, rel);
        if (fs.existsSync(abs)) filesToRemove.push(rel);
      }
      filesToRemove.push(DARNER_MANIFEST_FILE);
    } catch {
      // fallback to safe explicit darner binary
    }
  }

  if (filesToRemove.length === 0) {
    if (fs.existsSync(path.join(installDir, 'darner.exe'))) {
      filesToRemove.push('darner.exe');
    }
    if (fs.existsSync(manifestPath)) {
      filesToRemove.push(DARNER_MANIFEST_FILE);
    }
  }

  const uniqueFiles = Array.from(new Set(filesToRemove));

  return {
    installDir,
    filesToRemove: uniqueFiles,
    preservedItems: [
      'GTA VI game files (game_scarlett_master.exe & all .rpf archives)',
      'Game saves & user configurations (%LOCALAPPDATA%\\darner\\data)',
      'Save backups created by Light Launcher',
      'LarpCity runtime installation & saves',
      'Unrelated mods & custom configurations'
    ]
  };
}

export class DarnerManager {
  private installLock = false;
  private proc: ChildProcess | null = null;

  isRunning(): boolean {
    return Boolean(this.proc && !this.proc.killed);
  }

  /**
   * Installs, updates, or repairs Darner from the latest (or requested) official Gitea release.
   * Uses real DownloadManager progress/speed/ETA and atomic replacement with rollback safety.
   */
  async installOrUpdate(params: {
    targetDir: string;
    downloadCacheDir: string;
    downloadManager: DownloadManager;
    targetVersion?: string;
    larpDir?: string;
    onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  }): Promise<DarnerManifest> {
    if (this.installLock) {
      throw new Error('Another Darner operation is already in progress.');
    }
    if (this.isRunning()) {
      throw new Error('Close Darner before installing, updating, or repairing it.');
    }

    // Conflict guard: refuse to install directly inside a LarpCity bin folder
    if (params.larpDir && path.resolve(params.larpDir).toLowerCase() === path.resolve(params.targetDir).toLowerCase()) {
      throw new Error(
        'Cannot install Darner directly into the LarpCity directory. Select your GTA VI game directory or a dedicated Darner folder instead.'
      );
    }

    this.installLock = true;
    const resolvedDir = path.resolve(params.targetDir);
    const targetExe = path.join(resolvedDir, 'darner.exe');
    const backupExe = `${targetExe}.rollback_${Date.now()}`;
    let backedUp = false;

    try {
      params.onLog('Querying official Darner releases from git.gtahub.st...');
      const fetched = await fetchDarnerReleases(25);
      if (fetched.error) throw new Error(fetched.error);

      const chosen = params.targetVersion
        ? fetched.releases.find((r) => r.tagName.toLowerCase() === params.targetVersion!.toLowerCase())
        : fetched.latest;

      if (!chosen || !chosen.exeAsset) {
        throw new Error(
          params.targetVersion
            ? `Darner release ${params.targetVersion} has no downloadable Windows executable.`
            : 'No compatible Darner Windows executable was found in official releases.'
        );
      }

      fs.mkdirSync(resolvedDir, { recursive: true });
      fs.mkdirSync(params.downloadCacheDir, { recursive: true });

      const cachedFile = path.join(
        params.downloadCacheDir,
        `darner_${chosen.tagName.replace(/[^a-zA-Z0-9._-]/g, '_')}_${chosen.exeAsset.name}`
      );

      params.onLog(`Downloading Darner ${chosen.tagName} (${chosen.exeAsset.name})...`);
      await params.downloadManager.downloadFile({
        label: `Darner ${chosen.tagName}`,
        url: chosen.exeAsset.downloadUrl,
        destPath: cachedFile,
        expectedSizeBytes: chosen.exeAsset.size
      });

      const downloadedStat = fs.statSync(cachedFile);
      if (downloadedStat.size < 1024 * 1024) {
        throw new Error('Downloaded darner.exe appears incomplete or corrupted.');
      }

      if (fs.existsSync(targetExe)) {
        fs.copyFileSync(targetExe, backupExe);
        backedUp = true;
      }

      const tmpDest = `${targetExe}.lltmp`;
      fs.copyFileSync(cachedFile, tmpDest);
      fs.renameSync(tmpDest, targetExe);

      const sha256 = await computeFileSha256(targetExe);
      const manifest: DarnerManifest = {
        runtime: 'darner',
        version: chosen.tagName,
        installedAt: new Date().toISOString(),
        installDir: resolvedDir,
        exePath: targetExe,
        exeSha256: sha256,
        assetName: chosen.exeAsset.name,
        downloadUrl: chosen.exeAsset.downloadUrl,
        installedFiles: ['darner.exe'],
        installedDirs: [],
        source: 'gitea'
      };

      fs.writeFileSync(path.join(resolvedDir, DARNER_MANIFEST_FILE), JSON.stringify(manifest, null, 2), 'utf8');

      if (backedUp && fs.existsSync(backupExe)) {
        fs.rmSync(backupExe, { force: true });
      }

      params.onLog(`Darner ${chosen.tagName} installed and verified at ${targetExe}.`);
      return manifest;
    } catch (err) {
      if (backedUp && fs.existsSync(backupExe)) {
        try {
          fs.renameSync(backupExe, targetExe);
          params.onLog('Restored previous working darner.exe after failed update.', 'warn');
        } catch {
          // ignore
        }
      }
      throw err;
    } finally {
      this.installLock = false;
    }
  }

  /**
   * Runs Darner's official built-in dependency downloader (get-fsr / get-d3d12) which verifies
   * vendor digital signatures and SHA-256 hashes before installing DLLs.
   */
  async installDependency(params: {
    installDir: string;
    kind: 'fsr' | 'd3d12';
    onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  }): Promise<{ ok: boolean; output: string }> {
    const exePath = path.join(params.installDir, 'darner.exe');
    if (!fs.existsSync(exePath)) {
      throw new Error('Install Darner first before fetching optional dependencies.');
    }
    const subCmd = params.kind === 'fsr' ? 'get-fsr' : 'get-d3d12';
    params.onLog(`Running official Darner dependency helper: darner.exe ${subCmd}...`);

    return new Promise((resolve, reject) => {
      const child = spawn(exePath, [subCmd], {
        cwd: params.installDir,
        windowsHide: true
      });
      let output = '';
      child.stdout?.on('data', (d) => {
        const text = d.toString('utf8');
        output += text;
        text
          .split(/\r?\n/)
          .map((l: string) => l.trim())
          .filter(Boolean)
          .forEach((l: string) => params.onLog(`[darner ${subCmd}] ${l}`));
      });
      child.stderr?.on('data', (d) => {
        const text = d.toString('utf8');
        output += text;
        text
          .split(/\r?\n/)
          .map((l: string) => l.trim())
          .filter(Boolean)
          .forEach((l: string) => params.onLog(`[darner ${subCmd}] ${l}`, 'warn'));
      });
      child.on('error', (err) => reject(err));
      child.on('exit', (code) => {
        if (code === 0) {
          params.onLog(`Darner dependency (${subCmd}) installed and verified.`);
          resolve({ ok: true, output });
        } else {
          reject(new Error(`darner.exe ${subCmd} exited with code ${code}. ${output.slice(-300)}`));
        }
      });
    });
  }

  /**
   * Safely uninstalls ONLY Darner-owned files recorded in .darner-manifest.json (or strictly darner.exe).
   * Never deletes game files, saves, backups, configs, unrelated mods, or LarpCity.
   */
  uninstall(params: {
    installDir: string;
    onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  }): { removedFiles: string[]; preservedItems: string[] } {
    if (this.isRunning()) {
      throw new Error('Close Darner before uninstalling it.');
    }
    const resolvedDir = path.resolve(params.installDir);
    const preview = buildDarnerUninstallPreview(resolvedDir);
    const removedFiles: string[] = [];

    // Hard safety guard: never allow removing game files or user save folders
    const protectedPatterns = [
      /^game_scarlett_master\.exe$/i,
      /\.rpf$/i,
      /^data([\\/]|$)/i,
      /^pack([\\/]|$)/i,
      /^MicrosoftGame\.Config$/i
    ];

    for (const rel of preview.filesToRemove) {
      if (protectedPatterns.some((rx) => rx.test(rel))) continue;
      const abs = path.resolve(resolvedDir, rel);
      // Ensure path stays strictly inside installDir
      if (!abs.toLowerCase().startsWith(resolvedDir.toLowerCase() + path.sep)) continue;
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        fs.rmSync(abs, { force: true });
        removedFiles.push(rel);
      }
    }

    params.onLog(
      `Safely uninstalled Darner (${removedFiles.length} file(s) removed). Game files, saves, backups, and LarpCity were preserved.`
    );
    return { removedFiles, preservedItems: preview.preservedItems };
  }

  launchDarner(params: {
    installDir: string;
    onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;
    onExited?: (code: number | null) => void;
  }): void {
    if (this.isRunning()) {
      throw new Error('Darner is already running.');
    }
    const exePath = path.join(params.installDir, 'darner.exe');
    if (!fs.existsSync(exePath)) {
      throw new Error(`darner.exe not found in ${params.installDir}`);
    }
    params.onLog(`Launching GTA VI via Darner (${exePath})...`);
    const child = spawn(exePath, [], {
      cwd: params.installDir,
      windowsHide: false
    });
    this.proc = child;
    child.on('exit', (code) => {
      this.proc = null;
      params.onLog(`Darner exited (code ${code ?? 'unknown'}).`);
      params.onExited?.(code);
    });
  }
}
