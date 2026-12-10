import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { ConsolePreset, SaveBackupEntry, SaveEntry } from './types';
import { computeFileSha256, safeExtractZip } from './downloadManager';

/**
 * Discovers the active GTA VI save root under <larpDir>\data\<TitleID>\saves\...
 * Verified against real LarpCity layout: data\7952987A\saves\0009000000000001\00000000-0000-0000-0000-00007952987a\
 */
export function resolveActiveSaveRoot(larpDir: string, customSaveDir?: string): string {
  if (customSaveDir && fs.existsSync(customSaveDir)) {
    return customSaveDir;
  }
  if (!larpDir) return '';
  const dataDir = path.join(larpDir, 'data');
  if (!fs.existsSync(dataDir)) return dataDir;

  // Prefer GTA VI Title ID 7952987A if present, otherwise first title folder with a saves directory
  const preferred = path.join(dataDir, '7952987A', 'saves');
  if (fs.existsSync(preferred)) return preferred;

  try {
    for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(dataDir, entry.name, 'saves');
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // ignore
  }
  return preferred;
}

function getDirStats(dir: string): { fileCount: number; totalSizeBytes: number; latestMtimeMs: number } {
  let fileCount = 0;
  let totalSizeBytes = 0;
  let latestMtimeMs = 0;

  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const st = fs.statSync(full);
        fileCount++;
        totalSizeBytes += st.size;
        if (st.mtimeMs > latestMtimeMs) latestMtimeMs = st.mtimeMs;
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { fileCount, totalSizeBytes, latestMtimeMs };
}

/**
 * Scans the real Xbox Connected Storage containers inside the active save root.
 */
export function scanRealSaves(larpDir: string, customSaveDir?: string): {
  saveRoot: string;
  saves: SaveEntry[];
} {
  const saveRoot = resolveActiveSaveRoot(larpDir, customSaveDir);
  const saves: SaveEntry[] = [];
  if (!saveRoot || !fs.existsSync(saveRoot)) {
    return { saveRoot, saves };
  }

  // Expected hierarchy: <saveRoot>\<userId>\<scid>\<containerName>\v1\{0, 1, manifest}
  const titleId = path.basename(path.dirname(saveRoot)) || '7952987A';
  try {
    const users = fs.readdirSync(saveRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const userDir of users) {
      const userPath = path.join(saveRoot, userDir.name);
      const scids = fs.readdirSync(userPath, { withFileTypes: true }).filter((d) => d.isDirectory());
      for (const scidDir of scids) {
        const scidPath = path.join(userPath, scidDir.name);
        const containers = fs.readdirSync(scidPath, { withFileTypes: true }).filter((d) => d.isDirectory());
        for (const container of containers) {
          const fullPath = path.join(scidPath, container.name);
          const stats = getDirStats(fullPath);
          const versionDirs = fs
            .readdirSync(fullPath, { withFileTypes: true })
            .filter((d) => d.isDirectory() && /^v\d+$/i.test(d.name));
          const hasManifest = versionDirs.some((d) => fs.existsSync(path.join(fullPath, d.name, 'manifest')));
          const lower = container.name.toLowerCase();
          const sarcMatch = container.name.match(/^SARC(\d{4})(?:~|$)/i);
          const saveType: SaveEntry['saveType'] =
            sarcMatch || lower.startsWith('player')
              ? 'player-save'
              : lower.includes('settings') || lower.includes('profile')
                ? 'profile-settings'
                : 'other';

          const displayName = sarcMatch
            ? sarcMatch[1] === '0015'
              ? `Story Autosave (SARC0015 · ${versionDirs.length} rev)`
              : `Story Save Slot ${parseInt(sarcMatch[1], 10) + 1} (SARC${sarcMatch[1]} · ${versionDirs.length} rev)`
            : saveType === 'player-save'
              ? `Player Profile (${container.name.split('~')[1]?.slice(0, 8) || container.name})`
              : saveType === 'profile-settings'
                ? `Profile Settings (${container.name.split('~')[1]?.slice(0, 8) || container.name})`
                : container.name;

          saves.push({
            id: `${userDir.name}/${scidDir.name}/${container.name}`,
            containerName: container.name,
            displayName,
            saveType,
            titleId,
            userId: userDir.name,
            scid: scidDir.name,
            fullPath,
            fileCount: stats.fileCount,
            totalSizeBytes: stats.totalSizeBytes,
            lastModified: new Date(stats.latestMtimeMs || Date.now()).toISOString(),
            hasManifest,
            compatibilityStatus: hasManifest ? 'verified' : 'unverified'
          });
        }
      }
    }
  } catch {
    // ignore read errors
  }

  saves.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
  return { saveRoot, saves };
}

