import fs from 'fs';
import path from 'path';
import os from 'os';
import AdmZip from 'adm-zip';
import { DiscoveredSaveSlot, SavePlatformId, SaveSourceInfo } from './types';
import { detectLarpInstallations, validateLarpInstallation } from './larpManager';
import { formatReadableSaveTitle, parseAsavHeaderFile } from './asavParser';

function readMagicHead(filePath: string, bytes = 32): Buffer {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(bytes);
      const read = fs.readSync(fd, buf, 0, bytes, 0);
      return buf.subarray(0, read);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return Buffer.alloc(0);
  }
}

export function sniffSaveFileFormat(filePath: string): {
  platform: SavePlatformId;
  editable: boolean;
  compatibilityNote: string;
} {
  const base = path.basename(filePath).toLowerCase();
  const head = readMagicHead(filePath, 32);
  if (head.length === 0) {
    return {
      platform: 'unknown',
      editable: false,
      compatibilityNote: 'Empty or unreadable file — editing disabled.'
    };
  }

  const ascii4 = head.subarray(0, 4).toString('latin1');
  const ascii8 = head.subarray(0, 8).toString('latin1');

  if (ascii4 === 'ASAV' || ascii4 === 'VASA') {
    const ver = head.length >= 8 ? head.readUInt32LE(4) : 0;
    if (ver === 2) {
      return {
        platform: 'xbox',
        editable: true,
        compatibilityNote: 'ASAV v2 (Xbox Series / PC Port) — full editing & ASAV v2 re-signing supported.'
      };
    }
    if (ver === 1) {
      return {
        platform: 'ps5',
        editable: true,
        compatibilityNote: 'ASAV v1 (PlayStation 5) — editing & PS5 export supported.'
      };
    }
  }

  if (base === 'chives.dat' || ascii8.includes('SLYR') || head.includes(Buffer.from('ASAV'))) {
    return {
      platform: 'ps5',
      editable: true,
      compatibilityNote: 'PlayStation 5 save container — editing & PS5 export supported.'
    };
  }

  const trimmed = head.toString('utf8').trimStart();
  if (trimmed.startsWith('{') || ascii4 === 'JSAV' || base === 'memory.dat') {
    return {
      platform: 'jsav',
      editable: true,
      compatibilityNote: 'Decrypted JSAV save — full editing and cross-platform export supported.'
    };
  }

  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05)) {
    return {
      platform: 'pcport',
      editable: true,
      compatibilityNote: 'Save archive (.zip) — Save Editor will inspect platform and slots on import.'
    };
  }

  return {
    platform: 'unknown',
    editable: false,
    compatibilityNote: 'Unrecognized save format — editing disabled to prevent file corruption.'
  };
}

