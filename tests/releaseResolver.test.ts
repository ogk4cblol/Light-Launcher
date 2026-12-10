import { describe, it, expect } from 'vitest';
import {
  compareVersions,
  extractRequiredBaseVersion,
  extractSha256ForAsset,
  resolveInstallPlan
} from '../electron/services/releaseResolver';
import { GitHubRelease } from '../electron/services/types';

function makeRelease(
  tag: string,
  assets: { id: number; name: string; size?: number }[],
  opts?: { prerelease?: boolean; body?: string }
): GitHubRelease {
  return {
    id: Math.floor(Math.random() * 100000),
    tag_name: tag,
    name: `LarpCity ${tag}`,
    body: opts?.body || '',
    prerelease: Boolean(opts?.prerelease),
    draft: false,
    published_at: '2026-12-08T00:00:00Z',
    html_url: `https://github.com/larpcity/larp/releases/tag/${tag}`,
    assets: assets.map((a) => ({
      id: a.id,
      name: a.name,
      size: a.size ?? 10000000,
      browser_download_url: `https://github.com/larpcity/larp/releases/download/${tag}/${a.name}`
    }))
  };
}

describe('Intelligent LarpCity Release Resolver', () => {
  it('compares semantic and prerelease versions accurately', () => {
    expect(compareVersions('v1.3.1', 'v1.3.1-rc.3')).toBeGreaterThan(0);
    expect(compareVersions('v1.3.1-rc.3', 'v1.3.1-rc.2')).toBeGreaterThan(0);
    expect(compareVersions('v1.3.0', 'v1.2.4')).toBeGreaterThan(0);
  });

  it('resolves FULL -> intermediate UPDATE -> standalone EXE chain in strict order', () => {
    const releases: GitHubRelease[] = [
      makeRelease('v1.3.2', [{ id: 3, name: 'larp-v1.3.2-windows-nvidia.exe', size: 8_000_000 }]),
      makeRelease('v1.3.1', [{ id: 2, name: 'larp-v1.3.1-windows-nvidia-UPDATE.zip', size: 25_000_000 }]),
      makeRelease('v1.3.0', [
        { id: 1, name: 'larp-v1.3.0-windows-nvidia-FULL.zip', size: 250_000_000 },
        { id: 99, name: 'Source-code.tar.gz', size: 10_000_000 }
      ])
    ];

    const plan = resolveInstallPlan(releases, { gpuVendor: 'nvidia', channel: 'stable' });
    expect(plan.resolvable).toBe(true);
    expect(plan.baseVersion).toBe('v1.3.0');
    expect(plan.targetVersion).toBe('v1.3.2');
    expect(plan.steps.map((s) => `${s.releaseTag}:${s.kind}`)).toEqual([
      'v1.3.0:full',
      'v1.3.1:update',
      'v1.3.2:exe'
    ]);
  });

  it('never mixes incompatible GPU builds (AMD vs NVIDIA)', () => {
    const releases: GitHubRelease[] = [
      makeRelease('v1.3.1', [{ id: 2, name: 'larp-v1.3.1-windows-amd-UPDATE.zip' }]),
      makeRelease('v1.3.0', [{ id: 1, name: 'larp-v1.3.0-windows-nvidia-FULL.zip' }])
    ];

    const amdPlan = resolveInstallPlan(releases, { gpuVendor: 'amd', channel: 'stable' });
    expect(amdPlan.resolvable).toBe(false);
    expect(amdPlan.errorReason).toMatch(/no compatible AMD FULL base/i);
  });

  it('honors explicit base version prerequisite in release notes', () => {
    expect(extractRequiredBaseVersion('Requires v1.2.4 full build.')).toBe('v1.2.4');
    const releases: GitHubRelease[] = [
      makeRelease(
        'v1.3.1',
        [{ id: 3, name: 'larp-v1.3.1-windows-nvidia-UPDATE.zip' }],
        { body: 'Hotfix update. Requires v1.2.4 full build.' }
      ),
      makeRelease('v1.3.0', [{ id: 2, name: 'larp-v1.3.0-windows-nvidia-FULL.zip' }]),
      makeRelease('v1.2.4', [{ id: 1, name: 'larp-v1.2.4-windows-nvidia-FULL.zip' }])
    ];

    const plan = resolveInstallPlan(releases, { gpuVendor: 'nvidia', channel: 'stable' });
    expect(plan.resolvable).toBe(true);
    expect(plan.baseVersion).toBe('v1.2.4');
    expect(plan.steps[0].releaseTag).toBe('v1.2.4');
  });

  it('filters experimental releases in stable channel and includes them in experimental channel', () => {
    const releases: GitHubRelease[] = [
      makeRelease('v1.3.1-rc.3', [{ id: 2, name: 'larp-v1.3.1-rc.3-windows-nvidia-FULL.zip' }], { prerelease: true }),
      makeRelease('v1.3.0', [{ id: 1, name: 'larp-v1.3.0-windows-nvidia-FULL.zip' }])
    ];

    const stable = resolveInstallPlan(releases, { gpuVendor: 'nvidia', channel: 'stable' });
    expect(stable.targetVersion).toBe('v1.3.0');

    const exp = resolveInstallPlan(releases, { gpuVendor: 'nvidia', channel: 'experimental' });
    expect(exp.targetVersion).toBe('v1.3.1-rc.3');
  });

  it('extracts published SHA-256 hashes from release notes', () => {
    const hash = 'cb992ae9a72b8b2f34d681796bf3fdd59bf88f9ea70cad04a57653709dac1081';
    const body = `larp.exe SHA-256: ${hash.toUpperCase()}`;
    expect(extractSha256ForAsset(body, 'larp.exe')).toBe(hash);
  });

  it('handles empty releases list gracefully', () => {
    const plan = resolveInstallPlan([], { gpuVendor: 'nvidia', channel: 'stable' });
    expect(plan.resolvable).toBe(false);
    expect(plan.errorReason).toMatch(/No binary releases/i);
  });
});
