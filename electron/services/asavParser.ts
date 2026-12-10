import fs from 'fs';

export const ASAV_HEADER_SIZE = 0x170;
const ASAV_SEED = 0x4bf672ed;
const OFF_TIME = 0x20;
const OFF_TITLE = 0x28;
const OFF_SLOT = 0x128;
const OFF_AUTOSAVE = 0x150;
const OFF_LIST_PARAM = 0x154;
const OFF_PERCENT = 0x158;
const OFF_INDEX = 0x15c;
const OFF_CHECKSUM = 0x160;
const OFF_END = 0x168;

export interface ParsedAsavHeader {
  version: number; // 1 = PS5, 2 = Xbox Series / PC Port
  kind: number; // 1 = story save, 2 = SettingsProfileSettings, 3 = Player
  mode: number;
  flags: number;
  savedAt: string | null; // ISO UTC timestamp from header 0x20
  rawTitle: string; // e.g. "(Autosave) Caught Slipping"
  missionName: string; // e.g. "Caught Slipping"
  slotName: string; // e.g. "SARC0015"
  slotIndex: number; // 0..14 manual, 15 autosave
  isAutosave: boolean;
  listParam: number;
  completionPercent: number | null; // 0..100 rounded to 1 decimal
  checksum: number;
  checksumOk: boolean;
  logicalEnd: number;
}

/**
 * Jenkins one-at-a-time over signed bytes (exact GTA VI ASAV header checksum).
 */
export function joaatSigned(data: Buffer, seed = ASAV_SEED): number {
  let x = seed >>> 0;
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    const signed = b > 127 ? b - 256 : b;
    x = (x + signed) >>> 0;
    x = (x + (x << 10)) >>> 0;
    x = (x ^ (x >>> 6)) >>> 0;
  }
  x = (x + (x << 3)) >>> 0;
  x = (x ^ (x >>> 11)) >>> 0;
  x = (x + (x << 15)) >>> 0;
  return x >>> 0;
}

export function computeAsavHeaderChecksum(headerBuf: Buffer): number {
  const copy = Buffer.from(headerBuf.subarray(0, ASAV_HEADER_SIZE));
  copy.writeUInt32LE(0, OFF_CHECKSUM);
  return joaatSigned(copy, ASAV_SEED);
}

function readUtf16LeZ(buf: Buffer, start: number, end: number): string {
  const slice = buf.subarray(start, end);
  let zeroIdx = slice.length;
  for (let i = 0; i + 1 < slice.length; i += 2) {
    if (slice[i] === 0 && slice[i + 1] === 0) {
      zeroIdx = i;
      break;
    }
  }
  return slice.subarray(0, zeroIdx).toString('utf16le').trim();
}

function readAsciiZ(buf: Buffer, start: number, end: number): string {
  const slice = buf.subarray(start, end);
  const z = slice.indexOf(0);
  return (z >= 0 ? slice.subarray(0, z) : slice).toString('ascii').trim();
}

/**
 * Parses an unencrypted 0x170-byte GTA VI ASAV header from a Buffer.
 * Returns null if the buffer does not begin with a valid ASAV magic header.
 */
