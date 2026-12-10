import {
  ClassifiedAsset,
  GitHubAsset,
  GitHubRelease,
  GpuVendor,
  InstallPlan,
  InstallStep,
  PackageKind,
  ReleaseChannel,
  RuntimeReleaseOption
} from './types';

const GITHUB_API_BASE = 'https://api.github.com';
const USER_AGENT = 'Light-Launcher/1.5.0 (+https://github.com/ogk4cblol/Light-Launcher)';
const RELEASE_CACHE_TTL_MS = 90_000;

const releaseCache = new Map<
  string,
  { fetchedAt: number; releases: GitHubRelease[]; rateLimited: boolean; error: string | null }
>();

/**
 * Simple semver-aware comparator for LarpCity tags (e.g. v1.3.1-rc.3 vs v1.3.0 vs v1.2.4).
 */
export function parseVersionTuple(tag: string): {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
} {
  const clean = tag.trim().replace(/^v/i, '');
  const m = clean.match(/^(\d+)\.(\d+)(?:\.(\d+))?(?:[-.](.+))?$/);
  if (!m) {
    return { major: 0, minor: 0, patch: 0, prerelease: clean };
  }
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3] || 0),
    prerelease: (m[4] || '').toLowerCase()
  };
}

export function compareVersions(a: string, b: string): number {
  const va = parseVersionTuple(a);
  const vb = parseVersionTuple(b);
  if (va.major !== vb.major) return va.major - vb.major;
  if (va.minor !== vb.minor) return va.minor - vb.minor;
  if (va.patch !== vb.patch) return va.patch - vb.patch;
  // Stable release > prerelease of same base version
  if (!va.prerelease && vb.prerelease) return 1;
  if (va.prerelease && !vb.prerelease) return -1;
  return va.prerelease.localeCompare(vb.prerelease, undefined, { numeric: true });
}

export function detectAssetGpuVendor(
  name: string,
  releaseName = '',
  releaseTag = ''
): GpuVendor | 'any' {
  const assetLower = name.toLowerCase();
  if (/\bamd\b|radeon|-amd[_.-]|_amd\b/.test(assetLower)) return 'amd';
  if (/\bintel\b|\barc\b|-arc[_.-]|_arc\b/.test(assetLower)) return 'intel';
  if (/nvidia|\bnv[-_]/.test(assetLower)) return 'nvidia';

  const tagLower = releaseTag.toLowerCase();
  if (/\bamd\b|radeon|-amd\b/.test(tagLower)) return 'amd';
  if (/\bintel\b|\barc\b|-arc\b/.test(tagLower)) return 'intel';
  if (/nvidia|\bnv-/.test(tagLower)) return 'nvidia';

  // Only inspect release title if it targets a single vendor (ignore multi-platform titles like "NVIDIA, AMD and Linux")
  const titleLower = releaseName.toLowerCase();
  const hasAmd = /\bamd\b|radeon/.test(titleLower);
  const hasIntel = /\bintel\b|\barc\b/.test(titleLower);
  const hasNvidia = /nvidia/.test(titleLower);
  const vendorCount = (hasAmd ? 1 : 0) + (hasIntel ? 1 : 0) + (hasNvidia ? 1 : 0);
  if (vendorCount === 1) {
    if (hasAmd) return 'amd';
    if (hasIntel) return 'intel';
    if (hasNvidia) return 'nvidia';
  }
  return 'any';
}

export function classifyAssetKind(assetName: string, releaseBody: string): PackageKind {
  const lower = assetName.toLowerCase();
  if (
    lower.includes('source') ||
    lower.endsWith('.tar.gz') ||
    lower.endsWith('.tar.xz') ||
    lower.endsWith('-src.zip') ||
    lower.endsWith('.sha256') ||
    lower.endsWith('.sig') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md')
  ) {
    return 'source';
  }
  if (lower.endsWith('.exe')) {
    return 'exe';
  }
  if (lower.endsWith('.zip') || lower.endsWith('.7z')) {
    if (lower.includes('update') || lower.includes('patch') || lower.includes('hotfix')) {
      return 'update';
    }
    if (lower.includes('full') || lower.includes('complete') || lower.includes('bundle')) {
      return 'full';
    }
    const bodyLower = (releaseBody || '').toLowerCase();
    if (
      bodyLower.includes('update only') ||
      bodyLower.includes('requires full') ||
      bodyLower.includes('extract over')
    ) {
      return 'update';
    }
    return 'full';
  }
  return 'unknown';
}