function getDirStats(dir: string): { fileCount: number; sizeBytes: number; latestMtimeMs: number } {
  let fileCount = 0;
  let sizeBytes = 0;
  let latestMtimeMs = 0;

  const walk = (d: string) => {
    try {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else {
          const st = fs.statSync(full);
          fileCount++;
          sizeBytes += st.size;
          if (st.mtimeMs > latestMtimeMs) latestMtimeMs = st.mtimeMs;
        }
      }
    } catch {
      // ignore permission errors
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { fileCount, sizeBytes, latestMtimeMs };
}

function buildSlotFromAsavFile(params: {
  id: string;
  slotCode: string;
  containerName: string;
  dataFilePath: string;
  slotFilePath: string;
  containerDir?: string;
  versionFolder: string | null;
  fileCount: number;
  sizeBytes: number;
  mtimeMs: number;
  hasManifest: boolean;
  platform: SavePlatformId;
  editable: boolean;
  compatibilityNote: string;
}): DiscoveredSaveSlot | null {
  const parsed = parseAsavHeaderFile(params.dataFilePath);

  // Skip non-story ASAV files (kind 2 = SettingsProfileSettings, kind 3 = Player)
  if (parsed && parsed.kind !== 1) return null;

  const slotNumMatch = params.slotCode.match(/^SARC(\d{4})$/i);
  const parsedIdx = parsed ? parsed.slotIndex : slotNumMatch ? parseInt(slotNumMatch[1], 10) : 0;
  const isAutosave = parsed ? parsed.isAutosave : params.slotCode.toUpperCase() === 'SARC0015';
  const fallbackName = isAutosave
    ? 'Autosave'
    : slotNumMatch
      ? `Manual Save ${parsedIdx + 1}`
      : params.containerName;
  const missionName = parsed?.missionName || fallbackName;
  const completionPercent = parsed?.completionPercent ?? null;
  const savedAt = parsed?.savedAt || new Date(params.mtimeMs || Date.now()).toISOString();
  const displayName = formatReadableSaveTitle({
    missionName,
    isAutosave,
    completionPercent,
    fallback: fallbackName
  });

  return {
    id: params.id,
    slot: parsed?.slotName || params.slotCode,
    containerName: params.containerName,
    displayName,
    missionName,
    isAutosave,
    completionPercent,
    slotIndex: parsedIdx,
    savedAt,
    asavVersion: parsed?.version ?? null,
    checksumOk: parsed?.checksumOk ?? null,
    filePath: params.slotFilePath,
    containerDir: params.containerDir,
    versionFolder: params.versionFolder,
    fileCount: params.fileCount,
    sizeBytes: params.sizeBytes,
    lastModified: savedAt,
    hasManifest: params.hasManifest,
    platform: params.platform,
    editable: params.editable,
    compatibilityNote: params.compatibilityNote
  };
}

/**
 * Deeply scans a PC Port save directory (up to 5 levels deep) for ALL story save containers
 * (SARC0000-SARC0015 XGameSave containers AND any flat ASAV story save files).
 */
export function scanPcPortContainers(rootDir: string): DiscoveredSaveSlot[] {
  const slots: DiscoveredSaveSlot[] = [];
  if (!rootDir || !fs.existsSync(rootDir)) return slots;

  const seenPaths = new Set<string>();

  const inspectContainer = (containerDir: string, containerName: string, idPrefix: string) => {
    const absKey = path.resolve(containerDir).toLowerCase();
    if (seenPaths.has(absKey)) return;
    seenPaths.add(absKey);

    const sarcMatch = containerName.match(/^(SARC\d{4})(?:~|,|$)/i);
    if (!sarcMatch) return;

    const slotCode = sarcMatch[1].toUpperCase();
    let versionDirs: fs.Dirent[] = [];
    try {
      versionDirs = fs
        .readdirSync(containerDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^v\d+$/i.test(d.name))
        .sort((a, b) => (parseInt(b.name.slice(1), 10) || 0) - (parseInt(a.name.slice(1), 10) || 0));
    } catch {
      return;
    }

    const latestVer = versionDirs[0]?.name || null;
    const latestDir = latestVer ? path.join(containerDir, latestVer) : containerDir;
    const hasManifest = Boolean(latestVer && fs.existsSync(path.join(latestDir, 'manifest')));

    // Locate the ASAV data blob inside the container (blob "0" in XGameSave, or "Save Game Data")
    let dataBlobPath = '';
    for (const candidate of ['0', 'Save Game Data', slotCode]) {
      const p = path.join(latestDir, candidate);
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        dataBlobPath = p;
        break;
      }
    }

    const stats = getDirStats(containerDir);
    let editable = Boolean(dataBlobPath) && (hasManifest || !latestVer);
    let compatibilityNote = editable
      ? 'PC Port ASAV v2 container — full read, edit, re-sign, and direct apply supported.'
      : 'Incomplete XGameSave container (missing manifest or data blob) — editing disabled.';

    if (editable && dataBlobPath) {
      const head = readMagicHead(dataBlobPath, 16);
      const magic = head.subarray(0, 4).toString('latin1');
      if (magic !== 'ASAV' && magic !== 'VASA') {
        editable = false;
        compatibilityNote = 'Container data blob is not a valid ASAV save header — editing disabled.';
      }
    }

    const slot = buildSlotFromAsavFile({
      id: `${idPrefix}/${containerName}`,
      slotCode,
      containerName,
      dataFilePath: dataBlobPath || path.join(latestDir, '0'),
      slotFilePath: latestDir,
      containerDir,
      versionFolder: latestVer,
      fileCount: stats.fileCount,
      sizeBytes: stats.sizeBytes,
      mtimeMs: stats.latestMtimeMs,
      hasManifest,
      platform: 'pcport',
      editable,
      compatibilityNote
    });

    if (slot) slots.push(slot);
  };

  const walk = (dir: string, depth: number, relPrefix: string) => {
    if (depth > 5) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (/^SARC\d{4}(?:~|,|$)/i.test(entry.name)) {
          inspectContainer(full, entry.name, relPrefix || 'direct');
          continue;
        }
        // Skip non-story container dirs immediately for speed
        if (/^(Player|SettingsProfileSettings)(?:~|$)/i.test(entry.name)) continue;
        walk(full, depth + 1, relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
      } else if (entry.isFile() && /^SARC\d{4}/i.test(entry.name)) {
        const absKey = path.resolve(full).toLowerCase();
        if (seenPaths.has(absKey)) continue;
        seenPaths.add(absKey);
        const st = fs.statSync(full);
        const sniff = sniffSaveFileFormat(full);
        const sarcMatch = entry.name.match(/^(SARC\d{4})/i);
        const slot = buildSlotFromAsavFile({
          id: `${relPrefix || 'file'}/${entry.name}`,
          slotCode: sarcMatch ? sarcMatch[1].toUpperCase() : entry.name,
          containerName: entry.name,
          dataFilePath: full,
          slotFilePath: full,
          versionFolder: null,
          fileCount: 1,
          sizeBytes: st.size,
          mtimeMs: st.mtimeMs,
          hasManifest: false,
          platform: sniff.platform === 'xbox' ? 'pcport' : sniff.platform,
          editable: sniff.editable,
          compatibilityNote: sniff.compatibilityNote
        });
        if (slot) slots.push(slot);
      }
    }
  };

  walk(rootDir, 0, '');
  slots.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
  return slots;
}

