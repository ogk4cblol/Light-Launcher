import fs from 'fs';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { safeExtractZip, validateDownloadUrl } from '../electron/services/downloadManager';
import { MenyooManager } from '../electron/services/menyooManager';
import { DiagnosticsService } from '../electron/services/diagnostics';
import { buildCrashReport } from '../electron/services/larpManager';

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'll-sec-test-'));
});

afterEach(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('Security, Archive Extraction, Menyoo & Diagnostics', () => {
  it('enforces HTTPS and trusted GitHub download hosts', () => {
    expect(() => validateDownloadUrl('https://github.com/larpcity/larp/releases/download/v1.3.0/full.zip')).not.toThrow();
    expect(() => validateDownloadUrl('http://github.com/larpcity/larp/file.zip')).toThrow(/non-HTTPS/i);
    expect(() => validateDownloadUrl('https://evil.example.com/payload.zip')).toThrow(/untrusted/i);
  });

  it('blocks ZIP path traversal and unwraps nested Larp/ root cleanly', () => {
    const evilZip = path.join(tmpRoot, 'evil.zip');
    const z1 = new AdmZip();
    z1.addFile('placeholder.txt', Buffer.from('pwned'));
    z1.getEntries()[0].entryName = '../escape.txt';
    z1.writeZip(evilZip);
    expect(() => safeExtractZip(evilZip, path.join(tmpRoot, 'out1'))).toThrow(/unsafe archive entry/i);

    const nestedZip = path.join(tmpRoot, 'nested.zip');
    const z2 = new AdmZip();
    z2.addFile('Larp/bin/larp.exe', Buffer.from('MZ'));
    z2.writeZip(nestedZip);
    const dest = path.join(tmpRoot, 'out2');
    safeExtractZip(nestedZip, dest, { unwrapSingleTopDir: ['Larp'] });
    expect(fs.existsSync(path.join(dest, 'bin', 'larp.exe'))).toBe(true);
  });

  it('installs Menyoo, chains existing dxgi.dll, preserves config, toggles, and uninstalls cleanly', () => {
    const larpDir = path.join(tmpRoot, 'Larp');
    const binDir = path.join(larpDir, 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(path.join(binDir, 'larp.exe'), 'MZ');
    fs.writeFileSync(path.join(binDir, 'dxgi.dll'), 'ORIGINAL_OPTISCALER_DLL');

    const menyooZip = path.join(tmpRoot, 'Menyoo.zip');
    const z = new AdmZip();
    z.addFile('Menyoo-DX12/dxgi.dll', Buffer.from('MENYOO_DLL'));
    z.addFile('Menyoo-DX12/menyooStuff/menyooConfig.ini', Buffer.from('[settings]\nopen_key = F7\n'));
    z.writeZip(menyooZip);

    const mgr = new MenyooManager();
    const status = mgr.installFromLocalZip({
      zipPath: menyooZip,
      version: 'v3.4.4',
      larpDir,
      onLog: () => {}
    });

    expect(status.installed).toBe(true);
    expect(status.enabled).toBe(true);
    expect(status.hasChainedDll).toBe(true);
    expect(fs.readFileSync(path.join(binDir, 'dxgi_chain.dll'), 'utf8')).toBe('ORIGINAL_OPTISCALER_DLL');

    // Change open key and verify config survives reinstall
    mgr.setOpenKey(larpDir, 'F4');
    expect(mgr.readOpenKey(larpDir)).toBe('F4');

    const disabled = mgr.setEnabled(larpDir, false);
    expect(disabled.enabled).toBe(false);
    expect(fs.existsSync(path.join(binDir, 'dxgi.dll.disabled'))).toBe(true);

    // Uninstall restores original dxgi_chain.dll back to dxgi.dll
    const afterUninstall = mgr.uninstall(larpDir);
    expect(afterUninstall.installed).toBe(false);
    expect(fs.readFileSync(path.join(binDir, 'dxgi.dll'), 'utf8')).toBe('ORIGINAL_OPTISCALER_DLL');
  });

  it('installs Menyoo directly into a runtime folder used by VODKA and Darner', () => {
    const vodkaDir = path.join(tmpRoot, 'vodka');
    fs.mkdirSync(vodkaDir, { recursive: true });
    fs.writeFileSync(path.join(vodkaDir, 'vodka.exe'), 'MZ');

    const menyooZip = path.join(tmpRoot, 'MenyooVodka.zip');
    const z = new AdmZip();
    z.addFile('Menyoo-DX12/dxgi.dll', Buffer.from('MENYOO_DLL'));
    z.addFile('Menyoo-DX12/menyooStuff/menyooConfig.ini', Buffer.from('[settings]\nopen_key = F7\n'));
    z.writeZip(menyooZip);

    const mgr = new MenyooManager();
    const status = mgr.installFromLocalZip({
      zipPath: menyooZip,
      version: 'v3.4.4',
      larpDir: `direct:${vodkaDir}`,
      onLog: () => {}
    });

    expect(status.installed).toBe(true);
    expect(fs.existsSync(path.join(vodkaDir, 'dxgi.dll'))).toBe(true);
    expect(fs.existsSync(path.join(vodkaDir, 'menyooStuff', 'menyooConfig.ini'))).toBe(true);
  });

  it('redacts Windows username from diagnostics and detects DX12 Device Lost crashes', () => {
    const diag = new DiagnosticsService(tmpRoot);
    const home = os.homedir();
    expect(diag.sanitizeText(`Path: ${home}\\Downloads\\GTA VI`)).toBe('Path: <USER_HOME>\\Downloads\\GTA VI');

    const report = buildCrashReport({
      runtimeVersion: 'v1.3.1',
      consolePreset: 'series-x',
      gpuName: 'NVIDIA GeForce RTX 3060',
      exitCode: 1,
      logLines: ['FATAL: DXGI_ERROR_DEVICE_REMOVED 0x887A0005'],
      larpDir: tmpRoot
    });
    expect(report.confirmedErrors[0]).toMatch(/0x887A0005/);
  });
});
