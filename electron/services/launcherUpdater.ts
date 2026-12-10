import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { spawn } from 'child_process';
import {
  LauncherReleaseInfo,
  LauncherUpdateState,
  LauncherUpdaterStatus
} from './types';
import { DEFAULT_UPDATE_SERVER_URL, LAUNCHER_UPDATE_PUBLIC_KEY_PEM } from './updaterPublicKey';

export function parseSemver(raw: string): { major: number; minor: number; patch: number; pre: string } | null {
  const m = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] || '' };
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre, undefined, { numeric: true });
}

export function verifyReleaseSignature(rel: LauncherReleaseInfo): boolean {
  try {
    if (!rel?.signature || !rel?.sha256 || !rel?.version || !rel?.installerFileName) return false;
    const payload = JSON.stringify({
      app: rel.app || 'Light Launcher',
      version: rel.version,
      channel: rel.channel,
      sha256: rel.sha256.toLowerCase(),
      sizeBytes: Number(rel.sizeBytes || 0),
      installerFileName: rel.installerFileName
    });
    const sigBuf = Buffer.from(rel.signature, 'base64');
    return crypto.verify(null, Buffer.from(payload, 'utf8'), LAUNCHER_UPDATE_PUBLIC_KEY_PEM, sigBuf);
  } catch {
    return false;
  }
}

function normalizeServerUrl(raw?: string): string {
  const candidate = (raw || DEFAULT_UPDATE_SERVER_URL).trim().replace(/\/+$/, '');
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
      throw new Error('Production update server URL must use HTTPS.');
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return DEFAULT_UPDATE_SERVER_URL;
  }
}

function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

