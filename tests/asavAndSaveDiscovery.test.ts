import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  parseAsavHeaderBuffer,
  parseAsavHeaderFile,
  joaatSigned,
  ASAV_HEADER_SIZE
} from '../electron/services/asavParser';
import {
  scanPcPortContainers,
  duplicateDiscoveredSave,
  deleteDiscoveredSaveWithBackup
} from '../electron/services/saveDiscovery';

/**
 * Build a synthetic valid ASAV v2 container file matching the verified GTA VI
 * 0x170-byte unencrypted header layout (with accurate joaatSigned checksum).
 */
function buildSyntheticAsav(opts: {
  version?: number;
  kind?: number;
  savedAtSec?: number;
  title?: string;
  slotName?: string;
  autosave?: boolean;
  completionPct?: number;
  slotIndex?: number;
  payloadSize?: number;
}): Buffer {
  const payloadSize = opts.payloadSize ?? 512;
  const buf = Buffer.alloc(ASAV_HEADER_SIZE + payloadSize, 0);
  buf.write('ASAV', 0, 'ascii');
  buf.writeUInt32LE(opts.version ?? 2, 0x04);
  buf.writeUInt32LE(opts.kind ?? 1, 0x08);
  buf.writeUInt32LE(0, 0x0c);
  buf.writeUInt32LE(0, 0x10);
  buf.writeUInt32LE(ASAV_HEADER_SIZE, 0x14);
  buf.writeBigUInt64LE(BigInt(opts.savedAtSec ?? 1765370000), 0x20);

  const rawTitle = opts.title ?? 'Checking Out';
  const titleBuf = Buffer.from(rawTitle, 'utf16le');
  titleBuf.copy(buf, 0x28, 0, Math.min(titleBuf.length, 0x100 - 2));

  const slotName = opts.slotName ?? 'SARC0000';
  buf.write(slotName, 0x128, 'ascii');

  buf.writeUInt32LE(opts.autosave ? 0x10000 : 0, 0x150);
  buf.writeFloatLE(opts.completionPct ?? 37.6, 0x158);
  buf.writeUInt32LE(opts.slotIndex ?? 0, 0x15c);

  // Fill payload with deterministic bytes so we can verify round-trip preservation
  for (let i = 0; i < payloadSize; i++) {
    buf[ASAV_HEADER_SIZE + i] = (i * 31 + 17) & 0xff;
  }

  // Compute unsigned Jenkins OAT checksum over header[0..0x160] + [0,0,0,0] + header[0x164..0x170]
  const zeroed = Buffer.from(buf.subarray(0, ASAV_HEADER_SIZE));
  zeroed.writeUInt32LE(0, 0x160);
  const csum = joaatSigned(zeroed, 0x4bf672ed);
  buf.writeUInt32LE(csum >>> 0, 0x160);

  return buf;
}