/**
 * Extracts prerequisite version mentioned in release notes (e.g. "requires v1.2.4", "base: v1.3.0").
 */
export function extractRequiredBaseVersion(releaseBody: string): string | null {
  if (!releaseBody) return null;
  const patterns = [
    /requires?\s+(?:full\s+|base\s+)?(?:build\s+|package\s+)?(v?\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?)/i,
    /base(?:\s+version)?:\s*(v?\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?)/i,
    /on\s+top\s+of\s+(v?\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?)/i,
    /extract\s+over\s+(v?\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?)/i
  ];
  for (const rx of patterns) {
    const m = releaseBody.match(rx);
    if (m && m[1]) {
      return m[1].startsWith('v') || m[1].startsWith('V') ? m[1] : `v${m[1]}`;
    }
  }
  return null;
}

/**
 * Extracts published SHA-256 checksum for a given filename (or larp.exe) from release notes or GitHub asset digest.
 */
export function extractSha256ForAsset(
  releaseBody: string,
  assetName: string,
  assetDigest?: string | null
): string | null {
  if (assetDigest) {
    const dm = assetDigest.match(/^sha256:([a-fA-F0-9]{64})$/i);
    if (dm) return dm[1].toLowerCase();
  }
  if (!releaseBody) return null;
  const escaped = assetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx1 = new RegExp(`([a-fA-F0-9]{64})\\s+\\*?${escaped}`, 'i');
  const rx2 = new RegExp(`${escaped}[^\\r\\n]{0,40}\\b([a-fA-F0-9]{64})\\b`, 'i');
  const m1 = releaseBody.match(rx1);
  if (m1) return m1[1].toLowerCase();
  const m2 = releaseBody.match(rx2);
  if (m2) return m2[1].toLowerCase();
  return null;
}

export function classifyReleases(releases: GitHubRelease[]): ClassifiedAsset[] {
  const results: ClassifiedAsset[] = [];
  for (const rel of releases) {
    if (rel.draft) continue;
    const tagLower = (rel.tag_name || '').toLowerCase();
    // Skip Linux/macOS-only tags (e.g. v1.3.1-linux-rc.3), but NEVER skip multi-platform releases
    // like "LarpCity v1.3.0 - NVIDIA, AMD and Linux" that contain Windows ZIP assets!
    if (
      tagLower.includes('linux') ||
      tagLower.includes('proton') ||
      tagLower.includes('macos') ||
      tagLower.includes('darwin')
    ) {
      continue;
    }

    const reqBase = extractRequiredBaseVersion(rel.body || '');
    for (const asset of rel.assets || []) {
      const kind = classifyAssetKind(asset.name, rel.body || '');
      if (kind === 'source' || kind === 'unknown') continue;
      const lower = asset.name.toLowerCase();
      if (lower.includes('linux') || lower.includes('macos') || lower.includes('darwin')) {
        continue;
      }
      const rawDigest = (asset as GitHubAsset & { digest?: string }).digest || null;
      results.push({
        releaseTag: rel.tag_name,
        releaseName: rel.name || rel.tag_name,
        publishedAt: rel.published_at,
        prerelease: Boolean(rel.prerelease) || /-(rc|alpha|beta|test|pre)/i.test(rel.tag_name),
        releaseBody: rel.body || '',
        htmlUrl: rel.html_url,
        asset,
        kind,
        gpuVendor: detectAssetGpuVendor(asset.name, rel.name || '', rel.tag_name || ''),
        requiredBaseVersion: reqBase,
        expectedSha256: extractSha256ForAsset(rel.body || '', asset.name, rawDigest)
      });
    }
  }
  return results;
}

