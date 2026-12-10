import fs from 'fs';
import path from 'path';
import os from 'os';
import { DiscoveredSaveSlot, SavePlatformId, SaveSourceInfo } from './types';
import { detectLarpInstallations, validateLarpInstallation } from './larpManager';

function readMagicHead(filePath: string, bytes = 16): Buffer {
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

  // ASAV container: version 2 is Xbox Series / PC Port, version 1 is PS5 inner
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

  // Slayer-wrapped PS5 container (chives.dat) or decrypted PS5 memory.dat
  if (base === 'chives.dat' || ascii8.includes('SLYR') || head.includes(Buffer.from('ASAV'))) {
    return {
      platform: 'ps5',
      editable: true,
      compatibilityNote: 'PlayStation 5 save container — editing & PS5 export supported.'
    };
  }

  // Raw decrypted JSON/JSAV save
  const trimmed = head.toString('utf8').trimStart();
  if (trimmed.startsWith('{') || ascii4 === 'JSAV' || base === 'memory.dat') {
    return {
      platform: 'jsav',
      editable: true,
      compatibilityNote: 'Decrypted JSAV save — full editing and cross-platform export supported.'
    };
  }

  // ZIP archive (PC Port / Xbox / PS5 profile or backup archive)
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

function scanPcPortContainers(rootDir: string): DiscoveredSaveSlot[] {
  const slots: DiscoveredSaveSlot[] = [];
  if (!rootDir || !fs.existsSync(rootDir)) return slots;

  const inspectContainer = (containerDir: string, containerName: string, idPrefix: string) => {
    const sarcMatch = containerName.match(/^(SARC\d{4})(?:~|$)/i);
    if (!sarcMatch) return;

    const slotCode = sarcMatch[1].toUpperCase();
    const versionDirs = fs
      .readdirSync(containerDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^v\d+$/i.test(d.name))
      .sort((a, b) => {
        const na = parseInt(a.name.slice(1), 10) || 0;
        const nb = parseInt(b.name.slice(1), 10) || 0;
        return nb - na;
      });

    const latestVer = versionDirs[0]?.name || null;
    const latestDir = latestVer ? path.join(containerDir, latestVer) : containerDir;
    const hasManifest = Boolean(latestVer && fs.existsSync(path.join(latestDir, 'manifest')));
    const hasDataBlob = Boolean(latestVer && fs.existsSync(path.join(latestDir, '0')));
    const stats = getDirStats(containerDir);

    let editable = hasManifest && hasDataBlob;
    let compatibilityNote = editable
      ? 'PC Port ASAV v2 container — full read, edit, re-sign, and safe direct apply supported.'
      : 'Incomplete XGameSave container (missing manifest or blob 0) — editing disabled.';

    if (editable) {
      const head = readMagicHead(path.join(latestDir, '0'), 16);
      const magic = head.subarray(0, 4).toString('latin1');
      if (magic !== 'ASAV' && magic !== 'VASA') {
        editable = false;
        compatibilityNote = 'Container blob 0 is not a valid ASAV save header — editing disabled.';
      }
    }

    const slotNum = parseInt(slotCode.slice(4), 10);
    const displayName =
      slotCode === 'SARC0015'
        ? `Story Autosave (${slotCode}${latestVer ? ` · ${latestVer}` : ''})`
        : `Story Save Slot ${slotNum + 1} (${slotCode}${latestVer ? ` · ${latestVer}` : ''})`;

    slots.push({
      id: `${idPrefix}/${containerName}`,
      slot: slotCode,
      containerName,
      displayName,
      filePath: latestDir,
      versionFolder: latestVer,
      fileCount: stats.fileCount,
      sizeBytes: stats.sizeBytes,
      lastModified: new Date(stats.latestMtimeMs || Date.now()).toISOString(),
      hasManifest,
      platform: 'pcport',
      editable,
      compatibilityNote
    });
  };

  try {
    const level1 = fs.readdirSync(rootDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const d1 of level1) {
      const p1 = path.join(rootDir, d1.name);
      if (/^SARC\d{4}(?:~|$)/i.test(d1.name)) {
        inspectContainer(p1, d1.name, 'direct');
        continue;
      }
      const level2 = fs.readdirSync(p1, { withFileTypes: true }).filter((d) => d.isDirectory());
      for (const d2 of level2) {
        const p2 = path.join(p1, d2.name);
        if (/^SARC\d{4}(?:~|$)/i.test(d2.name)) {
          inspectContainer(p2, d2.name, d1.name);
          continue;
        }
        const level3 = fs.readdirSync(p2, { withFileTypes: true }).filter((d) => d.isDirectory());
        for (const d3 of level3) {
          if (/^SARC\d{4}(?:~|$)/i.test(d3.name)) {
            inspectContainer(path.join(p2, d3.name), d3.name, `${d1.name}/${d2.name}`);
          }
        }
      }
    }
  } catch {
    // ignore read errors
  }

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
  // First check if this folder (or its 7952987A/saves child) is a standard PC Port save tree
  const nestedSaves = path.join(dir, '7952987A', 'saves');
  const effectiveRoot = fs.existsSync(nestedSaves) ? nestedSaves : dir;
  const pcSlots = scanPcPortContainers(effectiveRoot);
  if (pcSlots.length > 0) {
    return {
      platform: 'pcport',
      platformLabel: 'PC Port (ASAV v2)',
      editable: pcSlots.some((s) => s.editable),
      directApplySupported: true,
      compatibilityNote: 'Standard PC Port XGameSave directory — full edit, re-sign, auto-backup, and direct apply supported.',
      slots: pcSlots
    };
  }

  // Otherwise inspect loose save files (Xbox ASAV blobs, PS5 chives.dat/memory.dat, ZIPs, raw JSAV)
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
          slots.push({
            id: entry.name,
            slot: sarcMatch ? sarcMatch[1].toUpperCase() : entry.name,
            containerName: entry.name,
            displayName: entry.name,
            filePath: full,
            versionFolder: null,
            fileCount: 1,
            sizeBytes: st.size,
            lastModified: st.mtime.toISOString(),
            hasManifest: false,
            platform: sniff.platform,
            editable: sniff.editable,
            compatibilityNote: sniff.compatibilityNote
          });
        } else if (entry.isDirectory()) {
          // Check Xbox Connected Storage folder containing Save Game Data / chives.dat / memory.dat
          for (const probe of ['Save Game Data', 'chives.dat', 'memory.dat', '0']) {
            const p = path.join(full, probe);
            if (!fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
            const sniff = sniffSaveFileFormat(p);
            const st = fs.statSync(p);
            slots.push({
              id: `${entry.name}/${probe}`,
              slot: entry.name.toUpperCase(),
              containerName: entry.name,
              displayName: `${entry.name} (${probe})`,
              filePath: p,
              versionFolder: null,
              fileCount: 1,
              sizeBytes: st.size,
              lastModified: st.mtime.toISOString(),
              hasManifest: fs.existsSync(path.join(full, 'manifest')),
              platform: sniff.platform,
              editable: sniff.editable,
              compatibilityNote: sniff.compatibilityNote
            });
            break;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  slots.sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
  const firstEditable = slots.find((s) => s.editable);
  if (firstEditable) {
    const plat = firstEditable.platform;
    return {
      platform: plat,
      platformLabel:
        plat === 'xbox'
          ? 'Xbox Series (ASAV v2)'
          : plat === 'ps5'
            ? 'PlayStation 5'
            : plat === 'jsav'
              ? 'Decrypted JSAV'
              : 'PC Port Archive',
      editable: true,
      directApplySupported: false,
      compatibilityNote:
        plat === 'xbox'
          ? 'Xbox Series format detected — editing and Xbox ZIP export supported (console transfer requires external tool).'
          : plat === 'ps5'
            ? 'PlayStation 5 format detected — editing and PS5 file/container export supported.'
            : 'External save files detected — open to edit and export to compatible platform archives.',
      slots
    };
  }

  return {
    platform: 'unknown',
    platformLabel: slots.length > 0 ? 'Unsupported Format' : 'Empty Directory',
    editable: false,
    directApplySupported: false,
    compatibilityNote:
      slots.length > 0
        ? 'No compatible GTA VI ASAV / PS5 / JSAV save files detected in this folder — editing disabled.'
        : 'No save files found in this directory yet.',
    slots
  };
}

function findTitleSavesRoot(dataDir: string): { titleId: string; saveRoot: string } | null {
  if (!dataDir || !fs.existsSync(dataDir)) return null;
  const preferred = path.join(dataDir, '7952987A', 'saves');
  if (fs.existsSync(preferred)) {
    return { titleId: '7952987A', saveRoot: preferred };
  }
  try {
    for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (!/^[0-9A-F]{8}$/i.test(entry.name) || entry.name === '00000000') continue;
      const cand = path.join(dataDir, entry.name, 'saves');
      if (fs.existsSync(cand)) {
        return { titleId: entry.name.toUpperCase(), saveRoot: cand };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Discovers all real save sources across LarpCity installations, Darner profiles,
 * installed runtime builds, and any user-selected custom save directory.
 */
export function discoverAllSaveSources(opts: {
  larpDir?: string;
  larpAmdDir?: string;
  darnerDir?: string;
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
    runtime: 'larpcity' | 'darner';
    runtimeLabel: string;
    buildLabel: string;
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
      platform: 'pcport',
      platformLabel: 'PC Port (ASAV v2)',
      saveRoot: resolved,
      exists,
      editable: slots.length === 0 ? true : hasEditable,
      directApplySupported: true,
      compatibilityNote:
        slots.length > 0
          ? 'Full ASAV v2 read, edit, re-signing, automatic backup, and direct apply to this runtime supported.'
          : 'Runtime save folder detected (no story saves SARC0000–SARC0015 created yet).',
      slots
    });
  };

  // 1. LarpCity & LarpCity AMD installations (configured, detected, versionsRootDir, and %LOCALAPPDATA%\larp)
  const larpCandidates: Array<{ dir: string; tag?: string }> = [];
  if (opts.larpDir) larpCandidates.push({ dir: opts.larpDir });
  if (opts.larpAmdDir) larpCandidates.push({ dir: opts.larpAmdDir, tag: 'LarpCity AMD' });
  const defaultLarpAmd = path.join(os.homedir(), 'Downloads', 'larp-amd');
  if (fs.existsSync(defaultLarpAmd)) larpCandidates.push({ dir: defaultLarpAmd, tag: 'LarpCity AMD' });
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
      id: `larpcity:${abs.toLowerCase()}`,
      runtime: 'larpcity',
      runtimeLabel: `LarpCity (${verLabel})`,
      buildLabel: `Title ${titleId} · ${path.basename(abs)}`,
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
      buildLabel: `Title ${globalLarpData.titleId} · LocalAppData`,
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
          buildLabel: `Title ${found.titleId} · %LOCALAPPDATA%\\darner\\${entry.name}`,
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
        runtimeLabel: 'Darner (Portable Folder)',
        buildLabel: `Title ${localDarnerData.titleId} · ${path.basename(opts.darnerDir)}`,
        saveRoot: localDarnerData.saveRoot
      });
    }
  }

  // 3. User-configured custom save directories (Save Editor custom dir + launcher customSaveDir)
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
      runtimeLabel: `Custom Folder (${path.basename(resolved)})`,
      buildLabel: resolved,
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
