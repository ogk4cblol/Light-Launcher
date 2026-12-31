import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import {
  buildJoinLink,
  cleanServerText,
  isAmericasMInstalled,
  parseServerList,
  PublicServerList
} from '../electron/services/publicServers';

const id = (n: number) => `cta:${n.toString(16).padStart(32, '0')}`;
const answer = (body: string, status = 200) => new Response(body, { status });

describe('AmericasM server list', () => {
  it('reads servers with the fullest first', () => {
    const servers = parseServerList(
      JSON.stringify([
        { server_id: id(1), name: 'Empty', players: 0, max_players: 64, tags: ['rp'] },
        { server_id: id(2), name: 'Busy', description: 'Serious RP', players: 6, max_players: 128, tags: ['rp', 7, '', 'eu'], whitelisted: true }
      ])
    );
    expect(servers?.[0]).toEqual({
      id: id(2), name: 'Busy', description: 'Serious RP', tags: ['rp', 'eu'], players: 6, maxPlayers: 128, whitelisted: true
    });
    expect(servers?.[1].name).toBe('Empty');
  });

  it('skips malformed and repeated entries and rejects answers that are not a list', () => {
    const servers = parseServerList(
      JSON.stringify([
        null, 'text', {}, { server_id: 'cta:../../x', name: 'Path' }, { server_id: id(1) },
        { server_id: id(2), name: ' \u202e\n' },
        { server_id: id(3), name: 'Kept', players: -4, max_players: '64', tags: 'rp', description: 7, whitelisted: 'yes' },
        { server_id: id(3), name: 'Again' }
      ])
    );
    expect(servers).toEqual([
      { id: id(3), name: 'Kept', description: '', tags: [], players: 0, maxPlayers: 0, whitelisted: false }
    ]);
    for (const body of ['', '{"error":1}', '<html>']) expect(parseServerList(body)).toBeNull();
  });

  it('keeps server texts on one short plain line', () => {
    expect(cleanServerText('a\u0000b\r\n\t c\u202ed\u200b', 80)).toBe('a b cd');
    expect(cleanServerText('🌴🌴🌴🌴', 3)).toBe('🌴🌴🌴…');
    expect(cleanServerText({ toString: () => 'x' }, 80)).toBe('');
  });

  it('puts only a complete server id into the link', () => {
    expect(buildJoinLink(id(10))).toBe(`americasm://connect/${id(10)}`);
    for (const bad of ['', 'cta:1', id(10).toUpperCase(), `${id(1)} `, `${id(1)}\n`, `${id(1)}&x=1`, `${id(1)}" --x`, 7, null, [id(1)]]) {
      expect(buildJoinLink(bad)).toBeNull();
    }
  });

  it('reuses a list for one minute unless a refresh is asked for', async () => {
    let now = 1_000_000;
    const fetchList = vi.fn(async () => answer(JSON.stringify([{ server_id: id(1), name: 'One' }])));
    const list = new PublicServerList('1.2.3', fetchList as unknown as typeof fetch, () => now);
    expect(fetchList).not.toHaveBeenCalled();
    await list.get();
    now += 59_000;
    await list.get();
    expect(fetchList).toHaveBeenCalledTimes(1);
    await list.get(true);
    expect(fetchList).toHaveBeenCalledTimes(2);
    now += 60_000;
    expect((await list.get()).servers).toHaveLength(1);
    expect(fetchList).toHaveBeenCalledTimes(3);
    const [url, init] = fetchList.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://americasm.tech/v1/directory');
    expect((init.headers as Record<string, string>)['User-Agent']).toBe('Light-Launcher/1.2.3');
  });

  it('tells an unreachable list from a bad or oversized answer', async () => {
    const result = async (fetchList: () => Promise<Response>) =>
      new PublicServerList('1.2.3', fetchList as unknown as typeof fetch).get();
    expect(await result(async () => { throw new TypeError('fetch failed'); })).toEqual({ servers: null, error: 'offline' });
    expect(await result(async () => answer('[]', 503))).toEqual({ servers: null, error: 'answer' });
    expect(await result(async () => answer('<html>'))).toEqual({ servers: null, error: 'answer' });
    expect(await result(async () => answer(' '.repeat(4 * 1024 * 1024) + '[]'))).toEqual({ servers: null, error: 'answer' });
    expect(await result(async () => answer('[]'))).toEqual({ servers: [], error: null });
  });

  it('finds AmericasM only when the program behind its links still exists', async () => {
    expect(await isAmericasMInstalled(async () => ({ path: process.execPath }))).toBe(true);
    expect(await isAmericasMInstalled(async () => ({ path: path.join(process.execPath, 'missing.exe') }))).toBe(false);
    expect(await isAmericasMInstalled(async () => ({ path: '' }))).toBe(false);
    expect(await isAmericasMInstalled(async () => { throw new Error('no handler'); })).toBe(false);
  });
});
