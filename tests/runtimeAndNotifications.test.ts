import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildDarnerUninstallPreview,
  compareDarnerVersions,
  DarnerManager,
  detectDarnerInstallations
} from '../electron/services/darnerManager';
import {
  buildLarpUninstallPreview,
  detectLarpInstallations,
  safeUninstallLarp
} from '../electron/services/larpManager';
import { sanitizeNotificationText } from '../src/components/ui/ToastCenter';

describe('Darner runtime manager', () => {
  it('compares calendar version tags accurately', () => {
    expect(compareDarnerVersions('v2026.12.08.01', 'v2026.12.06.03')).toBeGreaterThan(0);
    expect(compareDarnerVersions('v2026.12.08.01', 'v2026.12.08.01')).toBe(0);
    expect(compareDarnerVersions('v2026.11.27.6', 'v2026.12.08.01')).toBeLessThan(0);
  });

  it('safely uninstalls only Darner files while preserving game files, saves, and mods', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'darner-test-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'game_scarlett_master.exe'), 'game-binary');
      fs.writeFileSync(path.join(tmpDir, 'levels.rpf'), 'rpf-data');
      fs.writeFileSync(path.join(tmpDir, 'darner.exe'), 'darner-binary');
      fs.writeFileSync(
        path.join(tmpDir, '.darner-manifest.json'),
        JSON.stringify({
          runtime: 'darner',
          version: 'v2026.12.08.01',
          installedAt: new Date().toISOString(),
          installDir: tmpDir,
          exePath: path.join(tmpDir, 'darner.exe'),
          exeSha256: 'abc',
          assetName: 'darner.exe',
          downloadUrl: 'https://example.invalid/darner.exe',
          installedFiles: ['darner.exe', 'game_scarlett_master.exe'], // even if polluted, guard protects game exe!
          installedDirs: [],
          source: 'gitea'
        })
      );

      expect(detectDarnerInstallations({ gameDir: tmpDir })).toContain(path.resolve(tmpDir));

      const preview = buildDarnerUninstallPreview(tmpDir);
      expect(preview.filesToRemove).toContain('darner.exe');
      expect(preview.preservedItems.some((p) => p.includes('game_scarlett_master.exe'))).toBe(true);

      const mgr = new DarnerManager();
      const res = mgr.uninstall({ installDir: tmpDir, onLog: () => {} });
      expect(res.removedFiles).toContain('darner.exe');
      expect(fs.existsSync(path.join(tmpDir, 'darner.exe'))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, 'game_scarlett_master.exe'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'levels.rpf'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('LarpCity safe uninstallation & auto-detection', () => {
  it('auto-detects external installations and preserves saves & configs during uninstall', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'larp-test-'));
    try {
      fs.mkdirSync(path.join(tmpDir, 'bin'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'data', '7952987A', 'saves'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'bin', 'larp.exe'), 'larp-bin');
      fs.writeFileSync(path.join(tmpDir, 'BUILD.txt'), 'v1.3.1-rc.3');
      fs.writeFileSync(path.join(tmpDir, 'options.ini'), 'frame_rate=60');
      fs.writeFileSync(path.join(tmpDir, 'data', '7952987A', 'saves', 'SARC0000'), 'save-bytes');

      expect(detectLarpInstallations(tmpDir)).toContain(path.resolve(tmpDir));

      const preview = buildLarpUninstallPreview(tmpDir);
      expect(preview.itemsToRemove).toContain('bin');
      expect(preview.itemsToRemove).not.toContain('data');
      expect(preview.itemsToRemove).not.toContain('options.ini');

      const res = safeUninstallLarp(tmpDir);
      expect(res.removedItems).toContain('bin');
      expect(fs.existsSync(path.join(tmpDir, 'bin', 'larp.exe'))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, 'data', '7952987A', 'saves', 'SARC0000'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'options.ini'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Notification text sanitization', () => {
  it('never leaks undefined, null, NaN, or raw object markers', () => {
    expect(sanitizeNotificationText('Loaded PC save slot undefined successfully.')).toBe(
      'Loaded PC save slot successfully.'
    );
    expect(sanitizeNotificationText(undefined, 'PC save loaded successfully.')).toBe('PC save loaded successfully.');
    expect(sanitizeNotificationText(null, 'Done.')).toBe('Done.');
    expect(sanitizeNotificationText('Value NaN [object Object] saved')).toBe('Value saved');
  });
});