export function buildReleaseCatalog(
  releases: GitHubRelease[],
  gpuVendor: GpuVendor | 'any' = 'any'
): RuntimeReleaseOption[] {
  const classified = classifyReleases(releases);
  const matching =
    gpuVendor === 'any'
      ? classified
      : classified.filter((item) => gpuMatches(item.gpuVendor, gpuVendor));

  // Group by releaseTag, preferring FULL zip asset per tag
  const byTag = new Map<string, ClassifiedAsset>();
  for (const item of matching) {
    const key = item.releaseTag.toLowerCase();
    const existing = byTag.get(key);
    if (!existing || (existing.kind !== 'full' && item.kind === 'full')) {
      byTag.set(key, item);
    }
  }

  const unique = Array.from(byTag.values()).sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (ta && tb && Math.abs(tb - ta) > 60_000) return tb - ta;
    return compareVersions(b.releaseTag, a.releaseTag);
  });

  const latestStableTag = unique.find((r) => !r.prerelease)?.releaseTag.toLowerCase() || null;
  const latestPreTag =
    unique.find((r) => r.prerelease && !/-test\d*\b/i.test(r.releaseTag))?.releaseTag.toLowerCase() ||
    unique.find((r) => r.prerelease)?.releaseTag.toLowerCase() ||
    null;

  const options: RuntimeReleaseOption[] = unique.map((item) => ({
    tagName: item.releaseTag,
    name: item.releaseName,
    prerelease: item.prerelease,
    isLatestStable: item.releaseTag.toLowerCase() === latestStableTag,
    isLatestPrerelease: item.releaseTag.toLowerCase() === latestPreTag,
    publishedAt: item.publishedAt,
    htmlUrl: item.htmlUrl,
    assetName: item.asset.name,
    sizeBytes: item.asset.size,
    body: item.releaseBody
  }));

  // Order: Latest Stable first, Latest Pre-Release second, then remaining newest-first
  return options.sort((a, b) => {
    if (a.isLatestStable !== b.isLatestStable) return a.isLatestStable ? -1 : 1;
    if (a.isLatestPrerelease !== b.isLatestPrerelease) return a.isLatestPrerelease ? -1 : 1;
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (ta && tb && Math.abs(tb - ta) > 60_000) return tb - ta;
    return compareVersions(b.tagName, a.tagName);
  });
}

function gpuMatches(assetGpu: GpuVendor | 'any', targetGpu: GpuVendor): boolean {
  if (assetGpu === 'any') return true;
  if (targetGpu === 'unknown') return assetGpu === 'nvidia';
  return assetGpu === targetGpu;
}

/**
 * Intelligent dependency-aware installation plan resolver.
 * Resolves FULL -> intermediate UPDATE(s) -> target UPDATE / standalone exe in strict order,
 * never mixing incompatible GPU builds, and refusing to guess if no compatible FULL base exists.
 */
