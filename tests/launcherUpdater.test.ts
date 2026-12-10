import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { compareSemver, parseSemver, verifyReleaseSignature } from '../electron/services/launcherUpdater';
import { LauncherReleaseInfo } from '../electron/services/types';

describe('LauncherUpdater semver & cryptographic verification', () => {
  it('parses and compares semantic versions accurately (never alphabetically)', () => {
    expect(parseSemver('v1.10.0')).toEqual({ major: 1, minor: 10, patch: 0, pre: '' });
    expect(compareSemver('1.10.0', '1.2.0')).toBeGreaterThan(0);
    expect(compareSemver('1.1.0', '1.1.0-beta.1')).toBeGreaterThan(0);
    expect(compareSemver('1.0.0', '1.1.0')).toBeLessThan(0);
    expect(compareSemver('2.0.0', '2.0.0')).toBe(0);
  });

  it('rejects unsigned or tampered update manifests', () => {
    const fakeRel: LauncherReleaseInfo = {
      app: 'Light Launcher',
      version: '9.9.9',
      channel: 'stable',
      releaseNotes: 'fake',
      publishedAt: new Date().toISOString(),
      installerFileName: 'Light Launcher Setup 9.9.9.exe',
      installerUrl: 'https://example.com/fake.exe',
      sizeBytes: 123456,
      sha256: 'a'.repeat(64),
      signature: crypto.randomBytes(64).toString('base64')
    };
    expect(verifyReleaseSignature(fakeRel)).toBe(false);
  });
});