export function redactPrivateHost(text: string): string {
  return String(text || '')
    .replace(/https?:\/\/[a-z0-9.-]*hstgr\.cloud(?::\d+)?[^\s)"']*/gi, 'Official Update Service')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[redacted-host]');
}

export class LauncherUpdater {
  private state: LauncherUpdateState;
  private abortController: AbortController | null = null;
  private activeReq: http.ClientRequest | null = null;
  private onUpdate: (st: LauncherUpdateState) => void;
  private onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;

  constructor(
    currentVersion: string,
    opts: {
      serverUrl?: string;
      channel?: 'stable' | 'beta';
      onUpdate?: (st: LauncherUpdateState) => void;
      onLog?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
    } = {}
  ) {
    this.onUpdate = opts.onUpdate || (() => {});
    this.onLog = opts.onLog || (() => {});
    this.state = {
      status: 'idle',
      currentVersion,
      latestVersion: null,
      channel: opts.channel || 'stable',
      serverUrl: normalizeServerUrl(opts.serverUrl),
      serverOnline: null,
      lastCheckedAt: null,
      release: null,
      download: null,
      downloadedInstallerPath: null,
      error: null
    };
  }

  getState(): LauncherUpdateState {
    const safeRelease = this.state.release
      ? {
          ...this.state.release,
          installerUrl: redactPrivateHost(this.state.release.installerUrl)
        }
      : null;
    return {
      ...this.state,
      serverUrl: 'Official Light Launcher Update Service',
      release: safeRelease,
      download: this.state.download ? { ...this.state.download } : null
    };
  }

  private emit(patch: Partial<LauncherUpdateState>) {
    this.state = { ...this.state, ...patch };
    this.onUpdate(this.getState());
  }

  private async fetchFromVpsApi(
    serverUrl: string,
    channel: 'stable' | 'beta'
  ): Promise<LauncherReleaseInfo | 'up-to-date' | null> {
    const checkUrl = `${serverUrl}/api/v1/updates?current=${encodeURIComponent(
      this.state.currentVersion
    )}&channel=${encodeURIComponent(channel)}&os=win32&arch=x64`;
    const res = await fetch(checkUrl, {
      headers: { 'User-Agent': `Light-Launcher/${this.state.currentVersion}`, 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(5_000)
    });
    if (res.status === 204) return 'up-to-date';
    if (!res.ok) throw new Error(`Update server returned HTTP ${res.status}`);
    const rel = (await res.json()) as LauncherReleaseInfo;
    return rel?.version ? rel : 'up-to-date';
  }

  private async fetchFromGitHubApi(channel: 'stable' | 'beta'): Promise<LauncherReleaseInfo | null> {
    const apiUrl =
      channel === 'beta'
        ? 'https://api.github.com/repos/ogk4cblol/Light-Launcher/releases?per_page=5'
        : 'https://api.github.com/repos/ogk4cblol/Light-Launcher/releases/latest';
    const res = await fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Light-Launcher/${this.state.currentVersion}`,
        'Cache-Control': 'no-cache'
      },
      signal: AbortSignal.timeout(5_000)
    });
    if (!res.ok) return null;
    const raw = await res.json();
    const relObj = Array.isArray(raw) ? raw.find((r) => !r.draft) : raw;
    if (!relObj || !Array.isArray(relObj.assets)) return null;
    const manifestAsset = relObj.assets.find(
      (a: { name?: string; browser_download_url?: string }) =>
        String(a?.name || '').toLowerCase() === 'update-manifest.json'
    );
    if (!manifestAsset?.browser_download_url) return null;
    const mRes = await fetch(manifestAsset.browser_download_url, {
      headers: { 'User-Agent': `Light-Launcher/${this.state.currentVersion}`, 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(5_000)
    });
    if (!mRes.ok) return null;
    const manifest = (await mRes.json()) as LauncherReleaseInfo;
    if (!manifest?.version) return null;
    if (!manifest.installerUrl) {
      const setupAsset = relObj.assets.find((a: { name?: string }) =>
        String(a?.name || '').toLowerCase() === String(manifest.installerFileName || '').toLowerCase()
      );
      if (setupAsset?.browser_download_url) manifest.installerUrl = setupAsset.browser_download_url;
    }
    return manifest;
  }

  async checkForUpdates(opts: {
    serverUrl?: string;
    channel?: 'stable' | 'beta';
    skippedVersions?: string[];
  } = {}): Promise<LauncherUpdateState> {
    if (this.state.status === 'downloading' || this.state.status === 'verifying' || this.state.status === 'installing') {
      return this.getState();
    }

    const serverUrl = normalizeServerUrl(opts.serverUrl || this.state.serverUrl);
    const channel: 'stable' | 'beta' = opts.channel || this.state.channel || 'stable';
    this.emit({ status: 'checking', serverUrl, channel, error: null });

    try {
      // Check VPS API and GitHub Releases API in parallel for near-instant update detection
      const isCustomTestServer =
        serverUrl.startsWith('http://127.0.0.1') || serverUrl.startsWith('http://localhost');

      const [vpsResult, ghResult] = await Promise.allSettled([
        this.fetchFromVpsApi(serverUrl, channel),
        isCustomTestServer ? Promise.resolve(null) : this.fetchFromGitHubApi(channel)
      ]);

      const now = new Date().toISOString();
      const candidates: LauncherReleaseInfo[] = [];

      if (vpsResult.status === 'fulfilled' && vpsResult.value && vpsResult.value !== 'up-to-date') {
        candidates.push(vpsResult.value);
      }
      if (ghResult.status === 'fulfilled' && ghResult.value) {
        candidates.push(ghResult.value);
      }

      if (candidates.length === 0) {
        if (vpsResult.status === 'fulfilled' || ghResult.status === 'fulfilled') {
          this.onLog(`Light Launcher v${this.state.currentVersion} is up to date (${channel}).`);
          this.emit({
            status: 'up-to-date',
            serverOnline: true,
            lastCheckedAt: now,
            latestVersion: this.state.currentVersion,
            release: null,
            error: null
          });
          return this.getState();
        }
        throw vpsResult.status === 'rejected' ? vpsResult.reason : new Error('Update check failed');
      }

      // Pick the highest semver candidate that is newer than currentVersion
      candidates.sort((a, b) => compareSemver(b.version, a.version));
      const newer = candidates.filter((c) => compareSemver(c.version, this.state.currentVersion) > 0);
      if (newer.length === 0) {
        this.emit({
          status: 'up-to-date',
          serverOnline: true,
          lastCheckedAt: now,
          latestVersion: candidates[0].version || this.state.currentVersion,
          release: null,
          error: null
        });
        return this.getState();
      }

      // Mandatory cryptographic Ed25519 signature check before trusting any release
      const rel = newer.find((c) => verifyReleaseSignature(c));
      if (!rel) {
        const msg = `Rejected release v${newer[0].version}: invalid Ed25519 update signature.`;
        this.onLog(msg, 'error');
        this.emit({
          status: 'failed',
          serverOnline: true,
          lastCheckedAt: now,
          error: msg
        });
        return this.getState();
      }

      const isRequired = Boolean(rel.required) || /\[required\]|required update/i.test(rel.releaseNotes || '');
      const isSkipped = !isRequired && Array.isArray(opts.skippedVersions) && opts.skippedVersions.includes(rel.version);
      this.onLog(`Verified Light Launcher update v${rel.version} (${rel.channel}${isRequired ? ', required' : ''}) available.`);
      this.emit({
        status: isSkipped ? 'up-to-date' : 'update-available',
        serverOnline: true,
        lastCheckedAt: now,
        latestVersion: rel.version,
        release: { ...rel, required: isRequired },
        error: null
      });
      return this.getState();
    } catch (e) {
      const msg = redactPrivateHost(e instanceof Error ? e.message : String(e));
      const offline = /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network|abort/i.test(msg);
      this.onLog(`Update check failed: ${msg}`, 'warn');
      this.emit({
        status: offline ? 'offline' : 'failed',
        serverOnline: false,
        lastCheckedAt: new Date().toISOString(),
        error: offline ? 'Update service is currently unreachable. Your local app remains unaffected.' : msg
      });
      return this.getState();
    }
  }

  cancelDownload(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.activeReq) {
      this.activeReq.destroy();
      this.activeReq = null;
    }
    if (this.state.status === 'downloading') {
      this.emit({
        status: this.state.release ? 'update-available' : 'idle',
        download: null,
        error: 'Download cancelled by user.'
      });
    }
  }

  private downloadFileWithRedirects(
    urlStr: string,
    destPartPath: string,
    expectedSize: number,
    redirectsLeft = 5
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.abortController?.signal.aborted) {
        return reject(new Error('CANCELLED'));
      }
      const u = new URL(urlStr);
      if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
        return reject(new Error('Refusing non-HTTPS update artifact download.'));
      }
      const mod = u.protocol === 'https:' ? https : http;
      const req = mod.get(
        urlStr,
        {
          headers: { 'User-Agent': `Light-Launcher/${this.state.currentVersion}` },
          timeout: 30_000
        },
        (res) => {
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, urlStr).toString();
            this.downloadFileWithRedirects(nextUrl, destPartPath, expectedSize, redirectsLeft - 1)
              .then(resolve)
              .catch(reject);
            return;
          }

          if (res.statusCode !== 200) {
            res.resume();
            return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
          }

          const totalBytes = Number(res.headers['content-length'] || expectedSize || 0);
          let downloadedBytes = 0;
          const startedAt = Date.now();
          let lastEmit = 0;

          const out = fs.createWriteStream(destPartPath);

          res.on('data', (chunk: Buffer) => {
            if (this.abortController?.signal.aborted) {
              req.destroy();
              out.destroy();
              return;
            }
            downloadedBytes += chunk.length;
            const now = Date.now();
            if (now - lastEmit >= 120 || downloadedBytes === totalBytes) {
              lastEmit = now;
              const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
              const speedBytesPerSec = Math.round(downloadedBytes / elapsedSec);
              const remainingBytes = Math.max(0, totalBytes - downloadedBytes);
              const etaSeconds = speedBytesPerSec > 0 ? Math.ceil(remainingBytes / speedBytesPerSec) : null;
              const percent = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0;

              this.emit({
                status: 'downloading',
                download: {
                  percent,
                  downloadedBytes,
                  totalBytes,
                  remainingBytes,
                  speedBytesPerSec,
                  etaSeconds,
                  stage: 'Downloading signed installer...',
                  verified: false
                }
              });
            }
          });

          res.pipe(out);
          out.on('finish', () => out.close(() => resolve()));
          out.on('error', (err) => reject(err));
          res.on('error', (err) => reject(err));
        }
      );

      this.activeReq = req;
      req.on('timeout', () => {
        req.destroy(new Error('Update download timed out.'));
      });
      req.on('error', (err) => reject(err));
    });
  }

  async downloadUpdate(downloadCacheDir: string): Promise<LauncherUpdateState> {
    const rel = this.state.release;
    if (!rel) {
      throw new Error('No update is currently available to download.');
    }
    if (!verifyReleaseSignature(rel)) {
      throw new Error('Release metadata signature verification failed.');
    }

    fs.mkdirSync(downloadCacheDir, { recursive: true });
    const safeName = path.basename(rel.installerFileName || `Light Launcher Setup ${rel.version}.exe`);
    const finalPath = path.join(downloadCacheDir, safeName);
    const partPath = `${finalPath}.part`;

    // Disk space sanity check (require at least 2.5x installer size free)
    try {
      const statfs = fs.statfsSync(downloadCacheDir);
      const freeBytes = Number(statfs.bavail) * Number(statfs.bsize);
      const needed = Math.max(250 * 1024 * 1024, (rel.sizeBytes || 0) * 2.5);
      if (freeBytes < needed) {
        throw new Error(
          `Insufficient disk space for update (${Math.round(freeBytes / 1048576)} MB free, need at least ${Math.round(needed / 1048576)} MB).`
        );
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Insufficient disk space')) throw e;
    }

    // Reuse already-downloaded & verified installer if present
    if (fs.existsSync(finalPath)) {
      const existingSha = await sha256File(finalPath);
      if (existingSha === rel.sha256.toLowerCase()) {
        this.emit({
          status: 'ready-to-install',
          downloadedInstallerPath: finalPath,
          download: {
            percent: 100,
            downloadedBytes: rel.sizeBytes,
            totalBytes: rel.sizeBytes,
            remainingBytes: 0,
            speedBytesPerSec: 0,
            etaSeconds: 0,
            stage: 'Verified (SHA-256 + Ed25519)',
            verified: true
          },
          error: null
        });
        return this.getState();
      }
      fs.unlinkSync(finalPath);
    }

    this.abortController = new AbortController();
    this.emit({
      status: 'downloading',
      error: null,
      download: {
        percent: 0,
        downloadedBytes: 0,
        totalBytes: rel.sizeBytes || 0,
        remainingBytes: rel.sizeBytes || 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        stage: 'Connecting to release server...',
        verified: false
      }
    });

    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        await this.downloadFileWithRedirects(rel.installerUrl, partPath, rel.sizeBytes);
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        if (this.abortController?.signal.aborted) break;
        this.onLog(`Update download attempt ${attempt} failed: ${redactPrivateHost(String(e))}`, 'warn');
        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    this.activeReq = null;

    if (this.abortController?.signal.aborted) {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      return this.getState();
    }

    if (lastErr) {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      const msg = redactPrivateHost(lastErr instanceof Error ? lastErr.message : String(lastErr));
      this.emit({ status: 'failed', download: null, error: `Download failed: ${msg}` });
      return this.getState();
    }

    // Cryptographic verification phase
    this.emit({
      status: 'verifying',
      download: {
        ...(this.state.download || {
          percent: 100,
          downloadedBytes: rel.sizeBytes,
          totalBytes: rel.sizeBytes,
          remainingBytes: 0,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          verified: false
        }),
        stage: 'Verifying SHA-256 & Ed25519 signature...'
      }
    });

    const actualSha = await sha256File(partPath);
    if (actualSha !== rel.sha256.toLowerCase() || !verifyReleaseSignature(rel)) {
      fs.unlinkSync(partPath);
      const msg = 'Security check failed: downloaded installer checksum or Ed25519 signature did not match.';
      this.onLog(msg, 'error');
      this.emit({ status: 'failed', download: null, error: msg });
      return this.getState();
    }

    fs.renameSync(partPath, finalPath);
    this.onLog(`Downloaded & cryptographically verified Light Launcher v${rel.version}.`);
    this.emit({
      status: 'ready-to-install',
      downloadedInstallerPath: finalPath,
      download: {
        percent: 100,
        downloadedBytes: rel.sizeBytes,
        totalBytes: rel.sizeBytes,
        remainingBytes: 0,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        stage: 'Verified (SHA-256 + Ed25519) — Ready to install',
        verified: true
      },
      error: null
    });
    return this.getState();
  }

  async installDownloadedUpdate(opts: {
    gameRunning: boolean;
    saveEditorModified: boolean;
    force?: boolean;
    onBeforeQuit: () => void;
  }): Promise<LauncherUpdaterStatus> {
    if (opts.gameRunning) {
      throw new Error('Close GTA VI before installing a launcher update.');
    }
    if (opts.saveEditorModified && !opts.force) {
      throw new Error('You have unsaved changes in Save Editor. Apply or close them before installing the update.');
    }
    const installerPath = this.state.downloadedInstallerPath;
    const rel = this.state.release;
    if (!installerPath || !rel || !fs.existsSync(installerPath)) {
      throw new Error('No verified update installer is ready yet. Download the update first.');
    }

    // Re-verify right before executing
    const sha = await sha256File(installerPath);
    if (sha !== rel.sha256.toLowerCase() || !verifyReleaseSignature(rel)) {
      throw new Error('Installer integrity check failed right before launch.');
    }

    this.emit({ status: 'installing', error: null });
    this.onLog(`Launching verified Light Launcher v${rel.version} installer...`);

    const child = spawn(installerPath, ['/NOUPDATECHECK', '--updated'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();

    this.emit({ status: 'restarting' });
    setTimeout(() => opts.onBeforeQuit(), 450);
    return 'restarting';
  }
}