function scanCustomDirectorySlots(dir: string): {
  platform: SavePlatformId;
  platformLabel: string;
  editable: boolean;
  directApplySupported: boolean;
  compatibilityNote: string;
  slots: DiscoveredSaveSlot[];
} {
  const nestedSaves = path.join(dir, '7952987A', 'saves');
  const effectiveRoot = fs.existsSync(nestedSaves) ? nestedSaves : dir;
  const pcSlots = scanPcPortContainers(effectiveRoot);
  if (pcSlots.length > 0 && pcSlots.some((s) => s.hasManifest)) {
    return {
      platform: 'pcport',
      platformLabel: 'PC Port (ASAV v2)',
      editable: pcSlots.some((s) => s.editable),
      directApplySupported: true,
      compatibilityNote: 'Standard PC Port XGameSave directory — full edit, re-sign, auto-backup, and direct apply supported.',
      slots: pcSlots
    };
  }

  const slots: DiscoveredSaveSlot[] = [];
  if (fs.existsSync(dir)) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (!['.zip', '.dat', '.sav', '.bin', '.json', ''].includes(ext) && !/^sarc\d{4}/i.test(entry.name)) {
            continue;
          }
          const st = fs.statSync(full);
          if (st.size === 0 || st.size > 64 * 1024 * 1024) continue;
          const sniff = sniffSaveFileFormat(full);
          const sarcMatch = entry.name.match(/(SARC\d{4})/i);
          const slot = buildSlotFromAsavFile({
            id: entry.name,
            slotCode: sarcMatch ? sarcMatch[1].toUpperCase() : entry.name,
            containerName: entry.name,
            dataFilePath: full,
            slotFilePath: full,
            versionFolder: null,
            fileCount: 1,
            sizeBytes: st.size,
            mtimeMs: st.mtimeMs,
            hasManifest: false,
            platform: sniff.platform,
            editable: sniff.editable,
            compatibilityNote: sniff.compatibilityNote
          });
          if (slot) slots.push(slot);
        } else if (entry.isDirectory()) {
          for (const probe of ['Save Game Data', 'chives.dat', 'memory.dat', '0']) {
            const p = path.join(full, probe);
            if (!fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
            const sniff = sniffSaveFileFormat(p);
            const st = fs.statSync(p);
            const sarcMatch = entry.name.match(/(SARC\d{4})/i);
            const slot = buildSlotFromAsavFile({
              id: `${entry.name}/${probe}`,
              slotCode: sarcMatch ? sarcMatch[1].toUpperCase() : entry.name.toUpperCase(),
              containerName: entry.name,
              dataFilePath: p,
              slotFilePath: p,
              containerDir: full,
              versionFolder: null,
              fileCount: 1,
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
              hasManifest: false,
              platform: sniff.platform,
              editable: sniff.editable,
              compatibilityNote: sniff.compatibilityNote
            });
            if (slot) slots.push(slot);
          }
        }
      }
    } catch {
      // ignore read errors
    }
  }

  slots.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
  const editable = slots.some((s) => s.editable);
  const platforms = new Set(slots.map((s) => s.platform).filter((p) => p !== 'unknown'));
  let platform: SavePlatformId = 'unknown';
  let platformLabel = 'Custom Directory';
  if (platforms.size === 1) {
    platform = Array.from(platforms)[0];
    platformLabel =
      platform === 'xbox'
        ? 'Xbox Series (ASAV v2)'
        : platform === 'ps5'
          ? 'PlayStation 5'
          : platform === 'jsav'
            ? 'Decrypted JSAV'
            : 'PC Port (ASAV v2)';
  } else if (platforms.size > 1) {
    platform = 'pcport';
    platformLabel = 'Multi-Platform Directory';
  }

  return {
    platform,
    platformLabel,
    editable,
    directApplySupported: false,
    compatibilityNote:
      slots.length === 0
        ? 'No recognized GTA VI save files were found in this directory.'
        : editable
          ? `Detected ${slots.length} save file(s). Load any supported file to edit and export.`
          : 'Files found, but none matched a supported GTA VI save format.',
    slots
  };
}

