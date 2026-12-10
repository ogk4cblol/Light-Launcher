import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ConfigManager, readLarpOptionsIni, writeLarpOptionsIni } from '../electron/services/config';
import { REQUIRED_GAME_FILES, validateGameDirectory } from '../electron/services/gameValidator';
import {
  createSaveBackup,
  deleteSaveContainer,
  listSaveBackups,
  renameSaveBackup,
  restoreSaveBackup,
  scanRealSaves
} from '../electron/services/saveManager';

let tmpRoot: string;

beforeEach(() => {
  // Include spaces and Unicode characters in test paths
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'Light Launcher Test 日本語 '));
});

afterEach(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('Config, Game Validation & Real Save Management', () => {
  it('persists settings and playtime across restarts with Unicode/space paths', () => {
    const appDir = path.join(tmpRoot, 'app data');
    const cm1 = new ConfigManager(appDir);
    cm1.updateSettings({ consolePreset: 'series-s', frameRate: '40' });
    cm1.startPlaySession();
    cm1.endPlaySession('series-s', 'v1.3.1', 0);

    const cm2 = new ConfigManager(appDir);
    expect(cm2.getSettings().consolePreset).toBe('series-s');
    expect(cm2.getSettings().frameRate).toBe('40');
    expect(cm2.getPlaytime().sessions.length).toBe(1);
    cm2.resetSettings();
    expect(cm2.getSettings().consolePreset).toBe('series-x');
  });

  it('reads and writes LarpCity options.ini while preserving comments', () => {
    const larpDir = path.join(tmpRoot, 'Larp');
    fs.mkdirSync(larpDir, { recursive: true });
    fs.writeFileSync(
      path.join(larpDir, 'options.ini'),
      '; Keep this comment\r\nframe_rate = 60\r\nstream_budget = default\r\n',
      'utf8'
    );
    writeLarpOptionsIni(larpDir, '40', '2500');
    const raw = fs.readFileSync(path.join(larpDir, 'options.ini'), 'utf8');
    expect(raw).toContain('; Keep this comment');
    expect(readLarpOptionsIni(larpDir)).toEqual({ frameRate: '40', streamBudget: '2500' });
  });

  it('validates GTA VI directory and detects missing files', () => {
    const gameDir = path.join(tmpRoot, 'GTA VI');
    fs.mkdirSync(gameDir, { recursive: true });
    expect(validateGameDirectory(gameDir).valid).toBe(false);

    for (const f of REQUIRED_GAME_FILES) {
      fs.writeFileSync(path.join(gameDir, f), 'stub', 'utf8');
    }
    const res = validateGameDirectory(gameDir);
    expect(res.valid).toBe(true);
    expect(res.missingRequired).toHaveLength(0);
  });

  it('scans real Xbox Connected Storage saves, backs up to ZIP, renames, restores, and blocks edits while running', async () => {
    const larpDir = path.join(tmpRoot, 'Larp Runtime');
    const backupDir = path.join(tmpRoot, 'Backups');
    const containerDir = path.join(
      larpDir,
      'data',
      '7952987A',
      'saves',
      '0009000000000001',
      '00000000-0000-0000-0000-00007952987a',
      'Player~333dc56ddffd8ea0'
    );
    fs.mkdirSync(path.join(containerDir, 'v1'), { recursive: true });
    fs.writeFileSync(path.join(containerDir, 'v1', '0'), 'save-payload-v1');
    fs.writeFileSync(path.join(containerDir, 'v1', 'manifest'), 'manifest-v1');

    const scanned = scanRealSaves(larpDir);
    expect(scanned.saves).toHaveLength(1);
    expect(scanned.saves[0].saveType).toBe('player-save');
    expect(scanned.saves[0].hasManifest).toBe(true);

    const backup = await createSaveBackup({
      larpDir,
      backupDir,
      reason: 'unit-test',
      runtimeVersion: 'v1.3.1',
      consolePreset: 'series-s'
    });
    expect(fs.existsSync(backup.zipPath)).toBe(true);
    expect(listSaveBackups(backupDir)).toHaveLength(1);

    const renamed = renameSaveBackup(backup.zipPath, 'My Clean Backup');
    expect(path.basename(renamed)).toBe('My Clean Backup.zip');

    // Modify active save, then block restore while gameRunning=true, then restore cleanly
    fs.writeFileSync(path.join(containerDir, 'v1', '0'), 'corrupted-payload');
    await expect(
      restoreSaveBackup({
        zipPath: renamed,
        larpDir,
        backupDir,
        runtimeVersion: 'v1.3.1',
        consolePreset: 'series-s',
        gameRunning: true
      })
    ).rejects.toThrow(/while the game is running/i);

    await restoreSaveBackup({
      zipPath: renamed,
      larpDir,
      backupDir,
      runtimeVersion: 'v1.3.1',
      consolePreset: 'series-s',
      gameRunning: false
    });
    expect(fs.readFileSync(path.join(containerDir, 'v1', '0'), 'utf8')).toBe('save-payload-v1');

    expect(() => deleteSaveContainer(containerDir, true)).toThrow(/while the game is running/i);
  });
});
