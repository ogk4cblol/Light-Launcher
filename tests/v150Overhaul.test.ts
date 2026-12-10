import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { detectAssetGpuVendor, resolveInstallPlan } from '../electron/services/releaseResolver';
import { redactPrivateHost } from '../electron/services/launcherUpdater';
import { DiagnosticsService } from '../electron/services/diagnostics';
import { sanitizeNotificationText } from '../src/components/ui/ToastCenter';
import { GitHubRelease } from '../electron/services/types';

describe('Light Launcher v1.5.0 Overhaul Verification', () => {
  it('matches NVIDIA, AMD, and Intel Arc LarpCity assets across tag/release names', () => {
    expect(detectAssetGpuVendor('larp-v1.3.1-rc.3-windows-FULL.zip', 'LarpCity v1.3.1-rc.3', 'v1.3.1-rc.3')).toBe('any');
    expect(detectAssetGpuVendor('larp-v1.3.0-windows-FULL.zip', 'LarpCity v1.3.0 - Windows NVIDIA', 'v1.3.0')).toBe('nvidia');
    expect(detectAssetGpuVendor('larp-v1.3.1-amd-rc.3-windows-FULL.zip', 'LarpCity v1.3.1-amd-rc.3', 'v1.3.1-amd-rc.3')).toBe('amd');
    expect(detectAssetGpuVendor('larp-v1.3.1-arc-rc.3-windows-FULL.zip', 'LarpCity v1.3.1-arc-rc.3', 'v1.3.1-arc-rc.3')).toBe('intel');
    expect(detectAssetGpuVendor('larp-v1.3.0-windows-FULL.zip', 'LarpCity v1.3.0 - Windows AMD', 'v1.3.0-amd')).toBe('amd');
  });

  it('resolves direct GitHub LarpCity FULL install plan from larpcity/larp releases', () => {
    const mockReleases: GitHubRelease[] = [
      {
        id: 1,
        tag_name: 'v1.3.0',
        name: 'LarpCity v1.3.0',
        body: 'Stable release',
        prerelease: false,
        draft: false,
        published_at: '2026-12-09T00:00:00Z',
        html_url: 'https://github.com/larpcity/larp/releases/tag/v1.3.0',
        assets: [
          {
            name: 'larp-v1.3.0-windows-FULL.zip',
            browser_download_url: 'https://github.com/larpcity/larp/releases/download/v1.3.0/larp-v1.3.0-windows-FULL.zip',
            size: 120_000_000,
            content_type: 'application/zip'
          }
        ]
      }
    ];

    const plan = resolveInstallPlan(mockReleases, {
      gpuVendor: 'nvidia',
      installedVersion: null,
      channel: 'stable'
    });
    expect(plan.resolvable).toBe(true);
    expect(plan.targetVersion).toBe('v1.3.0');
    expect(plan.steps.length).toBe(1);
    expect(plan.steps[0].kind).toBe('full');
  });

  it('redacts private update hostnames and raw IPs from UI, toasts, updater errors, and diagnostics', () => {
    expect(redactPrivateHost('Fetch failed https://srv1693341.hstgr.cloud/api/v1/updates')).not.toContain('hstgr.cloud');
    expect(sanitizeNotificationText('Error talking to https://srv1693341.hstgr.cloud:443/api')).not.toContain('hstgr.cloud');

    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'll-diag-scrub-'));
    try {
      const diag = new DiagnosticsService(tmp);
      const scrubbed = diag.sanitizeText('Host https://srv1693341.hstgr.cloud at 72.60.11.22 and 127.0.0.1');
      expect(scrubbed).not.toContain('hstgr.cloud');
      expect(scrubbed).not.toContain('72.60.11.22');
      expect(scrubbed).toContain('127.0.0.1');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('keeps SettingsView completely free of exposed private update server hostnames', () => {
    const settingsSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'SettingsView.tsx'), 'utf8');
    expect(settingsSrc).not.toContain('hstgr.cloud');
    expect(settingsSrc).not.toContain('Official Update API Endpoint');
  });

  it('prioritizes Downloads/larpc, portal-renders CustomSelect, and exposes PC/Xbox/PS5 tabs in Save Editor', () => {
    const larpSrc = fs.readFileSync(path.join(__dirname, '..', 'electron', 'services', 'larpManager.ts'), 'utf8');
    expect(larpSrc).toContain("'larpc'");

    const selectSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'ui', 'CustomSelect.tsx'), 'utf8');
    expect(selectSrc).toContain('createPortal');

    const seSrc = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'components', 'save-editor', 'SaveEditorWorkspace.tsx'),
      'utf8'
    );
    expect(seSrc).toContain("label: 'Xbox'");
    expect(seSrc).toContain("label: 'PS5'");
    expect(seSrc).toContain("id: 'console'");
    expect(seSrc).toContain("id: 'backups'");

    const consolePanelSrc = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'components', 'save-editor', 'panels', 'ConsoleTransferPanel.tsx'),
      'utf8'
    );
    expect(consolePanelSrc).toContain('xboxSignIn');
    expect(consolePanelSrc).toContain('xboxUpload');
    expect(consolePanelSrc).toContain('ps5SignIn');
    expect(consolePanelSrc).toContain('ps5Pair');
    expect(consolePanelSrc).toContain('ps5Upload');
  });
});