function findTitleSavesRoot(dataDir: string): { titleId: string; saveRoot: string } | null {
  if (!dataDir || !fs.existsSync(dataDir)) return null;
  const preferred = path.join(dataDir, '7952987A', 'saves');
  if (fs.existsSync(preferred)) return { titleId: '7952987A', saveRoot: preferred };

  try {
    for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(dataDir, entry.name, 'saves');
      if (fs.existsSync(candidate)) {
        return { titleId: entry.name, saveRoot: candidate };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Discovers Xbox Live Cloud batches downloaded locally by Save Garage (%LOCALAPPDATA%\SaveGarage\xbox-cloud).
 */
function discoverXboxCloudDownloads(localAppData: string): SaveSourceInfo[] {
  const results: SaveSourceInfo[] = [];
  const root = path.join(localAppData, 'SaveGarage', 'xbox-cloud');
  if (!fs.existsSync(root)) return results;

  try {
    const dirs = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== 'broker' && !d.name.startsWith('.'))
      .sort((a, b) => b.name.localeCompare(a.name))
      .slice(0, 3);

    for (const dir of dirs) {
      const batchPath = path.join(root, dir.name);
      const slots: DiscoveredSaveSlot[] = [];
      const walkBatch = (d: string, depth: number) => {
        if (depth > 3) return;
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(d, { withFileTypes: true });
        } catch {
          return;
        }
        for (const e of entries) {
          const full = path.join(d, e.name);
          if (e.isDirectory()) {
            if (e.name === 'backup' || e.name === 'orig' || e.name === 'pre-upload') continue;
            walkBatch(full, depth + 1);
          } else if (e.isFile() && (/save\s*game\s*data/i.test(e.name) || /^SARC\d{4}/i.test(e.name))) {
            const st = fs.statSync(full);
            if (st.size < 0x170) continue;
            const sarcMatch = (e.name + ' ' + path.basename(d)).match(/(SARC\d{4})/i);
            const slot = buildSlotFromAsavFile({
              id: `xbox:${dir.name}:${path.relative(batchPath, full)}`,
              slotCode: sarcMatch ? sarcMatch[1].toUpperCase() : e.name,
              containerName: path.basename(d),
              dataFilePath: full,
              slotFilePath: full,
              versionFolder: null,
              fileCount: 1,
              sizeBytes: st.size,
              mtimeMs: st.mtimeMs,
              hasManifest: false,
              platform: 'xbox',
              editable: true,
              compatibilityNote: 'Downloaded Xbox Series X|S cloud save — edit & push back via Xbox Live Cloud.'
            });
            if (slot) slots.push(slot);
          }
        }
      };

      walkBatch(batchPath, 0);
      if (slots.length === 0) continue;
      // Deduplicate by slotCode keeping newest
      const bySlot = new Map<string, DiscoveredSaveSlot>();
      for (const s of slots) {
        const prev = bySlot.get(s.slot);
        if (!prev || Date.parse(s.lastModified) > Date.parse(prev.lastModified)) {
          bySlot.set(s.slot, s);
        }
      }
      const deduped = Array.from(bySlot.values()).sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
      results.push({
        id: `xbox-cloud:${dir.name.toLowerCase()}`,
        runtime: 'xbox-cloud',
        runtimeLabel: 'Xbox Live Cloud',
        buildLabel: `Downloaded Batch · ${dir.name}`,
        profileLabel: 'Xbox Cloud',
        platform: 'xbox',
        platformLabel: 'Xbox Series X|S',
        saveRoot: batchPath,
        exists: true,
        editable: true,
        directApplySupported: false,
        compatibilityNote: 'Xbox Series X|S Cloud Connected Storage saves. Use Xbox Cloud Sync to push changes back to console.',
        slots: deduped
      });
    }
  } catch {
    // ignore
  }
  return results;
}

/**
 * Discovers all real save sources across LarpCity, LarpCity AMD, Darner profiles,
 * downloaded Xbox Cloud batches, and any user-selected custom save directories.
 */
export function discoverAllSaveSources(opts: {
  larpDir?: string;
  larpAmdDir?: string;
  darnerDir?: string;
  vodkaDir?: string;
  gameDir?: string;
  versionsRootDir?: string;
  customSaveDir?: string;
  saveEditorCustomDir?: string;
}): SaveSourceInfo[] {
  const sources: SaveSourceInfo[] = [];
  const seenRoots = new Set<string>();
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');

  const addPcPortSource = (params: {
    id: string;
    runtime: 'larpcity' | 'larp-amd' | 'darner' | 'vodka';
    runtimeLabel: string;
    buildLabel: string;
    profileLabel?: string;
    saveRoot: string;
  }) => {
    const resolved = path.resolve(params.saveRoot);
    const key = resolved.toLowerCase();
    if (seenRoots.has(key)) return;
    seenRoots.add(key);

    const exists = fs.existsSync(resolved);
    const slots = exists ? scanPcPortContainers(resolved) : [];
    const hasEditable = slots.some((s) => s.editable);

    sources.push({
      id: params.id,
      runtime: params.runtime,
      runtimeLabel: params.runtimeLabel,
      buildLabel: params.buildLabel,
      profileLabel: params.profileLabel,
      platform: 'pcport',
      platformLabel: 'PC Port',
      saveRoot: resolved,
      exists,
      editable: slots.length === 0 ? true : hasEditable,
      directApplySupported: true,
      compatibilityNote:
        slots.length > 0
          ? 'Full read, edit, re-signing, automatic backup, and direct apply supported.'
          : 'Save folder ready (no story saves created yet).',
      slots
    });
  };

  // 1. LarpCity & LarpCity AMD installations
  const larpCandidates: Array<{ dir: string; tag?: string; isAmd?: boolean }> = [];
  if (opts.larpDir) larpCandidates.push({ dir: opts.larpDir });
  if (opts.larpAmdDir) larpCandidates.push({ dir: opts.larpAmdDir, tag: 'AMD', isAmd: true });
  const defaultLarpAmd = path.join(os.homedir(), 'Downloads', 'larp-amd');
  if (fs.existsSync(defaultLarpAmd)) larpCandidates.push({ dir: defaultLarpAmd, tag: 'AMD', isAmd: true });
  for (const det of detectLarpInstallations(opts.larpDir)) {
    larpCandidates.push({ dir: det });
  }
  if (opts.versionsRootDir && fs.existsSync(opts.versionsRootDir)) {
    try {
      for (const entry of fs.readdirSync(opts.versionsRootDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          larpCandidates.push({ dir: path.join(opts.versionsRootDir, entry.name), tag: entry.name });
        }
      }
    } catch {
      // ignore
    }
  }

  const seenLarpDirs = new Set<string>();
  for (const cand of larpCandidates) {
    const abs = path.resolve(cand.dir);
    if (seenLarpDirs.has(abs.toLowerCase())) continue;
    seenLarpDirs.add(abs.toLowerCase());

    const check = validateLarpInstallation(abs);
    const found = findTitleSavesRoot(path.join(abs, 'data'));
    if (!found && abs.toLowerCase() !== path.resolve(opts.larpDir || '').toLowerCase()) continue;

    const titleId = found?.titleId || '7952987A';
    const saveRoot = found?.saveRoot || path.join(abs, 'data', titleId, 'saves');
    const verLabel = check.version || cand.tag || path.basename(abs);
    addPcPortSource({
      id: `${cand.isAmd ? 'larp-amd' : 'larpcity'}:${abs.toLowerCase()}`,
      runtime: cand.isAmd ? 'larp-amd' : 'larpcity',
      runtimeLabel: cand.isAmd ? `LarpCity AMD (${verLabel})` : `LarpCity (${verLabel})`,
      buildLabel: path.basename(abs),
      profileLabel: 'Default Profile',
      saveRoot
    });
  }

  // Global %LOCALAPPDATA%\larp\data
  const globalLarpData = findTitleSavesRoot(path.join(localAppData, 'larp', 'data'));
  if (globalLarpData) {
    addPcPortSource({
      id: 'larpcity:localappdata',
      runtime: 'larpcity',
      runtimeLabel: 'LarpCity (AppData)',
      buildLabel: 'LocalAppData',
      profileLabel: 'Default Profile',
      saveRoot: globalLarpData.saveRoot
    });
  }

  // 2. Darner installations (%LOCALAPPDATA%\darner\data*, <darnerDir>\data)
  const darnerLocalRoot = path.join(localAppData, 'darner');
  if (fs.existsSync(darnerLocalRoot)) {
    try {
      const entries = fs
        .readdirSync(darnerLocalRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^data($|-)/i.test(d.name))
        .sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        const found = findTitleSavesRoot(path.join(darnerLocalRoot, entry.name));
        if (!found) continue;
        const profileSuffix =
          entry.name.toLowerCase() === 'data'
            ? 'Default Profile'
            : entry.name.replace(/^data-?/i, '').replace(/[-_]/g, ' ');
        const prettyProfile = profileSuffix.charAt(0).toUpperCase() + profileSuffix.slice(1);
        addPcPortSource({
          id: `darner:${entry.name.toLowerCase()}`,
          runtime: 'darner',
          runtimeLabel: `Darner (${prettyProfile})`,
          buildLabel: entry.name,
          profileLabel: prettyProfile,
          saveRoot: found.saveRoot
        });
      }
    } catch {
      // ignore
    }
  }

  if (opts.darnerDir) {
    const localDarnerData = findTitleSavesRoot(path.join(opts.darnerDir, 'data'));
    if (localDarnerData) {
      addPcPortSource({
        id: `darner:dir:${path.resolve(opts.darnerDir).toLowerCase()}`,
        runtime: 'darner',
        runtimeLabel: 'Darner (Portable)',
        buildLabel: path.basename(opts.darnerDir),
        profileLabel: 'Portable',
        saveRoot: localDarnerData.saveRoot
      });
    }
  }

  // VODKA saves: launcher data, portable data beside vodka.exe, and %LOCALAPPDATA%\larp\data when VODKA owns it
  const vodkaRoots: Array<{ id: string; label: string; root: string }> = [];
  const vodkaDataCandidates = [
    path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'app.skuza.vodka', 'data'),
    opts.vodkaDir ? path.join(opts.vodkaDir, 'data') : '',
    path.join(os.homedir(), 'Downloads', 'vodka', 'data'),
    path.join(localAppData, 'larp', 'data')
  ].filter(Boolean);
  for (const dataDir of vodkaDataCandidates) {
    const found = findTitleSavesRoot(dataDir);
    if (!found) continue;
    vodkaRoots.push({
      id: `vodka:${path.resolve(found.saveRoot).toLowerCase()}`,
      label: 'VODKA',
      root: found.saveRoot
    });
  }
  for (const item of vodkaRoots) {
    addPcPortSource({
      id: item.id,
      runtime: 'vodka',
      runtimeLabel: item.label,
      buildLabel: 'VODKA',
      profileLabel: 'Default Profile',
      saveRoot: item.root
    });
  }

  // 3. Local Xbox Cloud downloaded batches
  for (const xb of discoverXboxCloudDownloads(localAppData)) {
    if (!seenRoots.has(path.resolve(xb.saveRoot).toLowerCase())) {
      seenRoots.add(path.resolve(xb.saveRoot).toLowerCase());
      sources.push(xb);
    }
  }

  // 4. User-configured custom save directories
  const customDirs = [opts.saveEditorCustomDir, opts.customSaveDir].filter((d): d is string => Boolean(d && d.trim()));
  for (const rawDir of customDirs) {
    const resolved = path.resolve(rawDir);
    if (seenRoots.has(resolved.toLowerCase())) continue;
    seenRoots.add(resolved.toLowerCase());

    const exists = fs.existsSync(resolved);
    const scanned = exists
      ? scanCustomDirectorySlots(resolved)
      : {
          platform: 'unknown' as SavePlatformId,
          platformLabel: 'Missing Directory',
          editable: false,
          directApplySupported: false,
          compatibilityNote: 'Selected custom save directory does not exist on disk.',
          slots: []
        };

    sources.push({
      id: `custom:${resolved.toLowerCase()}`,
      runtime: 'custom',
      runtimeLabel: `Custom (${path.basename(resolved)})`,
      buildLabel: resolved,
      profileLabel: 'Custom Folder',
      platform: scanned.platform,
      platformLabel: scanned.platformLabel,
      saveRoot: resolved,
      exists,
      editable: scanned.editable,
      directApplySupported: scanned.directApplySupported,
      compatibilityNote: scanned.compatibilityNote,
      slots: scanned.slots
    });
  }

  return sources;
}

