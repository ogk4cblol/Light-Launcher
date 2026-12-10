import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import { DownloadTask } from './types';
import { getDiskFreeBytes } from './hardware';

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'codeload.github.com',
  'git.gtahub.st',
  'lucia.best'
]);

export function validateDownloadUrl(rawUrl: string, isTrustedRedirect = false): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid download URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS download URL: ${rawUrl}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error(`Blocked local/private download host: ${parsed.hostname}`);
  }
  if (!isTrustedRedirect && !ALLOWED_DOWNLOAD_HOSTS.has(host)) {
    throw new Error(`Blocked untrusted download host: ${parsed.hostname}`);
  }
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

/**
 * Safely extracts a ZIP archive with strict path traversal prevention
 * and optional top-level single-folder unwrapping (e.g. Larp/bin/... -> bin/...).
 */
export function safeExtractZip(
  zipPath: string,
  destDir: string,
  options?: {
    unwrapSingleTopDir?: string[];
    onProgress?: (percent: number, currentEntry: string) => void;
  }
): string[] {
  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries();
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  // Detect if all entries live under a single wrapper directory matching unwrapSingleTopDir (or single root)
  let stripPrefix = '';
  const nonEmptyEntries = entries.filter((e) => !e.isDirectory && e.entryName.trim().length > 0);
  if (nonEmptyEntries.length > 0) {
    const firstSegments = new Set(
      nonEmptyEntries.map((e) => e.entryName.replace(/\\/g, '/').split('/')[0])
    );
    if (firstSegments.size === 1) {
      const onlyRoot = Array.from(firstSegments)[0];
      const hasNested = nonEmptyEntries.every((e) => e.entryName.replace(/\\/g, '/').includes('/'));
      if (
        hasNested &&
        (!options?.unwrapSingleTopDir ||
          options.unwrapSingleTopDir.some((d) => d.toLowerCase() === onlyRoot.toLowerCase()))
      ) {
        stripPrefix = `${onlyRoot}/`;
      }
    }
  }

  const extractedFiles: string[] = [];
  const total = Math.max(1, nonEmptyEntries.length);

  for (let i = 0; i < nonEmptyEntries.length; i++) {
    const entry = nonEmptyEntries[i];
    const rawRel = entry.entryName.replace(/\\/g, '/');
    // Security: block path traversal and drive letters BEFORE any prefix stripping
    if (
      rawRel.split('/').includes('..') ||
      rawRel.startsWith('/') ||
      /^[A-Za-z]:/.test(rawRel) ||
      rawRel.includes('\0')
    ) {
      throw new Error(`Blocked unsafe archive entry path: ${entry.entryName}`);
    }

    let rel = rawRel.replace(/^\/+/, '');
    if (stripPrefix && rel.startsWith(stripPrefix)) {
      rel = rel.slice(stripPrefix.length);
    }
    if (!rel) continue;

    const targetPath = path.resolve(resolvedDest, rel);
    const relativeCheck = path.relative(resolvedDest, targetPath);
    if (relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) {
      throw new Error(`Archive path traversal detected: ${entry.entryName}`);
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const data = entry.getData();
    const tmpPath = `${targetPath}.lltmp`;
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, targetPath);
    extractedFiles.push(rel);

    if (options?.onProgress && (i % 10 === 0 || i === nonEmptyEntries.length - 1)) {
      options.onProgress(Math.round(((i + 1) / total) * 100), rel);
    }
  }

  return extractedFiles;
}

export class DownloadManager {
  private tasks = new Map<string, DownloadTask>();
  private controllers = new Map<string, { req?: http.ClientRequest; paused: boolean; cancelled: boolean }>();
  private onUpdate: (tasks: DownloadTask[]) => void;

  constructor(onUpdate: (tasks: DownloadTask[]) => void) {
    this.onUpdate = onUpdate;
  }

  getTasks(): DownloadTask[] {
    return Array.from(this.tasks.values());
  }

  private emit(): void {
    this.onUpdate(this.getTasks());
  }

  pauseTask(id: string): void {
    const ctrl = this.controllers.get(id);
    const task = this.tasks.get(id);
    if (ctrl && task && task.status === 'downloading') {
      ctrl.paused = true;
      ctrl.req?.destroy();
      task.status = 'paused';
      task.speedBytesPerSec = 0;
      task.etaSeconds = null;
      this.emit();
    }
  }

  cancelTask(id: string): void {
    const ctrl = this.controllers.get(id);
    const task = this.tasks.get(id);
    if (ctrl) {
      ctrl.cancelled = true;
      ctrl.req?.destroy();
    }
    if (task) {
      task.status = 'cancelled';
      task.speedBytesPerSec = 0;
      task.etaSeconds = null;
      this.emit();
    }
  }