export async function createSaveBackup(params: {
  larpDir: string;
  customSaveDir?: string;
  backupDir: string;
  reason: string;
  runtimeVersion: string;
  consolePreset: ConsolePreset;
  retentionCount?: number;
  singleContainerPath?: string;
  customName?: string;
}): Promise<SaveBackupEntry> {
  const saveRoot = resolveActiveSaveRoot(params.larpDir, params.customSaveDir);
  const sourceDir = params.singleContainerPath || saveRoot;
  if (!sourceDir || !fs.existsSync(sourceDir)) {
    throw new Error('Active save directory does not exist yet — launch the game and save once first.');
  }

  fs.mkdirSync(params.backupDir, { recursive: true });
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const safeReason = params.reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  const name = params.customName || `save-backup_${stamp}_${safeReason}`;
  const zipPath = path.join(params.backupDir, `${name}.zip`);

  const zip = new AdmZip();
  const hashes: Record<string, string> = {};
  let fileCount = 0;

  const addRecursive = async (dir: string, relBase: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await addRecursive(full, rel);
      } else {
        const data = fs.readFileSync(full);
        zip.addFile(`saves/${rel}`, data);
        hashes[`saves/${rel}`] = await computeFileSha256(full);
        fileCount++;
      }
    }
  };

  await addRecursive(sourceDir, params.singleContainerPath ? path.basename(sourceDir) : '');

  const manifest = {
    createdAt: now.toISOString(),
    reason: params.reason,
    runtimeVersion: params.runtimeVersion,
    consolePreset: params.consolePreset,
    singleContainer: Boolean(params.singleContainerPath),
    fileCount,
    hashes
  };
  zip.addFile('backup-manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
  zip.writeZip(zipPath);

  // Apply backup retention policy
  const retention = params.retentionCount ?? 15;
  if (retention > 0) {
    const backups = listSaveBackups(params.backupDir);
    if (backups.length > retention) {
      for (const old of backups.slice(retention)) {
        try {
          fs.unlinkSync(old.zipPath);
        } catch {
          // ignore
        }
      }
    }
  }

  return {
    id: path.basename(zipPath, '.zip'),
    name,
    zipPath,
    createdAt: now.toISOString(),
    reason: params.reason,
    runtimeVersion: params.runtimeVersion,
    consolePreset: params.consolePreset,
    sizeBytes: fs.statSync(zipPath).size,
    fileCount
  };
}

export function listSaveBackups(backupDir: string): SaveBackupEntry[] {
  if (!backupDir || !fs.existsSync(backupDir)) return [];
  const entries: SaveBackupEntry[] = [];

  for (const file of fs.readdirSync(backupDir)) {
    if (!file.toLowerCase().endsWith('.zip')) continue;
    const zipPath = path.join(backupDir, file);
    try {
      const st = fs.statSync(zipPath);
      let meta = {
        createdAt: st.mtime.toISOString(),
        reason: 'manual',
        runtimeVersion: 'unknown',
        consolePreset: 'series-x' as ConsolePreset,
        fileCount: 0
      };
      try {
        const zip = new AdmZip(zipPath);
        const manifestEntry = zip.getEntry('backup-manifest.json');
        if (manifestEntry) {
          const parsed = JSON.parse(manifestEntry.getData().toString('utf8'));
          meta = { ...meta, ...parsed };
        }
      } catch {
        // fallback to file metadata
      }
      entries.push({
        id: path.basename(file, '.zip'),
        name: path.basename(file, '.zip'),
        zipPath,
        createdAt: meta.createdAt,
        reason: meta.reason,
        runtimeVersion: meta.runtimeVersion,
        consolePreset: meta.consolePreset,
        sizeBytes: st.size,
        fileCount: meta.fileCount
      });
    } catch {
      // ignore unreadable files
    }
  }

  entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return entries;
}

