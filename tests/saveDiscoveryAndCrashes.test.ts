import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { discoverAllSaveSources, sniffSaveFileFormat } from '../electron/services/saveDiscovery';
import { DiagnosticsService } from '../electron/services/diagnostics';

describe('Save Discovery & Format Sniffing (v1.4.0)', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'll-v140-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('detects ASAV v2 PC Port save containers, PS5 Slayer/chives, JSAV, and honestly rejects unsupported formats', () => {
    const asavFile = path.join(tmpDir, '0');
    const asavBuf = Buffer.alloc(64);
    asavBuf.write('ASAV', 0, 'ascii');
    asavBuf.writeUInt32LE(2, 4);
    fs.writeFileSync(asavFile, asavBuf);
    const asavRes = sniffSaveFileFormat(asavFile);
    expect(asavRes.editable).toBe(true);
    expect(['pcport', 'xbox']).toContain(asavRes.platform);

    const jsavFile = path.join(tmpDir, 'decrypted.sav');
    const jsavBuf = Buffer.alloc(64);
    jsavBuf.write('JSAV', 0, 'ascii');
    fs.writeFileSync(jsavFile, jsavBuf);
    const jsavRes = sniffSaveFileFormat(jsavFile);
    expect(jsavRes.editable).toBe(true);
    expect(jsavRes.platform).toBe('jsav');

    const ps5File = path.join(tmpDir, 'chives.dat');
    const ps5Buf = Buffer.alloc(64);
    ps5Buf.write('SLYR', 0, 'ascii');
    fs.writeFileSync(ps5File, ps5Buf);
    const ps5Res = sniffSaveFileFormat(ps5File);
    expect(ps5Res.editable).toBe(true);
    expect(ps5Res.platform).toBe('ps5');

    const badFile = path.join(tmpDir, 'notes.bin');
    fs.writeFileSync(badFile, Buffer.from('NOT_A_GTA6_SAVE_FILE_1234567890'));
    const badRes = sniffSaveFileFormat(badFile);
    expect(badRes.editable).toBe(false);
    expect(badRes.platform).toBe('unknown');
  });

  it('discovers LarpCity, Darner, and Custom save directories with real ASAV v2 containers', () => {
    // Fake LarpCity install with data\7952987A\saves\000901F0\SARC0001~deadbeef\v1\{0,manifest}
    const larpDir = path.join(tmpDir, 'larpcity');
    const larpSaveSlot = path.join(larpDir, 'data', '7952987A', 'saves', '000901F0', 'SARC0001~deadbeef', 'v1');
    fs.mkdirSync(larpSaveSlot, { recursive: true });
    const asav = Buffer.alloc(64);
    asav.write('ASAV', 0, 'ascii');
    asav.writeUInt32LE(2, 4);
    fs.writeFileSync(path.join(larpSaveSlot, '0'), asav);
    fs.writeFileSync(path.join(larpSaveSlot, 'manifest'), Buffer.from('{"v":1}'));

    // Fake Darner install with data\7952987A\saves\000901F0\SARC0002~cafebabe\v2\{0,manifest}
    const darnerDir = path.join(tmpDir, 'darner');
    const darnerSaveSlot = path.join(darnerDir, 'data', '7952987A', 'saves', '000901F0', 'SARC0002~cafebabe', 'v2');
    fs.mkdirSync(darnerSaveSlot, { recursive: true });
    fs.writeFileSync(path.join(darnerSaveSlot, '0'), asav);
    fs.writeFileSync(path.join(darnerSaveSlot, 'manifest'), Buffer.from('{"v":2}'));

    // Fake Custom directory containing both a PS5 chives.dat and an unsupported .bin file
    const customDir = path.join(tmpDir, 'custom-saves');
    fs.mkdirSync(customDir, { recursive: true });
    const ps5Buf = Buffer.alloc(64);
    ps5Buf.write('SLYR', 0, 'ascii');
    fs.writeFileSync(path.join(customDir, 'chives.dat'), ps5Buf);
    fs.writeFileSync(path.join(customDir, 'random.bin'), Buffer.from('hello world unsupported'));

    const sources = discoverAllSaveSources({
      larpDir,
      darnerDir,
      gameDir: path.join(tmpDir, 'game'),
      versionsRootDir: path.join(tmpDir, 'versions'),
      customSaveDir: '',
      saveEditorCustomDir: customDir
    });

    const foundLarp = sources.find((s) => s.saveRoot.toLowerCase().includes(larpDir.toLowerCase()));
    expect(foundLarp).toBeDefined();
    expect(foundLarp!.runtime).toBe('larpcity');
    expect(foundLarp!.directApplySupported).toBe(true);
    expect(foundLarp!.slots.some((sl) => sl.slot === 'SARC0001' && sl.editable)).toBe(true);

    const foundDarner = sources.find((s) => s.saveRoot.toLowerCase().includes(darnerDir.toLowerCase()));
    expect(foundDarner).toBeDefined();
    expect(foundDarner!.runtime).toBe('darner');
    expect(foundDarner!.directApplySupported).toBe(true);
    expect(foundDarner!.slots.some((sl) => sl.slot === 'SARC0002' && sl.editable)).toBe(true);

    const foundCustom = sources.find((s) => s.saveRoot.toLowerCase() === customDir.toLowerCase());
    expect(foundCustom).toBeDefined();
    expect(foundCustom!.slots.some((sl) => sl.platform === 'ps5' && sl.editable)).toBe(true);
    expect(foundCustom!.slots.some((sl) => sl.displayName.includes('random.bin') && !sl.editable)).toBe(true);
  });
});