  async resumeTask(id: string): Promise<string> {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`Download task not found: ${id}`);
    return this.downloadFile({
      id: task.id,
      label: task.label,
      url: task.url,
      destPath: task.destPath,
      expectedSha256: task.expectedSha256
    });
  }

  clearCompleted(): void {
    for (const [id, task] of this.tasks.entries()) {
      if (task.status === 'completed' || task.status === 'cancelled' || task.status === 'failed') {
        this.tasks.delete(id);
      }
    }
    this.emit();
  }

  async downloadFile(params: {
    id?: string;
    label: string;
    url: string;
    destPath: string;
    expectedSha256?: string | null;
    expectedSizeBytes?: number;
    maxRetries?: number;
  }): Promise<string> {
    validateDownloadUrl(params.url);

    const id = params.id || `dl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const partPath = `${params.destPath}.part`;
    fs.mkdirSync(path.dirname(params.destPath), { recursive: true });

    // Disk space pre-check (require at least expectedSize * 2 + 100MB for extraction headroom)
    if (params.expectedSizeBytes && params.expectedSizeBytes > 0) {
      const freeBytes = await getDiskFreeBytes(params.destPath);
      const needed = params.expectedSizeBytes * 2 + 100 * 1024 * 1024;
      if (freeBytes > 0 && freeBytes < needed) {
        const needGB = (needed / 1073741824).toFixed(2);
        const freeGB = (freeBytes / 1073741824).toFixed(2);
        throw new Error(`Insufficient disk space: need ~${needGB} GB free, only ${freeGB} GB available.`);
      }
    }

    const existingSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
    const task: DownloadTask = {
      id,
      label: params.label,
      fileName: path.basename(params.destPath),
      url: params.url,
      destPath: params.destPath,
      status: 'downloading',
      downloadedBytes: existingSize,
      totalBytes: params.expectedSizeBytes || 0,
      percent: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      expectedSha256: params.expectedSha256 || null
    };
    this.tasks.set(id, task);
    this.emit();

    const maxRetries = params.maxRetries ?? 3;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const ctrl = { paused: false, cancelled: false } as {
        req?: http.ClientRequest;
        paused: boolean;
        cancelled: boolean;
      };
      this.controllers.set(id, ctrl);

      try {
        await this.performStreamDownload(task, partPath, ctrl);

        if (ctrl.paused) {
          throw new Error('Download paused by user.');
        }
        if (ctrl.cancelled) {
          try {
            if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
          } catch {
            // ignore
          }
          throw new Error('Download cancelled by user.');
        }

        // Verify SHA-256 if published
        if (task.expectedSha256) {
          task.status = 'verifying';
          this.emit();
          const actual = await computeFileSha256(partPath);
          if (actual !== task.expectedSha256.toLowerCase()) {
            fs.unlinkSync(partPath);
            throw new Error(
              `SHA-256 checksum mismatch for ${task.fileName} (expected ${task.expectedSha256.slice(0, 12)}..., got ${actual.slice(0, 12)}...).`
            );
          }
        }

        if (fs.existsSync(params.destPath)) {
          fs.unlinkSync(params.destPath);
        }
        fs.renameSync(partPath, params.destPath);

        task.status = 'completed';
        task.percent = 100;
        task.speedBytesPerSec = 0;
        task.etaSeconds = 0;
        this.emit();
        return params.destPath;
      } catch (err) {
        if (ctrl.paused || ctrl.cancelled) {
          throw err;
        }
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, attempt * 1500));
        }
      }
    }

    task.status = 'failed';
    task.error = lastError?.message || 'Download failed';
    task.speedBytesPerSec = 0;
    task.etaSeconds = null;
    this.emit();
    throw lastError || new Error('Download failed');
  }

  private performStreamDownload(
    task: DownloadTask,
    partPath: string,
    ctrl: { req?: http.ClientRequest; paused: boolean; cancelled: boolean },
    redirectUrl?: string,
    redirectDepth = 0
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (redirectDepth > 6) {
        reject(new Error('Too many HTTP redirects.'));
        return;
      }
      const targetUrl = redirectUrl || task.url;
      validateDownloadUrl(targetUrl, redirectDepth > 0);

      const resumeOffset = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
      const headers: Record<string, string> = {
        'User-Agent': 'Light-Launcher/1.0.0'
      };
      if (resumeOffset > 0) {
        headers.Range = `bytes=${resumeOffset}-`;
      }

      const req = https.get(targetUrl, { headers }, (res) => {
        if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          this.performStreamDownload(task, partPath, ctrl, res.headers.location, redirectDepth + 1)
            .then(resolve)
            .catch(reject);
          return;
        }

        if (!res.statusCode || (res.statusCode !== 200 && res.statusCode !== 206)) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode || 'error'} downloading ${task.fileName}`));
          return;
        }

        const isPartial = res.statusCode === 206;
        const contentLen = Number(res.headers['content-length'] || 0);
        const startBytes = isPartial ? resumeOffset : 0;
        task.downloadedBytes = startBytes;
        if (contentLen > 0) {
          task.totalBytes = startBytes + contentLen;
        }

        const fileStream = fs.createWriteStream(partPath, { flags: isPartial ? 'a' : 'w' });
        let lastTick = Date.now();
        let bytesSinceTick = 0;

        res.on('data', (chunk: Buffer) => {
          task.downloadedBytes += chunk.length;
          bytesSinceTick += chunk.length;
          const now = Date.now();
          if (now - lastTick >= 250) {
            const elapsedSec = (now - lastTick) / 1000;
            task.speedBytesPerSec = Math.round(bytesSinceTick / elapsedSec);
            if (task.totalBytes > 0) {
              task.percent = Math.min(99, Math.round((task.downloadedBytes / task.totalBytes) * 100));
              const remaining = Math.max(0, task.totalBytes - task.downloadedBytes);
              task.etaSeconds = task.speedBytesPerSec > 0 ? Math.round(remaining / task.speedBytesPerSec) : null;
            }
            lastTick = now;
            bytesSinceTick = 0;
            this.emit();
          }
        });

        res.pipe(fileStream);

        fileStream.on('finish', () => {
          fileStream.close(() => resolve());
        });
        fileStream.on('error', (e) => reject(e));
        res.on('error', (e) => reject(e));
      });

      ctrl.req = req;
      req.on('error', (err) => {
        if (ctrl.paused || ctrl.cancelled) {
          resolve();
        } else {
          reject(err);
        }
      });
    });
  }
}
