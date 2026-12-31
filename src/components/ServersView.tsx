import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, LogIn, RefreshCw } from 'lucide-react';
import { LauncherStateSnapshot, PublicServersResult } from '../../electron/services/types';
import { ToastTone } from './ui/ToastCenter';

interface ServersViewProps {
  state: LauncherStateSnapshot;
  onNotify: (message: string, tone?: ToastTone, title?: string) => void;
}

const AMERICASM_SITE = 'https://americasm.tech';

export const ServersView: React.FC<ServersViewProps> = ({ state, onNotify }) => {
  const [result, setResult] = useState<PublicServersResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [query, setQuery] = useState('');
  const mounted = useRef(true);

  const load = useCallback(async (refresh: boolean) => {
    setLoading(true);
    let next: PublicServersResult;
    try {
      next = await window.lightLauncher.listServers(refresh);
    } catch {
      next = { servers: null, error: 'offline', installed: false };
    }
    if (!mounted.current) return;
    setResult(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    load(false);
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const join = async (id: string) => {
    setJoining(true);
    try {
      await window.lightLauncher.joinServer(id);
      onNotify('AmericasM is opening and will connect to the server.', 'info', 'Servers');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Could Not Join');
    } finally {
      if (mounted.current) setJoining(false);
    }
  };

  const openSite = () =>
    window.lightLauncher
      .openExternal(AMERICASM_SITE)
      .catch((err) => onNotify(err instanceof Error ? err.message : String(err), 'error'));

  const servers = result?.servers ?? [];
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = servers.filter((s) => {
    const text = [s.name, s.description, ...s.tags].join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const gameBusy = state.gameRunning || state.gameLaunching;
  const canJoin = Boolean(result?.installed) && !gameBusy && !joining;

  let notice = '';
  if (!result) notice = 'Loading the server list...';
  else if (result.error === 'offline') {
    notice = 'The server list could not be reached. Check your connection, then select Refresh.';
  } else if (result.error === 'answer') {
    notice = 'americasm.tech answered with something that is not a server list. Try Refresh in a few minutes.';
  } else if (servers.length === 0) notice = 'No public servers are online right now.';
  else if (shown.length === 0) notice = 'No server matches your search.';

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Multiplayer Servers</h1>
          <p className="page-subtitle">Public servers of AmericasM, a separate multiplayer program.</p>
        </div>
        <button className="btn" disabled={loading} onClick={() => load(true)}>
          {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Refresh
        </button>
      </div>

      <div className="panel">
        <div className="panel-header" style={{ marginBottom: 8 }}>
          <div className="panel-title">
            AmericasM
            {result && (
              <span className={`pill ${result.installed ? 'ok' : ''}`}>
                {result.installed ? 'Installed' : 'Not Installed'}
              </span>
            )}
          </div>
          {result && !result.installed && (
            <button className="btn btn-primary" onClick={openSite}>
              <ExternalLink size={14} /> Get AmericasM
            </button>
          )}
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          Join opens AmericasM, which starts the game and connects by itself. It uses its own runtime and settings, not
          the runtime, mods, or console preset selected here.
          {result && !result.installed && ' Install it from its website, then select Refresh.'}
          {gameBusy && ' Close the running game to join a server.'}
        </p>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Public Servers{result?.servers ? ` (${servers.length})` : ''}</div>
          <input
            className="input"
            style={{ width: 240 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, tag, description"
            aria-label="Search servers"
          />
        </div>
        {notice ? (
          <div role="status" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {notice}
          </div>
        ) : (
          shown.map((s) => {
            const full = s.maxPlayers > 0 && s.players >= s.maxPlayers;
            return (
              <div className="list-item" key={s.id}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{s.name}</span>
                    {s.whitelisted && (
                      <span className="pill warn" title="Only players approved by the server can join">
                        Whitelist
                      </span>
                    )}
                    {full && <span className="pill err">Full</span>}
                  </div>
                  {s.description && (
                    <div
                      style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3, overflowWrap: 'anywhere' }}
                    >
                      {s.description}
                    </div>
                  )}
                  {s.tags.length > 0 && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3, overflowWrap: 'anywhere' }}>
                      {s.tags.join(' · ')}
                    </div>
                  )}
                </div>
                <div
                  style={{ fontSize: 12.5, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                  title="Players / places"
                >
                  <strong>{s.players}</strong>
                  <span style={{ color: 'var(--text-muted)' }}> / {s.maxPlayers || '?'}</span>
                </div>
                <button className="btn" disabled={!canJoin} aria-label={`Join ${s.name}`} onClick={() => join(s.id)}>
                  <LogIn size={14} /> Join
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