export async function restoreSaveBackup(params: {
  zipPath: string;
  larpDir: string;
  customSaveDir?: string;
  backupDir: string;
  runtimeVersion: string;
  consolePreset: ConsolePreset;
  gameRunning: boolean;
}): Promise<void> {
  if (params.gameRunning) {
    throw new Error('Cannot restore saves while the game is running. Close the game first.');
  }
  if (!fs.existsSync(params.zipPath)) {
    throw new Error(`Backup archive not found: ${params.zipPath}`);
  }

  const saveRoot = resolveActiveSaveRoot(params.larpDir, params.customSaveDir);
  // Safety backup before replacing active saves
  if (fs.existsSync(saveRoot) && fs.readdirSync(saveRoot).length > 0) {
    await createSaveBackup({
      larpDir: params.larpDir,
      customSaveDir: params.customSaveDir,
      backupDir: params.backupDir,
      reason: 'pre-restore-safety',
      runtimeVersion: params.runtimeVersion,
      consolePreset: params.consolePreset
    });
  }

  const stagingDir = path.join(params.backupDir, `_restore_stage_${Date.now()}`);
  try {
    safeExtractZip(params.zipPath, stagingDir);
    const extractedSaves = path.join(stagingDir, 'saves');
    const sourceToCopy = fs.existsSync(extractedSaves) ? extractedSaves : stagingDir;

    fs.mkdirSync(saveRoot, { recursive: true });
    copyDirRecursiveAtomic(sourceToCopy, saveRoot);
  } finally {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export async function importExternalSaves(params: {
  sourcePath: string;
  larpDir: string;
  customSaveDir?: string;
  backupDir: string;
  runtimeVersion: string;
  consolePreset: ConsolePreset;
  gameRunning: boolean;
}): Promise<{ importedFiles: number }> {
  if (params.gameRunning) {
    throw new Error('Cannot import saves while the game is running. Close the game first.');
  }
  if (!fs.existsSync(params.sourcePath)) {
    throw new Error(`Selected import path does not exist: ${params.sourcePath}`);
  }

  const saveRoot = resolveActiveSaveRoot(params.larpDir, params.customSaveDir);
  if (fs.existsSync(saveRoot) && fs.readdirSync(saveRoot).length > 0) {
    await createSaveBackup({
      larpDir: params.larpDir,
      customSaveDir: params.customSaveDir,
      backupDir: params.backupDir,
      reason: 'pre-import-safety',
      runtimeVersion: params.runtimeVersion,
      consolePreset: params.consolePreset
    });
  }

  fs.mkdirSync(saveRoot, { recursive: true });
  const st = fs.statSync(params.sourcePath);
  if (st.isFile() && params.sourcePath.toLowerCase().endsWith('.zip')) {
    const staging = path.join(params.backupDir, `_import_stage_${Date.now()}`);
    try {
      const files = safeExtractZip(params.sourcePath, staging);
      const innerSaves = path.join(staging, 'saves');
      const copyFrom = fs.existsSync(innerSaves) ? innerSaves : staging;
      copyDirRecursiveAtomic(copyFrom, saveRoot);
      return { importedFiles: files.length };
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }

  if (st.isDirectory()) {
    const count = copyDirRecursiveAtomic(params.sourcePath, saveRoot);
    return { importedFiles: count };
  }

  throw new Error('Please select a save folder or a .zip save archive.');
}

export function renameSaveBackup(zipPath: string, newName: string): string {
  const sanitized = newName.trim().replace(/[^a-zA-Z0-9 _.-]/g, '_');
  if (!sanitized) throw new Error('Backup name cannot be empty.');
  const dir = path.dirname(zipPath);
  const newPath = path.join(dir, sanitized.endsWith('.zip') ? sanitized : `${sanitized}.zip`);
  fs.renameSync(zipPath, newPath);
  return newPath;
}

export function deleteSaveContainer(containerPath: string, gameRunning: boolean): void {
  if (gameRunning) {
    throw new Error('Cannot delete active saves while the game is running.');
  }
  if (!fs.existsSync(containerPath)) return;
  fs.rmSync(containerPath, { recursive: true, force: true });
}

function copyDirRecursiveAtomic(src: string, dst: string): number {
  let count = 0;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'backup-manifest.json') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursiveAtomic(s, d);
    } else {
      const tmp = `${d}.lltmp`;
      fs.copyFileSync(s, tmp);
      fs.renameSync(tmp, d);
      count++;
    }
  }
  return count;
}
