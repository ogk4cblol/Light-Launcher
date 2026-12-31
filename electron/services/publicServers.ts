import fs from 'fs';
import { PublicServer, PublicServersResult } from './types';

/**
 * Public servers of AmericasM (https://americasm.tech), a separate multiplayer program.
 * The list is read only while the Servers page is open. Light Launcher does not bundle or download AmericasM:
 * joining hands a link to the copy that is already installed.
 */
const LIST_URL = 'https://americasm.tech/v1/directory';
const LIST_MAX_BYTES = 4 * 1024 * 1024;
const LIST_MAX_SERVERS = 500;
const LIST_FRESH_MS = 60_000;
const SERVER_ID = /^cta:[0-9a-f]{32}$/;

export function isServerId(id: unknown): id is string {
  return typeof id === 'string' && SERVER_ID.test(id);
}

/** The link that opens a server in AmericasM, or null when the id does not have the exact expected form. */
export function buildJoinLink(id: unknown): string | null {
  return isServerId(id) ? `americasm://connect/${id}` : null;
}

/** Server owners write these texts: one line, no control or text-direction characters, limited length. */
export function cleanServerText(text: unknown, maxLength: number): string {
  if (typeof text !== 'string') return '';
  const line = text
    .slice(0, 4000)
    .replace(/[\p{Cc}\u2028\u2029]/gu, ' ')
    .replace(/[\p{Cf}\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const letters = Array.from(line);
  return letters.length <= maxLength ? line : `${letters.slice(0, maxLength).join('').trimEnd()}…`;
}

function count(value: unknown): number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100_000 ? (value as number) : 0;
}

/** Reads the answer, fullest servers first. Malformed entries are skipped; null means the answer is not a list. */
export function parseServerList(body: string): PublicServer[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;

  const seen = new Set<string>();
  const servers: PublicServer[] = [];
  for (const entry of raw) {
    if (servers.length >= LIST_MAX_SERVERS) break;
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as Record<string, unknown>;
    const name = cleanServerText(s.name, 80);
    if (!isServerId(s.server_id) || seen.has(s.server_id) || !name) continue;
    seen.add(s.server_id);
    servers.push({
      id: s.server_id,
      name,
      description: cleanServerText(s.description, 200),
      tags: (Array.isArray(s.tags) ? s.tags : [])
        .map((t) => cleanServerText(t, 24))
        .filter(Boolean)
        .slice(0, 6),
      players: count(s.players),
      maxPlayers: count(s.max_players),
      whitelisted: s.whitelisted === true
    });
  }
  return servers.sort((a, b) => b.players - a.players);
}

async function readLimited(res: Response): Promise<string | null> {
  if (!res.body) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.byteLength;
    if (total > LIST_MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export class PublicServerList {
  private cached: { servers: PublicServer[]; at: number } | null = null;

  constructor(
    private readonly appVersion: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now
  ) {}

  /** A list younger than a minute is reused unless the player asked for a new one. */
  async get(refresh = false): Promise<Omit<PublicServersResult, 'installed'>> {
    const age = this.cached ? this.now() - this.cached.at : Infinity;
    if (this.cached && !refresh && age >= 0 && age < LIST_FRESH_MS) {
      return { servers: this.cached.servers, error: null };
    }
    let body: string | null;
    try {
      const res = await this.fetchImpl(LIST_URL, {
        headers: { 'User-Agent': `Light-Launcher/${this.appVersion}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(15_000)
      });
      if (!res.ok) return { servers: null, error: 'answer' };
      body = await readLimited(res);
    } catch {
      return { servers: null, error: 'offline' };
    }
    const servers = body === null ? null : parseServerList(body);
    if (!servers) return { servers: null, error: 'answer' };
    this.cached = { servers, at: this.now() };
    return { servers, error: null };
  }
}

/** AmericasM is installed when Windows has a program for its links and that program still exists. */
export async function isAmericasMInstalled(
  lookup: (url: string) => Promise<{ path: string }>
): Promise<boolean> {
  try {
    const { path } = await lookup('americasm://');
    return Boolean(path) && fs.existsSync(path);
  } catch {
    return false;
  }
}