export function parseAsavHeaderBuffer(buf: Buffer): ParsedAsavHeader | null {
  if (!buf || buf.length < ASAV_HEADER_SIZE) return null;
  const magic = buf.subarray(0, 4).toString('latin1');
  if (magic !== 'ASAV') return null;

  const version = buf.readUInt32LE(0x04);
  const kind = buf.readUInt32LE(0x08);
  const mode = buf.readUInt32LE(0x0c);
  const flags = buf.readUInt32LE(0x10);
  const headerSize = buf.readUInt32LE(0x14);
  if (headerSize !== ASAV_HEADER_SIZE) return null;

  const unixSec = Number(buf.readBigUInt64LE(OFF_TIME));
  let savedAt: string | null = null;
  if (unixSec > 946684800 && unixSec < 4102444800) {
    const dt = new Date(unixSec * 1000);
    if (!Number.isNaN(dt.getTime())) savedAt = dt.toISOString();
  }

  const rawTitle = readUtf16LeZ(buf, OFF_TITLE, OFF_SLOT);
  const slotName = readAsciiZ(buf, OFF_SLOT, OFF_AUTOSAVE);
  const autoFlag = buf.readUInt32LE(OFF_AUTOSAVE);
  const listParam = buf.readUInt32LE(OFF_LIST_PARAM);
  const rawPercent = buf.readFloatLE(OFF_PERCENT);
  const slotIndex = buf.readUInt32LE(OFF_INDEX);
  const checksum = buf.readUInt32LE(OFF_CHECKSUM);
  const logicalEnd = buf.readUInt32LE(OFF_END);

  const isAutosave =
    autoFlag === 0x10000 ||
    slotIndex === 15 ||
    slotName.toUpperCase() === 'SARC0015' ||
    /^\(autosave\)/i.test(rawTitle);

  const missionName = rawTitle.replace(/^\(autosave\)\s*/i, '').trim() || slotName || 'Story Save';

  let completionPercent: number | null = null;
  if (Number.isFinite(rawPercent) && rawPercent >= 0 && rawPercent <= 100.5) {
    completionPercent = Math.round(rawPercent * 10) / 10;
  }

  const computed = computeAsavHeaderChecksum(buf);
  const checksumOk = computed === checksum;

  return {
    version,
    kind,
    mode,
    flags,
    savedAt,
    rawTitle,
    missionName,
    slotName,
    slotIndex,
    isAutosave,
    listParam,
    completionPercent,
    checksum,
    checksumOk,
    logicalEnd
  };
}

// Fast mtime-keyed cache so re-scanning unchanged save folders is essentially O(1)
const headerCache = new Map<string, { mtimeMs: number; size: number; parsed: ParsedAsavHeader | null }>();

/**
 * Reads and parses the ASAV header from a file on disk (supports raw ASAV blobs and Slayer/PS5 containers
 * where ASAV starts at an embedded offset within the first 16 KB).
 */
export function parseAsavHeaderFile(filePath: string): ParsedAsavHeader | null {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size < ASAV_HEADER_SIZE) return null;

    const cached = headerCache.get(filePath);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.parsed;
    }

    const readLen = Math.min(st.size, 16 * 1024);
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(readLen);
    try {
      fs.readSync(fd, buf, 0, readLen, 0);
    } finally {
      fs.closeSync(fd);
    }

    let parsed = parseAsavHeaderBuffer(buf);
    if (!parsed) {
      // Check for embedded ASAV header (e.g. PS5 Slayer container)
      const idx = buf.indexOf(Buffer.from('ASAV', 'latin1'));
      if (idx > 0 && idx + ASAV_HEADER_SIZE <= buf.length) {
        parsed = parseAsavHeaderBuffer(buf.subarray(idx));
      }
    }

    if (headerCache.size > 512) headerCache.clear();
    headerCache.set(filePath, { mtimeMs: st.mtimeMs, size: st.size, parsed });
    return parsed;
  } catch {
    return null;
  }
}

export function formatReadableSaveTitle(parsed: {
  missionName?: string | null;
  isAutosave?: boolean;
  completionPercent?: number | null;
  fallback?: string;
}): string {
  const base = (parsed.missionName || parsed.fallback || 'Story Save').trim();
  const prefix = parsed.isAutosave && !/^\(autosave\)/i.test(base) ? '(Autosave) ' : '';
  const pct =
    typeof parsed.completionPercent === 'number' && Number.isFinite(parsed.completionPercent)
      ? ` (${Number.isInteger(parsed.completionPercent) ? parsed.completionPercent : parsed.completionPercent.toFixed(1)}%)`
      : '';
  return `${prefix}${base}${pct}`;
}