export function resolveInstallPlan(
  releases: GitHubRelease[],
  options: {
    gpuVendor: GpuVendor;
    channel: ReleaseChannel;
    targetVersion?: string;
    installedBaseVersion?: string | null;
    installedGpuVendor?: GpuVendor | null;
  }
): InstallPlan {
  const { gpuVendor, channel, targetVersion, installedBaseVersion, installedGpuVendor } = options;
  const warnings: string[] = [];

  if (!releases || releases.length === 0) {
    return {
      resolvable: false,
      targetVersion: targetVersion || '',
      baseVersion: null,
      gpuVendor,
      prerelease: false,
      steps: [],
      totalDownloadBytes: 0,
      warnings,
      errorReason:
        'No binary releases could be fetched from GitHub right now. Check your internet connection and click Check for Updates to retry.',
      releaseNotes: '',
      publishedAt: '',
      htmlUrl: ''
    };
  }

  const allClassified = classifyReleases(releases);
  const channelFiltered = allClassified.filter((item) => {
    if (targetVersion && item.releaseTag.toLowerCase() === targetVersion.toLowerCase()) {
      return true;
    }
    if (channel === 'stable' && item.prerelease) return false;
    return true;
  });

  // Strict stable default: only match non-prerelease builds on 'stable' channel.
  // Pre-releases are NEVER selected automatically unless explicitly chosen via targetVersion or experimental channel.
  const gpuCompatible = channelFiltered.filter((item) => gpuMatches(item.gpuVendor, gpuVendor));

  if (gpuCompatible.length === 0) {
    return {
      resolvable: false,
      targetVersion: targetVersion || '',
      baseVersion: null,
      gpuVendor,
      prerelease: false,
      steps: [],
      totalDownloadBytes: 0,
      warnings,
      errorReason: `No compatible ${gpuVendor.toUpperCase()} Windows builds were found in the ${channel} channel on GitHub.`,
      releaseNotes: '',
      publishedAt: '',
      htmlUrl: ''
    };
  }

  // Sort newest first (handle mixed calendar vs semver tag schemes like iceboerg00/larp-amd via publishedAt)
  const kindRank = (k: PackageKind) => (k === 'full' ? 3 : k === 'update' ? 2 : 1);
  const sorted = [...gpuCompatible].sort((a, b) => {
    const majorA = Number((a.releaseTag.match(/\d+/) || ['0'])[0]);
    const majorB = Number((b.releaseTag.match(/\d+/) || ['0'])[0]);
    const mixedCalendarVsSemver = (majorA >= 2020 && majorB < 100) || (majorB >= 2020 && majorA < 100);
    if (mixedCalendarVsSemver && a.publishedAt && b.publishedAt) {
      const diff = Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
      if (Math.abs(diff) > 60_000) return diff;
    }
    const cmp = compareVersions(b.releaseTag, a.releaseTag);
    if (cmp !== 0) return cmp;
    return kindRank(b.kind) - kindRank(a.kind);
  });

  const targetAsset = targetVersion
    ? sorted.find((i) => i.releaseTag.toLowerCase() === targetVersion.toLowerCase())
    : sorted[0];

  if (!targetAsset) {
    return {
      resolvable: false,
      targetVersion: targetVersion || '',
      baseVersion: null,
      gpuVendor,
      prerelease: false,
      steps: [],
      totalDownloadBytes: 0,
      warnings,
      errorReason: `Requested version ${targetVersion} has no compatible ${gpuVendor.toUpperCase()} Windows asset.`,
      releaseNotes: '',
      publishedAt: '',
      htmlUrl: ''
    };
  }

  const steps: InstallStep[] = [];
  const toStep = (order: number, item: ClassifiedAsset): InstallStep => ({
    order,
    releaseTag: item.releaseTag,
    assetName: item.asset.name,
    downloadUrl: item.asset.browser_download_url,
    size: item.asset.size,
    kind: item.kind,
    gpuVendor: item.gpuVendor,
    expectedSha256: item.expectedSha256,
    assetId: item.asset.id
  });

  // Case 1: Target release itself has a FULL package
  if (targetAsset.kind === 'full') {
    steps.push(toStep(1, targetAsset));
    return {
      resolvable: true,
      targetVersion: targetAsset.releaseTag,
      baseVersion: targetAsset.releaseTag,
      gpuVendor,
      prerelease: targetAsset.prerelease,
      steps,
      totalDownloadBytes: targetAsset.asset.size,
      warnings,
      errorReason: null,
      releaseNotes: targetAsset.releaseBody,
      publishedAt: targetAsset.publishedAt,
      htmlUrl: targetAsset.htmlUrl
    };
  }

  // Case 2: Target is an UPDATE or standalone EXE -> must resolve FULL base + any intermediate updates
  const allGpuCompatible = allClassified.filter((item) => gpuMatches(item.gpuVendor, gpuVendor));
  const fullPackages = allGpuCompatible
    .filter((i) => i.kind === 'full' && compareVersions(i.releaseTag, targetAsset.releaseTag) <= 0)
    .sort((a, b) => compareVersions(b.releaseTag, a.releaseTag));

  let chosenBase: ClassifiedAsset | undefined;
  if (targetAsset.requiredBaseVersion) {
    chosenBase = fullPackages.find(
      (f) => f.releaseTag.toLowerCase() === targetAsset.requiredBaseVersion!.toLowerCase()
    );
    if (!chosenBase) {
      return {
        resolvable: false,
        targetVersion: targetAsset.releaseTag,
        baseVersion: null,
        gpuVendor,
        prerelease: targetAsset.prerelease,
        steps: [],
        totalDownloadBytes: 0,
        warnings,
        errorReason: `Release ${targetAsset.releaseTag} explicitly requires base version ${targetAsset.requiredBaseVersion}, which was not found among compatible ${gpuVendor.toUpperCase()} FULL packages.`,
        releaseNotes: targetAsset.releaseBody,
        publishedAt: targetAsset.publishedAt,
        htmlUrl: targetAsset.htmlUrl
      };
    }
  } else {
    chosenBase = fullPackages[0];
  }

  const canReuseInstalledBase =
    Boolean(installedBaseVersion) &&
    (!installedGpuVendor || installedGpuVendor === gpuVendor) &&
    chosenBase &&
    compareVersions(installedBaseVersion!, chosenBase.releaseTag) >= 0 &&
    compareVersions(installedBaseVersion!, targetAsset.releaseTag) < 0;

  if (!chosenBase && !canReuseInstalledBase) {
    return {
      resolvable: false,
      targetVersion: targetAsset.releaseTag,
      baseVersion: null,
      gpuVendor,
      prerelease: targetAsset.prerelease,
      steps: [],
      totalDownloadBytes: 0,
      warnings,
      errorReason: `Release ${targetAsset.releaseTag} is an ${targetAsset.kind.toUpperCase()} package, but no compatible ${gpuVendor.toUpperCase()} FULL base package exists in upstream releases to build from.`,
      releaseNotes: targetAsset.releaseBody,
      publishedAt: targetAsset.publishedAt,
      htmlUrl: targetAsset.htmlUrl
    };
  }

  let order = 1;
  if (!canReuseInstalledBase && chosenBase) {
    steps.push(toStep(order++, chosenBase));
  }

  if (targetAsset.kind === 'exe' && chosenBase) {
    const intermediateUpdates = allGpuCompatible
      .filter(
        (i) =>
          i.kind === 'update' &&
          compareVersions(i.releaseTag, chosenBase!.releaseTag) > 0 &&
          compareVersions(i.releaseTag, targetAsset.releaseTag) < 0
      )
      .sort((a, b) => compareVersions(a.releaseTag, b.releaseTag));
    if (intermediateUpdates.length > 0) {
      const latestIntermediate = intermediateUpdates[intermediateUpdates.length - 1];
      steps.push(toStep(order++, latestIntermediate));
      warnings.push(
        `Included intermediate update ${latestIntermediate.releaseTag} before applying standalone executable ${targetAsset.releaseTag}.`
      );
    }
  }

  steps.push(toStep(order++, targetAsset));

  return {
    resolvable: true,
    targetVersion: targetAsset.releaseTag,
    baseVersion: chosenBase ? chosenBase.releaseTag : installedBaseVersion || null,
    gpuVendor,
    prerelease: targetAsset.prerelease,
    steps,
    totalDownloadBytes: steps.reduce((sum, s) => sum + s.size, 0),
    warnings,
    errorReason: null,
    releaseNotes: targetAsset.releaseBody,
    publishedAt: targetAsset.publishedAt,
    htmlUrl: targetAsset.htmlUrl
  };
}

