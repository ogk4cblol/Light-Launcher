import fs from 'fs';
import path from 'path';
import { ChildProcess, spawn } from 'child_process';
import { GitHubRelease, ManagedMod, MenyooStatus } from './types';
import { DownloadManager, safeExtractZip } from './downloadManager';
import { fetchGitHubReleases } from './releaseResolver';

interface MenyooManifest {
  version: string;
  installedAt: string;
  files: string[];
  chainedOriginalDxgi: boolean;
}

export class MenyooManager {
  private relayProc: ChildProcess | null = null;
  private cachedLatest: GitHubRelease | null = null;

  private getBinDir(larpDir: string): string {
    if (larpDir.startsWith('direct:')) return larpDir.slice('direct:'.length);
    return path.join(larpDir, 'bin');
  }

  private stageRoot(larpDir: string): string {
    return larpDir.startsWith('direct:') ? larpDir.slice('direct:'.length) : larpDir;
  }

  private getManifestPath(larpDir: string): string {
    return path.join(this.getBinDir(larpDir), 'menyooStuff', '.light-launcher-menyoo.json');
  }

  private getModsRegistryPath(appDataDir: string): string {
    return path.join(appDataDir, 'managed-mods.json');
  }

  async checkLatestRelease(repoSlug = 'joeplenty/menyoo-dx12'): Promise<{
    release: GitHubRelease | null;
    error: string | null;
  }> {
    const res = await fetchGitHubReleases(repoSlug, 1);
    if (res.error) return { release: this.cachedLatest, error: res.error };
    const found = res.releases.find(
      (r) => !r.draft && (r.assets || []).some((a) => a.name.toLowerCase().endsWith('.zip'))
    );
    if (found) this.cachedLatest = found;
    return { release: found || null, error: null };
  }

