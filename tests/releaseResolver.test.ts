import { describe, it, expect } from 'vitest';
import {
  buildReleaseCatalog,
  compareVersions,
  extractRequiredBaseVersion,
  extractSha256ForAsset,
  resolveInstallPlan
} from '../electron/services/releaseResolver';
import { GitHubRelease } from '../electron/services/types';

function makeRelease(
  tag: string,
  assets: { id: number; name: string; size?: number }[],
  opts?: { prerelease?: boolean; body?: string; name?: string; published_at?: string }
): GitHubRelease {
  return {
    id: Math.floor(Math.random() * 100000),
    tag_name: tag,
    name: opts?.name || `LarpCity ${tag}`,
    body: opts?.body || '',
    prerelease: Boolean(opts?.prerelease),
    draft: false,
    published_at: opts?.published_at || '2026-12-08T00:00:00Z',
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

  it('keeps multi-platform LarpCity v1.3.0 (NVIDIA, AMD and Linux) as Latest Stable and ignores v1.3.1-rc.3 pre-release', () => {
    const releases: GitHubRelease[] = [
      makeRelease(
        'v1.3.1-rc.3',
        [{ id: 10, name: 'larp-v1.3.1-rc.3-windows-FULL.zip' }],
        { prerelease: true, name: 'LarpCity v1.3.1 RC 3', published_at: '2026-12-08T00:00:00Z' }
      ),
      makeRelease(
        'v1.3.0',
        [
          { id: 11, name: 'larp-v1.3.0-windows-FULL.zip' },
          { id: 12, name: 'larp-v1.3.0-amd-windows-amd-FULL.zip' },
          { id: 13, name: 'larp-v1.3.0-linux-FULL.tar.gz' }
        ],
        {
          prerelease: false,
          name: 'LarpCity v1.3.0 - NVIDIA, AMD and Linux',
          published_at: '2026-12-07T00:00:00Z'
        }
      )
    ];

    const stablePlan = resolveInstallPlan(releases, { gpuVendor: 'nvidia', channel: 'stable' });
    expect(stablePlan.resolvable).toBe(true);
    expect(stablePlan.targetVersion).toBe('v1.3.0');
    expect(stablePlan.steps[0].assetName).toBe('larp-v1.3.0-windows-FULL.zip');

    // Explicit version pick still allows installing v1.3.1-rc.3
    const manualPre = resolveInstallPlan(releases, {
      gpuVendor: 'nvidia',
      channel: 'experimental',
      targetVersion: 'v1.3.1-rc.3'
    });
    expect(manualPre.resolvable).toBe(true);
    expect(manualPre.targetVersion).toBe('v1.3.1-rc.3');
  });

  it('resolves iceboerg00/larp-amd mixed calendar & semver tags (amd-4.6.1 over v2026.12.06-amd-4.5.1) and excludes prereleases on stable', () => {
    const releases: GitHubRelease[] = [
      makeRelease('amd-4.6.1', [{ id: 21, name: 'larp-amd-4.6.1.zip' }], {
        prerelease: false,
        published_at: '2026-12-09T12:00:00Z'
      }),
      makeRelease('amd-4.6', [{ id: 22, name: 'larp-amd-4.6.zip' }], {
        prerelease: false,
        published_at: '2026-12-08T12:00:00Z'
      }),
      makeRelease('v2026.12.06-amd-4.5.1', [{ id: 23, name: 'larp-amd-4.5.1.zip' }], {
        prerelease: false,
        published_at: '2026-12-06T12:00:00Z'
      }),
      makeRelease('v2026.12.06-amd-4.3-test1', [{ id: 24, name: 'larp-amd-4.3-test1.zip' }], {
        prerelease: true,
        published_at: '2026-12-05T12:00:00Z'
      })
    ];

    const plan = resolveInstallPlan(releases, { gpuVendor: 'amd', channel: 'stable' });
    expect(plan.resolvable).toBe(true);
    expect(plan.targetVersion).toBe('amd-4.6.1');

    const catalog = buildReleaseCatalog(releases, 'amd');
    expect(catalog[0].tagName).toBe('amd-4.6.1');
    expect(catalog[0].isLatestStable).toBe(true);
    expect(catalog[1].tagName).toBe('v2026.12.06-amd-4.3-test1');
    expect(catalog[1].isLatestPrerelease).toBe(true);
    expect(catalog.map((c) => c.tagName)).toEqual([
      'amd-4.6.1',
      'v2026.12.06-amd-4.3-test1',
      'amd-4.6',
      'v2026.12.06-amd-4.5.1'
    ]);

    // Explicit older version install works cleanly
    const olderPlan = resolveInstallPlan(releases, {
      gpuVendor: 'amd',
      channel: 'experimental',
      targetVersion: 'v2026.12.06-amd-4.5.1'
    });
    expect(olderPlan.resolvable).toBe(true);
    expect(olderPlan.targetVersion).toBe('v2026.12.06-amd-4.5.1');
  });
});