describe('Crash Log Management Safety (v1.4.0)', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'll-crash-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('deletes individual reports and clears all crash logs without ever touching game files or saves', () => {
    const appData = path.join(tmpDir, 'appdata');
    const runtimeDir = path.join(tmpDir, 'runtime');
    const logsDir = path.join(runtimeDir, 'logs');
    const savesDir = path.join(runtimeDir, 'data');
    fs.mkdirSync(appData, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
    fs.mkdirSync(savesDir, { recursive: true });

    const crashLogFile = path.join(logsDir, 'crashes.log');
    const playLogFile = path.join(logsDir, 'play.log');
    const gameFile = path.join(runtimeDir, 'game.exe');
    const saveFile = path.join(savesDir, 'important.sav');
    fs.writeFileSync(crashLogFile, 'CRASH STACK TRACE');
    fs.writeFileSync(playLogFile, 'normal play log');
    fs.writeFileSync(gameFile, 'MZ_GAME_BINARY');
    fs.writeFileSync(saveFile, 'ASAV_USER_SAVE');

    const diag = new DiagnosticsService(appData);
    diag.recordCrash({
      id: 'crash-1',
      timestamp: new Date().toISOString(),
      exitCode: -1073741819,
      runtimeVersion: '1.0.0',
      consolePreset: 'series-x',
      gpuName: 'RTX 4090',
      confirmedErrors: ['Access violation'],
      possibleCauses: [],
      suggestions: [],
      logExcerpt: 'boom',
      crashLogPath: crashLogFile
    });
    diag.recordCrash({
      id: 'crash-2',
      timestamp: new Date().toISOString(),
      exitCode: 1,
      runtimeVersion: '1.0.0',
      consolePreset: 'series-x',
      gpuName: 'RTX 4090',
      confirmedErrors: ['Device hung'],
      possibleCauses: [],
      suggestions: [],
      logExcerpt: 'dxgi hung'
    });

    expect(diag.getCrashes().length).toBe(2);

    const delOne = diag.deleteCrash('crash-2');
    expect(delOne.deleted).toBe(true);
    expect(delOne.remaining.length).toBe(1);

    const cleared = diag.clearAllCrashes({ clearRuntimeCrashLogs: true, larpDir: runtimeDir });
    expect(cleared.clearedCount).toBe(1);
    expect(cleared.removedLogFiles.length).toBe(1);
    expect(diag.getCrashes().length).toBe(0);

    // Verified crash log removed; non-crash files, game binary, and saves untouched!
    expect(fs.existsSync(crashLogFile)).toBe(false);
    expect(fs.existsSync(playLogFile)).toBe(true);
    expect(fs.existsSync(gameFile)).toBe(true);
    expect(fs.existsSync(saveFile)).toBe(true);
  });
});

describe('Light Launcher Branding & Tab Organization Invariants (v1.4.0)', () => {
  const root = path.resolve(__dirname, '..');

  it('uses Light Launcher branding for installer, window title, and keeps runtimes out of Save Editor', () => {
    const builderYml = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
    expect(builderYml).toContain('productName: Light Launcher');
    expect(builderYml).toContain('artifactName: Light-Launcher-Setup.exe');
    expect(builderYml).not.toContain('Save-Editor-Setup.exe');

    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(indexHtml).toContain('<title>Light Launcher</title>');

    const workspaceTsx = fs.readFileSync(
      path.join(root, 'src', 'components', 'save-editor', 'SaveEditorWorkspace.tsx'),
      'utf8'
    );
    expect(workspaceTsx).not.toContain('RuntimesPanel');
    expect(workspaceTsx).not.toContain("id: 'runtimes'");
  });
});