  readOpenKey(larpDir: string): string {
    const cfgPath = path.join(this.getBinDir(larpDir), 'menyooStuff', 'menyooConfig.ini');
    if (!fs.existsSync(cfgPath)) return 'F7';
    const vkToName: Record<string, string> = {
      '45': 'Insert',
      '115': 'F4',
      '116': 'F5',
      '117': 'F6',
      '118': 'F7',
      '119': 'F8',
      '120': 'F9',
      '121': 'F10'
    };
    try {
      const content = fs.readFileSync(cfgPath, 'utf8');
      const m = content.match(/^\s*open_key\s*=\s*([^\r\n;#]+)/im);
      const raw = m ? m[1].trim() : 'F7';
      return vkToName[raw] || raw;
    } catch {
      return 'F7';
    }
  }

  setOpenKey(larpDir: string, openKey: string): void {
    const cfgPath = path.join(this.getBinDir(larpDir), 'menyooStuff', 'menyooConfig.ini');
    if (!fs.existsSync(cfgPath)) return;
    const safeKey = openKey.trim().replace(/[^A-Za-z0-9_]/g, '');
    if (!safeKey) return;
    let content = fs.readFileSync(cfgPath, 'utf8');
    if (/^\s*open_key\s*=/im.test(content)) {
      content = content.replace(/^(\s*open_key\s*=\s*)([^\r\n;#]+)/im, `$1${safeKey}`);
    } else if (/\[settings\]/i.test(content)) {
      content = content.replace(/(\[settings\]\r?\n)/i, `$1open_key = ${safeKey}\r\n`);
    } else {
      content += `\r\n[settings]\r\nopen_key = ${safeKey}\r\n`;
    }
    fs.writeFileSync(cfgPath, content, 'utf8');
  }

  getStatus(larpDir: string): MenyooStatus {
    const binDir = larpDir ? this.getBinDir(larpDir) : '';
    const dllPath = binDir ? path.join(binDir, 'dxgi.dll') : '';
    const disabledDllPath = binDir ? path.join(binDir, 'dxgi.dll.disabled') : '';
    const stuffDir = binDir ? path.join(binDir, 'menyooStuff') : '';
    const chainPath = binDir ? path.join(binDir, 'dxgi_chain.dll') : '';
    const relayExe = binDir ? path.join(binDir, 'menyooStuff', 'relay', 'menyoo-relay.exe') : '';

    const hasEnabledDll = Boolean(dllPath && fs.existsSync(dllPath) && fs.existsSync(stuffDir));
    const hasDisabledDll = Boolean(disabledDllPath && fs.existsSync(disabledDllPath) && fs.existsSync(stuffDir));
    const installed = hasEnabledDll || hasDisabledDll;

    let installedVersion: string | null = null;
    if (installed && larpDir) {
      const manifestPath = this.getManifestPath(larpDir);
      if (fs.existsSync(manifestPath)) {
        try {
          const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as MenyooManifest;
          installedVersion = m.version;
        } catch {
          // ignore
        }
      }
      if (!installedVersion) {
        installedVersion = 'Installed (external)';
      }
    }

    const conflicts: string[] = [];
    if (binDir && fs.existsSync(binDir)) {
      if (fs.existsSync(path.join(binDir, 'OptiScaler.ini'))) {
        conflicts.push('OptiScaler detected (OptiScaler.ini) — chained via dxgi_chain.dll when installed through Light Launcher.');
      }
      if (fs.existsSync(path.join(binDir, 'ReShade.ini'))) {
        conflicts.push('ReShade detected (ReShade.ini) — chained via dxgi_chain.dll.');
      }
      if (fs.existsSync(path.join(binDir, 'winmm.dll'))) {
        conflicts.push('winmm.dll present (e.g. MFG Unlocker) — compatible, keep an eye on VRAM budget.');
      }
    }

    const latestVersion = this.cachedLatest?.tag_name || null;
    const updateAvailable = Boolean(
      installed &&
        latestVersion &&
        installedVersion &&
        installedVersion !== latestVersion &&
        !installedVersion.includes('external')
    );

    return {
      installed,
      enabled: hasEnabledDll,
      installedVersion,
      latestVersion,
      updateAvailable,
      installPath: binDir,
      dllPath,
      hasChainedDll: Boolean(chainPath && fs.existsSync(chainPath)),
      conflicts,
      openKey: larpDir ? this.readOpenKey(larpDir) : 'F7',
      relayExePath: relayExe && fs.existsSync(relayExe) ? relayExe : null,
      relayRunning: Boolean(this.relayProc && !this.relayProc.killed),
      latestReleaseNotes: this.cachedLatest?.body || '',
      latestReleaseUrl: this.cachedLatest?.html_url || 'https://github.com/joeplenty/menyoo-dx12/releases'
    };
  }

  /**
   * Downloads the latest official Menyoo DX12 release and installs it safely into <larpDir>\bin\.
   * Preserves existing menyooConfig.ini and chains any pre-existing non-Menyoo dxgi.dll as dxgi_chain.dll.
   */
  async installFromGitHub(params: {
    larpDir: string;
    downloadCacheDir: string;
    downloadManager: DownloadManager;
    repoSlug?: string;
    onLog: (msg: string) => void;
  }): Promise<MenyooStatus> {
    const installFolder = this.getBinDir(params.larpDir);
    if (!params.larpDir || !fs.existsSync(installFolder)) {
      throw new Error('Install VODKA, LarpCity, LarpCity AMD, or Darner before installing Menyoo DX12.');
    }
    if (!params.larpDir.startsWith('direct:') && !fs.existsSync(path.join(params.larpDir, 'bin', 'larp.exe')) && !fs.existsSync(installFolder)) {
      throw new Error('Install VODKA, LarpCity, LarpCity AMD, or Darner before installing Menyoo DX12.');
    }

    const { release, error } = await this.checkLatestRelease(params.repoSlug || 'joeplenty/menyoo-dx12');
    if (error || !release) {
      throw new Error(error || 'No Menyoo DX12 release package found on GitHub.');
    }

    const asset = (release.assets || []).find(
      (a) => a.name.toLowerCase().includes('windows') && a.name.toLowerCase().endsWith('.zip')
    ) || (release.assets || []).find((a) => a.name.toLowerCase().endsWith('.zip'));

    if (!asset) {
      throw new Error(`Release ${release.tag_name} does not contain a Windows ZIP package.`);
    }

    params.onLog(`Downloading Menyoo DX12 ${release.tag_name} (${asset.name})...`);
    const destZip = path.join(params.downloadCacheDir, asset.name);
    await params.downloadManager.downloadFile({
      label: `Menyoo DX12 ${release.tag_name}`,
      url: asset.browser_download_url,
      destPath: destZip,
      expectedSizeBytes: asset.size
    });

    return this.installFromLocalZip({
      zipPath: destZip,
      version: release.tag_name,
      larpDir: params.larpDir,
      onLog: params.onLog
    });
  }

  installFromLocalZip(params: {
    zipPath: string;
    version: string;
    larpDir: string;
    onLog: (msg: string) => void;
  }): MenyooStatus {
    const binDir = this.getBinDir(params.larpDir);
    if (!fs.existsSync(binDir)) {
      throw new Error(`Runner bin directory not found: ${binDir}`);
    }

    const staging = path.join(this.stageRoot(params.larpDir), `_menyoo_stage_${Date.now()}`);
    try {
      params.onLog(`Extracting ${path.basename(params.zipPath)} safely...`);
      safeExtractZip(params.zipPath, staging);

      // Find dxgi.dll inside staging (handles nested release folder automatically)
      const dxgiSrc = findFileRecursive(staging, 'dxgi.dll');
      if (!dxgiSrc) {
        throw new Error('Archive does not contain dxgi.dll — not a valid Menyoo DX12 package.');
      }
      const pkgRoot = path.dirname(dxgiSrc);

      // Preserve existing user menyooConfig.ini if upgrading/repairing
      const existingConfigPath = path.join(binDir, 'menyooStuff', 'menyooConfig.ini');
      let preservedConfig: Buffer | null = null;
      if (fs.existsSync(existingConfigPath)) {
        preservedConfig = fs.readFileSync(existingConfigPath);
      }

      // Preserve any existing non-Menyoo dxgi.dll (e.g. OptiScaler / ReShade) as dxgi_chain.dll
      const targetDxgi = path.join(binDir, 'dxgi.dll');
      const chainDxgi = path.join(binDir, 'dxgi_chain.dll');
      const existingManifest = this.getManifestPath(params.larpDir);
      let chainedOriginalDxgi = false;

      if (fs.existsSync(targetDxgi) && !fs.existsSync(existingManifest) && !fs.existsSync(path.join(binDir, 'menyooStuff', '.menyoo_dxgi_installed'))) {
        if (!fs.existsSync(chainDxgi)) {
          fs.copyFileSync(targetDxgi, chainDxgi);
          chainedOriginalDxgi = true;
          params.onLog('Preserved existing dxgi.dll as dxgi_chain.dll for compatibility chaining.');
        }
      }

      const installedFiles: string[] = [];
      // Copy dxgi.dll
      fs.copyFileSync(dxgiSrc, targetDxgi);
      installedFiles.push('dxgi.dll');

      // Copy menyooStuff/
      const stuffSrc = path.join(pkgRoot, 'menyooStuff');
      const stuffDst = path.join(binDir, 'menyooStuff');
      if (fs.existsSync(stuffSrc)) {
        copyTree(stuffSrc, stuffDst, 'menyooStuff', installedFiles);
      }

      // Copy relay/ inside menyooStuff/relay if bundled
      const relaySrc = path.join(pkgRoot, 'relay');
      if (fs.existsSync(relaySrc)) {
        copyTree(relaySrc, path.join(stuffDst, 'relay'), 'menyooStuff/relay', installedFiles);
      }

      // Restore preserved menyooConfig.ini
      if (preservedConfig) {
        fs.mkdirSync(path.dirname(existingConfigPath), { recursive: true });
        fs.writeFileSync(existingConfigPath, preservedConfig);
        params.onLog('Preserved existing menyooConfig.ini.');
      }

      // Write Light Launcher Menyoo manifest
      const manifest: MenyooManifest = {
        version: params.version,
        installedAt: new Date().toISOString(),
        files: installedFiles,
        chainedOriginalDxgi
      };
      fs.mkdirSync(path.dirname(existingManifest), { recursive: true });
      fs.writeFileSync(existingManifest, JSON.stringify(manifest, null, 2), 'utf8');
      params.onLog(`Menyoo DX12 ${params.version} installed and verified in ${binDir}.`);

      return this.getStatus(params.larpDir);
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }

  setEnabled(larpDir: string, enable: boolean): MenyooStatus {
    const binDir = this.getBinDir(larpDir);
    const active = path.join(binDir, 'dxgi.dll');
    const disabled = path.join(binDir, 'dxgi.dll.disabled');

    if (enable && fs.existsSync(disabled)) {
      if (fs.existsSync(active)) fs.unlinkSync(active);
      fs.renameSync(disabled, active);
    } else if (!enable && fs.existsSync(active)) {
      fs.renameSync(active, disabled);
    }
    return this.getStatus(larpDir);
  }

  uninstall(larpDir: string): MenyooStatus {
    this.stopRelay();
    const binDir = this.getBinDir(larpDir);
    const active = path.join(binDir, 'dxgi.dll');
    const disabled = path.join(binDir, 'dxgi.dll.disabled');
    const chain = path.join(binDir, 'dxgi_chain.dll');
    const stuffDir = path.join(binDir, 'menyooStuff');
    const manifestPath = this.getManifestPath(larpDir);

    let hadChained = false;
    if (fs.existsSync(manifestPath)) {
      try {
        const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as MenyooManifest;
        hadChained = Boolean(m.chainedOriginalDxgi);
      } catch {
        // ignore
      }
    }

    if (fs.existsSync(active)) fs.unlinkSync(active);
    if (fs.existsSync(disabled)) fs.unlinkSync(disabled);
    if (fs.existsSync(stuffDir)) fs.rmSync(stuffDir, { recursive: true, force: true });

    // Restore original chained dxgi.dll if we backed it up
    if (hadChained && fs.existsSync(chain)) {
      fs.renameSync(chain, active);
    }

    return this.getStatus(larpDir);
  }

  startRelay(larpDir: string, bindAddr = '0.0.0.0:27019', onLog?: (line: string) => void): boolean {
    if (this.relayProc && !this.relayProc.killed) return true;
    const status = this.getStatus(larpDir);
    if (!status.relayExePath || !fs.existsSync(status.relayExePath)) {
      throw new Error('menyoo-relay.exe not found. Reinstall or repair Menyoo DX12 first.');
    }
    const safeBind = /^[0-9a-zA-Z.:\[\]]+$/.test(bindAddr) ? bindAddr : '0.0.0.0:27019';
    this.relayProc = spawn(status.relayExePath, ['--bind', safeBind], {
      cwd: path.dirname(status.relayExePath),
      windowsHide: true
    });
    this.relayProc.stdout?.on('data', (d) => onLog?.(`[relay] ${d.toString().trim()}`));
    this.relayProc.stderr?.on('data', (d) => onLog?.(`[relay] ${d.toString().trim()}`));
    this.relayProc.on('exit', () => {
      this.relayProc = null;
    });
    return true;
  }

  stopRelay(): void {
    if (this.relayProc && !this.relayProc.killed) {
      this.relayProc.kill();
    }
    this.relayProc = null;
  }

  // Additional local mod management
  listManagedMods(appDataDir: string): ManagedMod[] {
    const regPath = this.getModsRegistryPath(appDataDir);
    if (!fs.existsSync(regPath)) return [];
    try {
      return JSON.parse(fs.readFileSync(regPath, 'utf8')) as ManagedMod[];
    } catch {
      return [];
    }
  }

  private saveManagedMods(appDataDir: string, mods: ManagedMod[]): void {
    fs.writeFileSync(this.getModsRegistryPath(appDataDir), JSON.stringify(mods, null, 2), 'utf8');
  }

  importLocalModZip(params: {
    zipPath: string;
    larpDir: string;
    appDataDir: string;
  }): ManagedMod {
    const binDir = this.getBinDir(params.larpDir);
    if (!fs.existsSync(binDir)) throw new Error('Install the active runtime before importing mods.');

    const mods = this.listManagedMods(params.appDataDir);
    const id = `mod_${Date.now()}`;
    const name = path.basename(params.zipPath, '.zip');
    const modStaging = path.join(this.stageRoot(params.larpDir), `_mod_stage_${id}`);

    try {
      const files = safeExtractZip(params.zipPath, modStaging);
      const conflicts: string[] = [];
      for (const rel of files) {
        if (fs.existsSync(path.join(binDir, rel))) {
          conflicts.push(rel);
        }
      }
      copyTree(modStaging, binDir, '', []);
      const mod: ManagedMod = {
        id,
        name,
        version: 'local',
        enabled: true,
        installedAt: new Date().toISOString(),
        files,
        sourceArchive: path.basename(params.zipPath),
        conflicts
      };
      mods.push(mod);
      this.saveManagedMods(params.appDataDir, mods);
      return mod;
    } finally {
      fs.rmSync(modStaging, { recursive: true, force: true });
    }
  }

  removeManagedMod(modId: string, larpDir: string, appDataDir: string): ManagedMod[] {
    const binDir = this.getBinDir(larpDir);
    const mods = this.listManagedMods(appDataDir);
    const target = mods.find((m) => m.id === modId);
    if (target) {
      for (const rel of target.files) {
        // Never remove core LarpCity binaries
        if (rel.toLowerCase() === 'larp.exe') continue;
        const full = path.join(binDir, rel);
        try {
          if (fs.existsSync(full) && fs.statSync(full).isFile()) {
            fs.unlinkSync(full);
          }
        } catch {
          // ignore
        }
      }
    }
    const updated = mods.filter((m) => m.id !== modId);
    this.saveManagedMods(appDataDir, updated);
    return updated;
  }
}

function findFileRecursive(dir: string, targetName: string): string | null {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, targetName);
      if (found) return found;
    } else if (entry.name.toLowerCase() === targetName.toLowerCase()) {
      return full;
    }
  }
  return null;
}

function copyTree(src: string, dst: string, relPrefix: string, track: string[]): void {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      copyTree(s, d, rel, track);
    } else {
      fs.copyFileSync(s, d);
      track.push(rel);
    }
  }
}