/**
 * Parses tags and titles from GitHub's zero-rate-limit releases.atom feed.
 */
function parseReleasesAtom(xml: string): Array<{ tag: string; title: string; updated: string }> {
  const entries: Array<{ tag: string; title: string; updated: string }> = [];
  const entryRx = /<entry>([\s\S]*?)<\/entry>/gi;
  let m: RegExpExecArray | null;
  while ((m = entryRx.exec(xml)) !== null) {
    const block = m[1];
    const linkMatch = block.match(/href="https:\/\/github\.com\/[^"]+\/releases\/tag\/([^"]+)"/i);
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const updatedMatch = block.match(/<updated>([^<]+)<\/updated>/i);
    if (linkMatch && linkMatch[1]) {
      const tag = decodeURIComponent(linkMatch[1]);
      entries.push({
        tag,
        title: (titleMatch?.[1] || tag).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim(),
        updated: updatedMatch?.[1] || new Date().toISOString()
      });
    }
  }
  return entries;
}

/**
 * Fallback HTML asset resolver using GitHub's public expanded_assets fragment
 * when REST API is rate-limited or omits releases from the list endpoint.
 */
async function fetchExpandedAssetsRelease(
  repoSlug: string,
  tag: string,
  title: string,
  updated: string
): Promise<GitHubRelease | null> {
  try {
    const res = await fetch(
      `https://github.com/${repoSlug}/releases/expanded_assets/${encodeURIComponent(tag)}`,
      {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        signal: AbortSignal.timeout(10_000)
      }
    );
    if (!res.ok) return null;
    const html = await res.text();
    const escapedSlug = repoSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hrefRx = new RegExp(`href="(/${escapedSlug}/releases/download/[^"]+)"`, 'gi');
    const assets: GitHubAsset[] = [];
    const seen = new Set<string>();
    let m: RegExpExecArray | null;
    let fakeId = 1;
    while ((m = hrefRx.exec(html)) !== null) {
      const relHref = m[1];
      const fullUrl = `https://github.com${relHref}`;
      const name = decodeURIComponent(relHref.split('/').pop() || '');
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      assets.push({
        id: fakeId++,
        name,
        size: 0,
        browser_download_url: fullUrl,
        content_type: name.endsWith('.zip') ? 'application/zip' : 'application/octet-stream'
      });
    }
    if (assets.length === 0) return null;
    return {
      id: Date.now() + Math.floor(Math.random() * 1000),
      tag_name: tag,
      name: title || tag,
      body: '',
      draft: false,
      prerelease: /-(rc|alpha|beta|test|pre)/i.test(tag),
      published_at: updated,
      html_url: `https://github.com/${repoSlug}/releases/tag/${encodeURIComponent(tag)}`,
      assets
    };
  } catch {
    return null;
  }
}

/**
 * Fetches releases from a GitHub repository with:
 * 1) 90s in-memory cache (avoids spamming GitHub API),
 * 2) Standard /releases endpoint,
 * 3) Automatic fallback to /releases/latest + releases.atom + /releases/tags/<tag>
 *    (critical for repos like larpcity/larp where /releases returns [] while /latest & /tags/<tag> serve full assets),
 * 4) Public expanded_assets HTML fallback if API rate-limited.
 */
export async function fetchGitHubReleases(
  repoSlug: string,
  maxPages = 5,
  forceRefresh = false
): Promise<{ releases: GitHubRelease[]; rateLimited: boolean; error: string | null }> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoSlug)) {
    return { releases: [], rateLimited: false, error: `Invalid GitHub repository slug: ${repoSlug}` };
  }

  const cacheKey = repoSlug.toLowerCase();
  const cached = releaseCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < RELEASE_CACHE_TTL_MS && cached.releases.length > 0) {
    return { releases: cached.releases, rateLimited: cached.rateLimited, error: cached.error };
  }

  const byTag = new Map<string, GitHubRelease>();
  let rateLimited = false;
  let nextUrl: string | null = `${GITHUB_API_BASE}/repos/${repoSlug}/releases?per_page=50`;
  let page = 0;

  try {
    while (nextUrl && page < maxPages) {
      page++;
      const res = await fetch(nextUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/vnd.github+json'
        },
        signal: AbortSignal.timeout(12_000)
      });

      if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
        rateLimited = true;
        break;
      }

      if (!res.ok) {
        break;
      }

      const data = (await res.json()) as GitHubRelease[];
      if (Array.isArray(data)) {
        for (const r of data) {
          if (r?.tag_name) byTag.set(r.tag_name.toLowerCase(), r);
        }
      }

      const linkHeader = res.headers.get('link') || '';
      const nextMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
      nextUrl = nextMatch ? nextMatch[1] : null;
    }

    // Fallback discovery: /releases/latest + public releases.atom + /releases/tags/<tag>
    // Essential when GitHub's /releases list endpoint returns [] or hits rate limits.
    if (byTag.size === 0) {
      // 1. Try /releases/latest
      if (!rateLimited) {
        try {
          const latestRes = await fetch(`${GITHUB_API_BASE}/repos/${repoSlug}/releases/latest`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(10_000)
          });
          if (latestRes.status === 403 && latestRes.headers.get('x-ratelimit-remaining') === '0') {
            rateLimited = true;
          } else if (latestRes.ok) {
            const latest = (await latestRes.json()) as GitHubRelease;
            if (latest?.tag_name) {
              byTag.set(latest.tag_name.toLowerCase(), latest);
            }
          }
        } catch {
          // continue to atom feed
        }
      }

      // 2. Fetch zero-rate-limit releases.atom feed to discover ALL recent Windows releases (including rc/AMD/Arc)
      try {
        const atomRes = await fetch(`https://github.com/${repoSlug}/releases.atom`, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/atom+xml,application/xml,text/xml' },
          signal: AbortSignal.timeout(10_000)
        });
        if (atomRes.ok) {
          const xml = await atomRes.text();
          const atomEntries = parseReleasesAtom(xml)
            .filter((e) => !/linux|macos|proton/i.test(`${e.tag} ${e.title}`))
            .slice(0, 10);

          await Promise.all(
            atomEntries.map(async (entry) => {
              const key = entry.tag.toLowerCase();
              if (byTag.has(key)) return;

              if (!rateLimited) {
                try {
                  const tagRes = await fetch(
                    `${GITHUB_API_BASE}/repos/${repoSlug}/releases/tags/${encodeURIComponent(entry.tag)}`,
                    {
                      headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' },
                      signal: AbortSignal.timeout(10_000)
                    }
                  );
                  if (tagRes.status === 403 && tagRes.headers.get('x-ratelimit-remaining') === '0') {
                    rateLimited = true;
                  } else if (tagRes.ok) {
                    const rel = (await tagRes.json()) as GitHubRelease;
                    if (rel?.tag_name) {
                      byTag.set(key, rel);
                      return;
                    }
                  }
                } catch {
                  // fall through to expanded_assets
                }
              }

              // Public HTML expanded_assets fallback (works even if GitHub API is rate-limited!)
              const expanded = await fetchExpandedAssetsRelease(repoSlug, entry.tag, entry.title, entry.updated);
              if (expanded) {
                byTag.set(key, expanded);
              }
            })
          );
        }
      } catch {
        // ignore atom errors if we already have /latest
      }
    }

    const releases = Array.from(byTag.values()).sort((a, b) => compareVersions(b.tag_name, a.tag_name));
    const result = {
      releases,
      rateLimited: rateLimited && releases.length === 0,
      error:
        releases.length === 0 && rateLimited
          ? 'GitHub API rate limit reached. Please wait a few minutes and try again.'
          : null
    };
    if (releases.length > 0) {
      releaseCache.set(cacheKey, { fetchedAt: Date.now(), ...result });
    }
    return result;
  } catch (err) {
    return {
      releases: Array.from(byTag.values()),
      rateLimited: false,
      error: `Network error contacting GitHub: ${err instanceof Error ? err.message : String(err)}`
    };
  }
}

