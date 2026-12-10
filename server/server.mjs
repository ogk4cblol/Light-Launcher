#!/usr/bin/env node
/**
 * Light Launcher + Save Editor — Production Update API Server
 * Zero external runtime dependencies, built for 1-vCPU VPS efficiency (<30 MB RAM).
 * Syncs signed release metadata from GitHub Releases and serves semver update checks.
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const GITHUB_REPO = process.env.GITHUB_REPO || 'ogk4cblol/Light-Launcher';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GITHUB_WEBHOOK_SECRET = process.env.GITHUB_WEBHOOK_SECRET || '';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const SYNC_INTERVAL_MS = Math.max(60_000, Number(process.env.SYNC_INTERVAL_MS || 300_000));
const DATA_DIR = process.env.DATA_DIR || '/opt/light-launcher/api/data';
const CACHE_FILE = path.join(DATA_DIR, 'releases-cache.json');
const DISABLED_FILE = path.join(DATA_DIR, 'disabled-versions.json');
const MAX_BODY_BYTES = 64 * 1024;
const STARTED_AT = Date.now();

const ED25519_PUBLIC_KEY_PEM = (
  process.env.UPDATE_PUBLIC_KEY_PEM ||
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA84qNDUmqmb3r/8BbhFZysWv/ySMdhOVJ9i23GSHK5Rc=
-----END PUBLIC KEY-----`
).replace(/\\n/g, '\n');

fs.mkdirSync(DATA_DIR, { recursive: true });

function log(level, msg, meta = {}) {
  const safe = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/token|secret|password|auth|key/i.test(k)) safe[k] = '[REDACTED]';
    else safe[k] = v;
  }
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...safe }));
}

export function parseSemver(raw) {
  const cleaned = String(raw || '').trim().replace(/^v/i, '');
  const m = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] || ''
  };
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  return pa.prerelease.localeCompare(pb.prerelease, undefined, { numeric: true });
}

export function buildSignedPayload(manifest) {
  return JSON.stringify({
    app: manifest.app || 'Light Launcher',
    version: manifest.version,
    channel: manifest.channel,
    sha256: String(manifest.sha256 || '').toLowerCase(),
    sizeBytes: Number(manifest.sizeBytes || 0),
    installerFileName: manifest.installerFileName
  });
}

export function verifyManifestSignature(manifest) {
  try {
    if (!manifest || !manifest.signature || !manifest.version || !manifest.sha256) return false;
    const payload = Buffer.from(buildSignedPayload(manifest), 'utf8');
    const sig = Buffer.from(manifest.signature, 'base64');
    return crypto.verify(null, payload, ED25519_PUBLIC_KEY_PEM, sig);
  } catch {
    return false;
  }
}

// Persistent state
let disabledVersions = new Set();
try {
  if (fs.existsSync(DISABLED_FILE)) {
    const arr = JSON.parse(fs.readFileSync(DISABLED_FILE, 'utf8'));
    if (Array.isArray(arr)) disabledVersions = new Set(arr.map(String));
  }
} catch {
  // ignore
}

function saveDisabledVersions() {
  fs.writeFileSync(DISABLED_FILE, JSON.stringify([...disabledVersions], null, 2), { mode: 0o600 });
}

let cache = {
  lastSyncAt: null,
  lastSyncOk: false,
  lastSyncError: null,
  releases: []
};

try {
  if (fs.existsSync(CACHE_FILE)) {
    const loaded = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (loaded && Array.isArray(loaded.releases)) cache = loaded;
  }
} catch {
  // ignore
}

function persistCache() {
  const tmp = `${CACHE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, CACHE_FILE);
}

// Per-IP sliding window rate limiter
const rateBuckets = new Map();
function checkRateLimit(ip, bucketName, maxPerMin) {
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  let entry = rateBuckets.get(key);
  if (!entry || now - entry.windowStart > 60_000) {
    entry = { windowStart: now, count: 0 };
  }
  entry.count++;
  rateBuckets.set(key, entry);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (now - v.windowStart > 120_000) rateBuckets.delete(k);
    }
  }
  return entry.count <= maxPerMin;
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Light-Launcher-Update-API/1.0',
      Accept: 'application/vnd.github+json',
      ...headers
    },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

let syncing = false;
async function syncFromGitHub(reason = 'scheduled') {
  if (syncing) return cache;
  syncing = true;
  try {
    const headers = GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {};
    const ghReleases = await fetchJson(
      `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=25`,
      headers
    );

    const parsed = [];
    for (const rel of Array.isArray(ghReleases) ? ghReleases : []) {
      if (rel.draft) continue;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const manifestAsset = assets.find((a) => a.name === 'update-manifest.json');
      if (!manifestAsset) continue;

      try {
        const manifest = await fetchJson(manifestAsset.browser_download_url);
        if (!verifyManifestSignature(manifest)) {
          log('warn', 'Rejected unsigned or invalidly signed release manifest', { tag: rel.tag_name });
          continue;
        }
        const normName = (s) => String(s || '').toLowerCase().replace(/[\s._-]+/g, '.');
        const installerAsset = assets.find((a) => normName(a.name) === normName(manifest.installerFileName));
        const portableAsset = manifest.portableFileName
          ? assets.find((a) => normName(a.name) === normName(manifest.portableFileName))
          : null;

        if (!installerAsset) {
          log('warn', 'Release manifest installer asset missing on GitHub', {
            tag: rel.tag_name,
            expected: manifest.installerFileName
          });
          continue;
        }

        const channel = manifest.channel || (rel.prerelease ? 'beta' : 'stable');
        parsed.push({
          app: manifest.app || 'Light Launcher',
          version: manifest.version,
          tag: rel.tag_name,
          channel,
          releaseNotes: manifest.releaseNotes || rel.body || '',
          publishedAt: rel.published_at || manifest.publishedAt || new Date().toISOString(),
          os: manifest.os || ['win32'],
          arch: manifest.arch || ['x64'],
          minWindowsBuild: manifest.minWindowsBuild || 19041,
          minVersion: manifest.minVersion || '1.0.0',
          installerFileName: manifest.installerFileName,
          installerUrl: installerAsset.browser_download_url,
          artifactUrl: installerAsset.browser_download_url,
          portableUrl: portableAsset ? portableAsset.browser_download_url : null,
          htmlUrl: rel.html_url,
          sizeBytes: Number(manifest.sizeBytes || installerAsset.size),
          sha256: String(manifest.sha256).toLowerCase(),
          signature: manifest.signature,
          signatureAlgorithm: 'ed25519',
          verified: true
        });
      } catch (e) {
        log('warn', 'Failed to parse release manifest', { tag: rel.tag_name, error: String(e) });
      }
    }

    parsed.sort((a, b) => compareSemver(b.version, a.version));
    cache = {
      lastSyncAt: new Date().toISOString(),
      lastSyncOk: true,
      lastSyncError: null,
      releases: parsed
    };
    persistCache();
    log('info', 'Synchronized signed releases from GitHub', { reason, count: parsed.length });
  } catch (e) {
    cache.lastSyncOk = false;
    cache.lastSyncError = e instanceof Error ? e.message : String(e);
    log('warn', 'GitHub release sync failed (serving cached releases)', {
      reason,
      error: cache.lastSyncError
    });
  } finally {
    syncing = false;
  }
  return cache;
}

function activeReleases(channel = null) {
  return cache.releases.filter((r) => {
    if (disabledVersions.has(r.version)) return false;
    if (!channel || channel === 'all') return true;
    if (channel === 'beta') return r.channel === 'beta' || r.channel === 'stable';
    return r.channel === channel;
  });
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function sendNoContent(res) {
  res.writeHead(204, {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store'
  });
  res.end();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function requireAdmin(req) {
  if (!ADMIN_TOKEN) return false;
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  const given = Buffer.from(auth.slice(7));
  const expected = Buffer.from(ADMIN_TOKEN);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

const server = http.createServer(async (req, res) => {
  const ip =
    String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (!checkRateLimit(ip, 'public', 120)) {
    return sendJson(res, 429, { error: 'rate_limited', message: 'Too many requests.' });
  }

  try {
    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'light-launcher-update-api',
        uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000)
      });
    }

    if (req.method === 'GET' && pathname === '/api/v1/status') {
      const stable = activeReleases('stable')[0] || null;
      const beta = activeReleases('beta')[0] || null;
      return sendJson(res, 200, {
        ok: true,
        app: 'Light Launcher',
        repo: GITHUB_REPO,
        uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
        lastSyncAt: cache.lastSyncAt,
        lastSyncOk: cache.lastSyncOk,
        releaseCount: activeReleases().length,
        latestStable: stable ? stable.version : null,
        latestBeta: beta ? beta.version : null
      });
    }

    if (req.method === 'GET' && pathname === '/api/v1/version') {
      const latest = activeReleases('stable')[0] || activeReleases()[0] || null;
      return sendJson(res, 200, {
        app: 'Light Launcher',
        latestVersion: latest ? latest.version : null,
        channel: latest ? latest.channel : 'stable',
        publishedAt: latest ? latest.publishedAt : null
      });
    }

    if (req.method === 'GET' && pathname === '/api/v1/releases') {
      const channel = url.searchParams.get('channel') || 'all';
      return sendJson(res, 200, {
        app: 'Light Launcher',
        releases: activeReleases(channel)
      });
    }

    if (req.method === 'GET' && pathname === '/api/v1/releases/latest') {
      const channel = url.searchParams.get('channel') || 'stable';
      const rel = activeReleases(channel)[0];
      if (!rel) return sendJson(res, 404, { error: 'no_release', message: 'No verified releases published yet.' });
      return sendJson(res, 200, rel);
    }

    if (req.method === 'GET' && pathname === '/api/v1/releases/stable') {
      const rel = activeReleases('stable')[0];
      if (!rel) return sendJson(res, 404, { error: 'no_release', message: 'No verified stable release available.' });
      return sendJson(res, 200, rel);
    }

    if (req.method === 'GET' && pathname === '/api/v1/releases/beta') {
      const rel = activeReleases('beta')[0];
      if (!rel) return sendJson(res, 404, { error: 'no_release', message: 'No verified beta release available.' });
      return sendJson(res, 200, rel);
    }

    if (req.method === 'GET' && pathname === '/api/v1/updates') {
      const current = url.searchParams.get('current') || '0.0.0';
      const channel = (url.searchParams.get('channel') || 'stable').toLowerCase();
      const osName = (url.searchParams.get('os') || 'win32').toLowerCase();
      const arch = (url.searchParams.get('arch') || 'x64').toLowerCase();

      if (!parseSemver(current)) {
        return sendJson(res, 400, { error: 'invalid_version', message: 'Query parameter "current" must be valid semver.' });
      }
      if (channel !== 'stable' && channel !== 'beta') {
        return sendJson(res, 400, { error: 'invalid_channel', message: 'Channel must be "stable" or "beta".' });
      }

      const candidates = activeReleases(channel).filter(
        (r) =>
          (!Array.isArray(r.os) || r.os.includes(osName)) &&
          (!Array.isArray(r.arch) || r.arch.includes(arch))
      );
      const latest = candidates[0];
      if (!latest || compareSemver(latest.version, current) <= 0) {
        return sendNoContent(res);
      }

      return sendJson(res, 200, {
        updateAvailable: true,
        currentVersion: current,
        ...latest
      });
    }

    // Verified GitHub release webhook
    if (req.method === 'POST' && pathname === '/api/v1/webhooks/github') {
      if (!checkRateLimit(ip, 'webhook', 20)) {
        return sendJson(res, 429, { error: 'rate_limited' });
      }
      if (!GITHUB_WEBHOOK_SECRET) {
        return sendJson(res, 503, { error: 'webhook_not_configured' });
      }
      const raw = await readBody(req);
      const sigHeader = String(req.headers['x-hub-signature-256'] || '');
      const expected = 'sha256=' + crypto.createHmac('sha256', GITHUB_WEBHOOK_SECRET).update(raw).digest('hex');
      const a = Buffer.from(sigHeader);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        log('warn', 'Rejected GitHub webhook with invalid signature', { ip });
        return sendJson(res, 401, { error: 'invalid_signature' });
      }
      await syncFromGitHub('github-webhook');
      return sendJson(res, 200, { ok: true, releaseCount: activeReleases().length });
    }

    // Authenticated Admin endpoints
    if (req.method === 'POST' && pathname.startsWith('/api/v1/admin/')) {
      if (!checkRateLimit(ip, 'admin', 20)) {
        return sendJson(res, 429, { error: 'rate_limited' });
      }
      if (!requireAdmin(req)) {
        return sendJson(res, 401, { error: 'unauthorized' });
      }

      if (pathname === '/api/v1/admin/sync') {
        await syncFromGitHub('admin');
        return sendJson(res, 200, { ok: true, lastSyncAt: cache.lastSyncAt, releaseCount: activeReleases().length });
      }

      const raw = await readBody(req);
      const body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
      const ver = String(body.version || '').trim();
      if (!parseSemver(ver)) {
        return sendJson(res, 400, { error: 'invalid_version' });
      }

      if (pathname === '/api/v1/admin/disable') {
        disabledVersions.add(ver);
        saveDisabledVersions();
        log('warn', 'Admin disabled release version', { version: ver });
        return sendJson(res, 200, { ok: true, disabledVersions: [...disabledVersions] });
      }

      if (pathname === '/api/v1/admin/enable') {
        disabledVersions.delete(ver);
        saveDisabledVersions();
        log('info', 'Admin re-enabled release version', { version: ver });
        return sendJson(res, 200, { ok: true, disabledVersions: [...disabledVersions] });
      }
    }

    return sendJson(res, 404, { error: 'not_found' });
  } catch (e) {
    if (e instanceof Error && e.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    log('error', 'Unhandled request error', { pathname, error: String(e) });
    return sendJson(res, 500, { error: 'internal_error' });
  }
});

server.listen(PORT, HOST, () => {
  log('info', 'Light Launcher Update API started', { host: HOST, port: PORT, repo: GITHUB_REPO });
  syncFromGitHub('startup');
  setInterval(() => syncFromGitHub('interval'), SYNC_INTERVAL_MS).unref();
});