describe('ASAV Binary Header Parser & Multi-Slot Save Discovery (v1.6.0)', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'll-v160-asav-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts mission name, completion %, autosave flag, slot index, timestamp, and verifies checksum from ASAV v2', () => {
    const buf = buildSyntheticAsav({
      version: 2,
      kind: 1,
      savedAtSec: 1765370100,
      title: '(Autosave) Caught Slipping',
      slotName: 'SARC0015',
      autosave: true,
      completionPct: 54.0,
      slotIndex: 15
    });

    const parsed = parseAsavHeaderBuffer(buf);
    expect(parsed).not.toBeNull();
    expect(parsed!.version).toBe(2);
    expect(parsed!.kind).toBe(1);
    expect(parsed!.missionName).toBe('Caught Slipping');
    expect(parsed!.isAutosave).toBe(true);
    expect(parsed!.slotName).toBe('SARC0015');
    expect(parsed!.slotIndex).toBe(15);
    expect(parsed!.completionPercent).toBeCloseTo(54.0, 1);
    expect(parsed!.checksumOk).toBe(true);
    expect(parsed!.savedAt).toBe(new Date(1765370100 * 1000).toISOString());

    // Tampering a byte breaks the checksum cleanly without throwing
    const tampered = Buffer.from(buf);
    tampered[0x30] ^= 0xff;
    const tamperedParsed = parseAsavHeaderBuffer(tampered);
    expect(tamperedParsed).not.toBeNull();
    expect(tamperedParsed!.checksumOk).toBe(false);
  });

  it('detects ALL 8+ story saves (autosave + manual slots) and skips Player/Settings files', () => {
    const userRoot = path.join(tmpDir, 'data', '7952987A', 'saves', '0009000000001234');
    const scenarios = [
      { slot: 'SARC0015', version: 'v58', title: '(Autosave) Caught Slipping', pct: 54.0, auto: true, idx: 15 },
      { slot: 'SARC0000', version: 'v1', title: 'Caught Slipping', pct: 54.0, auto: false, idx: 0 },
      { slot: 'SARC0001', version: 'v2', title: 'Behind on Payments', pct: 31.2, auto: false, idx: 1 },
      { slot: 'SARC0002', version: 'v1', title: "What's in the Bag?", pct: 27.5, auto: false, idx: 2 },
      { slot: 'SARC0003', version: 'v1', title: 'Swamped', pct: 19.0, auto: false, idx: 3 },
      { slot: 'SARC0004', version: 'v1', title: 'Coming Home', pct: 12.4, auto: false, idx: 4 },
      { slot: 'SARC0005', version: 'v1', title: 'Feng Shui', pct: 11.0, auto: false, idx: 5 },
      { slot: 'SARC0006', version: 'v1', title: 'Island Dreams', pct: 10.1, auto: false, idx: 6 }
    ];

    for (const s of scenarios) {
      const slotDir = path.join(userRoot, `${s.slot}~deadbeef`, s.version);
      fs.mkdirSync(slotDir, { recursive: true });
      const data = buildSyntheticAsav({
        title: s.title,
        slotName: s.slot,
        autosave: s.auto,
        completionPct: s.pct,
        slotIndex: s.idx
      });
      fs.writeFileSync(path.join(slotDir, '0'), data);
      fs.writeFileSync(path.join(slotDir, 'manifest'), Buffer.from('{"v":1}'));
    }

    // Also add SettingsProfileSettings (kind=2) and Player (kind=3) — must NOT show as story saves
    for (const nonStory of [
      { folder: 'SettingsProfileSettings~abc', kind: 2, title: 'Settings' },
      { folder: 'Player~def', kind: 3, title: 'PlayerProfile' }
    ]) {
      const dir = path.join(userRoot, nonStory.folder, 'v1');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, '0'),
        buildSyntheticAsav({ kind: nonStory.kind, title: nonStory.title, slotName: nonStory.folder })
      );
    }

    const detected = scanPcPortContainers(path.join(tmpDir, 'data', '7952987A', 'saves'));
    expect(detected.length).toBe(8);
    expect(detected.some((d) => d.missionName === 'Caught Slipping' && d.isAutosave)).toBe(true);
    expect(detected.some((d) => d.missionName === 'Behind on Payments' && d.displayName.includes('31.2%'))).toBe(true);
    expect(detected.some((d) => d.missionName === "What's in the Bag?")).toBe(true);
    expect(detected.some((d) => d.missionName === 'Island Dreams')).toBe(true);
    expect(detected.some((d) => d.displayName.includes('SettingsProfileSettings'))).toBe(false);
    expect(detected.some((d) => d.displayName.includes('PlayerProfile'))).toBe(false);
  });

  it('duplicates a PC Port save into the next free slot preserving exact binary payload and safely deletes with ZIP backup', () => {
    const saveRoot = path.join(tmpDir, 'saves');
    const userRoot = path.join(saveRoot, '0009000000001234');
    const backupDir = path.join(tmpDir, 'backups');
    const slot0Dir = path.join(userRoot, 'SARC0000~11223344', 'v1');
    fs.mkdirSync(slot0Dir, { recursive: true });

    const originalBytes = buildSyntheticAsav({
      title: 'Checking Out',
      slotName: 'SARC0000',
      completionPct: 37.6,
      slotIndex: 0,
      payloadSize: 1024
    });
    const slot0File = path.join(slot0Dir, '0');
    fs.writeFileSync(slot0File, originalBytes);

    const containerDir = path.join(userRoot, 'SARC0000~11223344');

    // Blocks safely when game is running
    expect(() =>
      duplicateDiscoveredSave({ slotPath: slot0File, containerDir, gameRunning: true })
    ).toThrow(/Close GTA VI/);

    // Duplicate into next free slot (SARC0001)
    const dup = duplicateDiscoveredSave({ slotPath: slot0File, containerDir });
    expect(dup.ok).toBe(true);
    expect(dup.newSlot).toBe('SARC0001');
    const copiedFile = path.join(dup.newPath, 'v1', '0');
    expect(fs.existsSync(copiedFile)).toBe(true);

    // Exact byte-for-byte round-trip preservation
    const copiedBytes = fs.readFileSync(copiedFile);
    expect(copiedBytes.equals(originalBytes)).toBe(true);
    const parsedCopy = parseAsavHeaderFile(copiedFile);
    expect(parsedCopy?.missionName).toBe('Checking Out');
    expect(parsedCopy?.checksumOk).toBe(true);

    // Safe delete creates an automatic ZIP backup before removing the slot container
    const del = deleteDiscoveredSaveWithBackup({
      slotPath: copiedFile,
      containerDir: dup.newPath,
      slotLabel: 'LarpCity - Checking Out',
      backupDir
    });
    expect(del.ok).toBe(true);
    expect(fs.existsSync(del.backupZipPath)).toBe(true);
    expect(fs.statSync(del.backupZipPath).size).toBeGreaterThan(100);
    expect(fs.existsSync(copiedFile)).toBe(false);
    // Original slot 0 untouched
    expect(fs.existsSync(slot0File)).toBe(true);
  });
});