export interface GitHubTagInfo {
  name: string;
  sha: string;
  htmlUrl: string;
}

/**
 * Fetches recent repository tags as supplementary version metadata.
 */
export async function fetchGitHubTags(
  repoSlug: string,
  limit = 15
): Promise<{ tags: GitHubTagInfo[]; error: string | null }> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoSlug)) {
    return { tags: [], error: `Invalid GitHub repository slug: ${repoSlug}` };
  }
  try {
    const res = await fetch(`${GITHUB_API_BASE}/repos/${repoSlug}/tags?per_page=${limit}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/vnd.github+json'
      },
      signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) {
      return { tags: [], error: `GitHub tags API returned HTTP ${res.status}.` };
    }
    const raw = (await res.json()) as Array<{ name: string; commit?: { sha?: string } }>;
    if (!Array.isArray(raw)) return { tags: [], error: null };
    return {
      tags: raw.map((t) => ({
        name: t.name,
        sha: t.commit?.sha?.slice(0, 7) || '',
        htmlUrl: `https://github.com/${repoSlug}/releases/tag/${encodeURIComponent(t.name)}`
      })),
      error: null
    };
  } catch (err) {
    return {
      tags: [],
      error: `Unable to fetch GitHub tags: ${err instanceof Error ? err.message : String(err)}`
    };
  }
}