/**
 * Safely duplicates a save slot into the next free manual save slot (PC Port) or a sibling copy (loose file).
 */
export function duplicateDiscoveredSave(opts: {
  slotPath: string;
  containerDir?: string;
  gameRunning?: boolean;
}): { ok: boolean; newPath: string; newSlot: string } {
  if (opts.gameRunning) {
    throw new Error('Close GTA VI before duplicating saves so the game does not overwrite them.');
  }

  const targetDir = opts.containerDir && fs.existsSync(opts.containerDir) ? opts.containerDir : null;
  if (targetDir) {
    const parent = path.dirname(targetDir);
    const existingNames = new Set(
      fs
        .readdirSync(parent)
        .map((n) => (n.match(/^(SARC\d{4})/i)?.[1] || '').toUpperCase())
        .filter(Boolean)
    );

    let freeSlot = '';
    for (let i = 0; i <= 14; i++) {
      const code = `SARC${String(i).padStart(4, '0')}`;
      if (!existingNames.has(code)) {
        freeSlot = code;
        break;
      }
    }
    if (!freeSlot) {
      throw new Error('All 15 manual save slots (SARC0000–SARC0014) are already occupied in this profile.');
    }

    const suffix = path.basename(targetDir).replace(/^SARC\d{4}/i, '');
    const destName = `${freeSlot}${suffix || '~copy'}`;
    const destPath = path.join(parent, destName);
    fs.cpSync(targetDir, destPath, { recursive: true });
    return { ok: true, newPath: destPath, newSlot: freeSlot };
  }

  if (!fs.existsSync(opts.slotPath)) {
    throw new Error('Source save file was not found on disk.');
  }
  const ext = path.extname(opts.slotPath);
  const base = path.basename(opts.slotPath, ext);
  const destPath = path.join(path.dirname(opts.slotPath), `${base}_copy_${Date.now()}${ext}`);
  fs.copyFileSync(opts.slotPath, destPath);
  return { ok: true, newPath: destPath, newSlot: path.basename(destPath) };
}

/**
 * Safely deletes a save container or file after creating an automatic ZIP backup in backupDir.
 */
export function deleteDiscoveredSaveWithBackup(opts: {
  slotPath: string;
  containerDir?: string;
  slotLabel: string;
  backupDir: string;
  gameRunning?: boolean;
}): { ok: boolean; backupZipPath: string } {
  if (opts.gameRunning) {
    throw new Error('Close GTA VI before deleting saves.');
  }
  const target = opts.containerDir && fs.existsSync(opts.containerDir) ? opts.containerDir : opts.slotPath;
  if (!target || !fs.existsSync(target)) {
    throw new Error('Save path was not found on disk.');
  }

  fs.mkdirSync(opts.backupDir, { recursive: true });
  const safeLabel = opts.slotLabel.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 40) || 'save';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupZipPath = path.join(opts.backupDir, `pre_delete_${safeLabel}_${stamp}.zip`);

  const zip = new AdmZip();
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    zip.addLocalFolder(target, path.basename(target));
  } else {
    zip.addLocalFile(target);
  }
  zip.writeZip(backupZipPath);

  fs.rmSync(target, { recursive: true, force: true });
  return { ok: true, backupZipPath };
}
