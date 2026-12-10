import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Download,
  RefreshCw,
  FolderOpen,
  Trash2,
  Power,
  Wrench,
  Users,
  Keyboard,
  AlertTriangle,
  Plus,
  ExternalLink,
  Loader2
} from 'lucide-react';
import { LauncherStateSnapshot, ManagedMod } from '../../electron/services/types';
import { EASE_SMOOTH } from '../lib/motion';

interface ModsViewProps {
  state: LauncherStateSnapshot;
  onToast: (msg: string) => void;
  onRefresh: () => void;
}

export const ModsView: React.FC<ModsViewProps> = ({ state, onToast, onRefresh }) => {
  const { menyoo } = state;
  const [busy, setBusy] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [openKey, setOpenKey] = useState(menyoo.openKey || 'F7');
  const [relayBind, setRelayBind] = useState('0.0.0.0:27019');
  const [managedMods, setManagedMods] = useState<ManagedMod[]>([]);

  const loadManaged = async () => {
    const list = await window.lightLauncher.listManagedMods();
    setManagedMods(list);
  };

  useEffect(() => {
    setOpenKey(menyoo.openKey || 'F7');
    loadManaged();
  }, [menyoo.openKey, menyoo.installed]);

  const runAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    setBusy(true);
    try {
      await fn();
      onToast(successMsg);
      onRefresh();
      await loadManaged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleInstallLocalMenyoo = async () => {
    const files = await window.lightLauncher.pickFiles('Select Menyoo DX12 Windows ZIP', ['zip']);
    if (!files || files.length === 0) return;
    await runAction(
      () => window.lightLauncher.installMenyooLocalZip(files[0]),
      'Menyoo DX12 installed from local archive.'
    );
  };

  const handleImportModZip = async () => {
    const files = await window.lightLauncher.pickFiles('Select Mod ZIP Archive', ['zip']);
    if (!files || files.length === 0) return;
    await runAction(
      () => window.lightLauncher.importLocalMod(files[0]),
      'Imported local mod archive.'
    );
  };

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h1 className="page-title">Mods & Menyoo DX12</h1>
          <p className="page-subtitle">
            Automated Menyoo DX12 installation, conflict-safe DLL chaining, P2P Co-Op relay, and local mod management.
          </p>
        </div>
        <button
          className="btn"
          disabled={busy}
          onClick={() => runAction(() => window.lightLauncher.checkMenyooUpdate(), 'Checked Menyoo DX12 releases.')}
        >
          {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Check Updates
        </button>
      </div>

      {/* Menyoo DX12 Card */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              Menyoo DX12 Trainer
              <span className={`pill ${menyoo.installed && menyoo.enabled ? 'ok' : menyoo.installed ? 'warn' : ''}`}>
                {menyoo.installed ? (menyoo.enabled ? 'Installed & Enabled' : 'Installed (Disabled)') : 'Not Installed'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Installed: <strong>{menyoo.installedVersion || 'None'}</strong> &nbsp;·&nbsp; Latest GitHub:{' '}
              <strong>{menyoo.latestVersion || 'Click Check Updates'}</strong> &nbsp;·&nbsp; Hotkey:{' '}
              <strong>{menyoo.openKey}</strong>
            </div>
          </div>
          <button
            className="btn"
            onClick={() => window.lightLauncher.openExternal(menyoo.latestReleaseUrl)}
          >
            <ExternalLink size={14} /> Release Notes
          </button>
        </div>

        {menyoo.conflicts.length > 0 && (
          <div
            style={{
              background: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              borderRadius: 8,
              padding: '10px 12px',
              marginBottom: 14,
              fontSize: 12.5,
              color: '#fde68a'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 4 }}>
              <AlertTriangle size={14} /> Compatibility Notes
            </div>
            {menyoo.conflicts.map((c, i) => (
              <div key={i}>• {c}</div>
            ))}
          </div>
        )}

        <div className="btn-row" style={{ marginBottom: 16 }}>
          {!menyoo.installed ? (
            <button
              className="btn btn-primary"
              disabled={busy || !state.runtimeValid}
              onClick={() => runAction(() => window.lightLauncher.installMenyoo(), 'Menyoo DX12 installed successfully!')}
            >
              <Download size={14} /> Install Menyoo DX12
            </button>
          ) : (
            <>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={() => runAction(() => window.lightLauncher.installMenyoo(), 'Menyoo DX12 updated / repaired!')}
              >
                <Wrench size={14} /> {menyoo.updateAvailable ? 'Update Menyoo' : 'Repair / Reinstall'}
              </button>
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () => window.lightLauncher.setMenyooEnabled(!menyoo.enabled),
                    menyoo.enabled ? 'Menyoo DX12 disabled.' : 'Menyoo DX12 enabled.'
                  )
                }
              >
                <Power size={14} /> {menyoo.enabled ? 'Disable' : 'Enable'}
              </button>
              <button
                className="btn btn-danger"
                disabled={busy}
                onClick={() => runAction(() => window.lightLauncher.uninstallMenyoo(), 'Menyoo DX12 uninstalled cleanly.')}
              >
                <Trash2 size={14} /> Uninstall
              </button>
            </>
          )}
          <button className="btn" disabled={busy || !state.runtimeValid} onClick={handleInstallLocalMenyoo}>
            <FolderOpen size={14} /> Install from Local ZIP
          </button>
          <button
            className="btn"
            disabled={!menyoo.installPath}
            onClick={() => window.lightLauncher.openPath(menyoo.installPath)}
          >
            <FolderOpen size={14} /> Open Mod Folder
          </button>
          <button className="btn" onClick={() => setShowControls((v) => !v)}>
            <Keyboard size={14} /> View Controls
          </button>
        </div>

        {menyoo.installed && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>In-Game Open Hotkey:</label>
            <select
              className="select"
              value={openKey}
              onChange={(e) => {
                const k = e.target.value;
                setOpenKey(k);
                runAction(() => window.lightLauncher.setMenyooOpenKey(k), `Menyoo open key set to ${k}.`);
              }}
            >
              {['F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'Insert'].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            {menyoo.hasChainedDll && (
              <span className="pill ok">Chaining original dxgi_chain.dll</span>
            )}
          </div>
        )}

        <AnimatePresence>
          {showControls && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              style={{ overflow: 'hidden' }}
            >
              <div
                style={{
                  marginTop: 14,
                  padding: 12,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  fontSize: 12.5,
                  lineHeight: 1.7
                }}
              >
                <strong>Documented Menyoo DX12 Controls:</strong>
                <div>• Open / Close Menu: <code>{menyoo.openKey}</code> (Controller: <code>RB + D-Pad Down</code> / <code>R1 + D-Pad Down</code>)</div>
                <div>• Navigate: Arrow Keys / Numpad 2-4-6-8 &nbsp;·&nbsp; Select: Enter / Numpad 5 &nbsp;·&nbsp; Back: Backspace / Numpad 0</div>
                <div>• Co-Op Live Chat: <code>T</code> while connected in an Online (P2P Co-Op) session</div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Documented Menyoo P2P Co-Op & Relay */}
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <Users size={16} /> Menyoo P2P Co-Op & Relay (Unofficial Community Co-Op)
          </div>
          <span className={`pill ${menyoo.relayRunning ? 'ok' : ''}`}>
            {menyoo.relayRunning ? 'Local Relay Running' : 'Relay Stopped'}
          </span>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 12 }}>
          Menyoo DX12 includes open-source P2P Co-Op (not official GTA Online). Sessions, room codes, and public lobbies
          are managed in-game under <strong>Main Menu → Online (P2P Co-Op)</strong>. All players must use matching
          LarpCity and Menyoo DX12 versions.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10 }}>
          <input
            className="input"
            style={{ width: 180 }}
            value={relayBind}
            onChange={(e) => setRelayBind(e.target.value)}
            placeholder="0.0.0.0:27019"
          />
          {!menyoo.relayRunning ? (
            <button
              className="btn btn-accent"
              disabled={!menyoo.relayExePath}
              onClick={() =>
                runAction(() => window.lightLauncher.startMenyooRelay(relayBind), 'Started Menyoo Co-Op relay.')
              }
            >
              Start Local Relay (:27019)
            </button>
          ) : (
            <button
              className="btn btn-danger"
              onClick={() => runAction(() => window.lightLauncher.stopMenyooRelay(), 'Stopped Menyoo Co-Op relay.')}
            >
              Stop Local Relay
            </button>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          • <strong>Host via Playit.gg (No Port Forward):</strong> Start the Local Relay above, point a Playit.gg UDP
          tunnel at <code>127.0.0.1:27019</code>, and share your tunnel <code>host:port</code> + 6-character Room Code.
          <br />• <strong>Direct LAN / VPN (ZeroTier / Tailscale):</strong> Host opens <em>Direct LAN / VPN Host</em>{' '}
          (UDP <code>7788</code> gameplay, <code>27016</code> discovery, <code>27019</code> relay).
        </div>
      </div>

      {/* Additional Local Mods */}
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Additional Managed Mods ({managedMods.length})</div>
          <button className="btn" disabled={busy || !state.runtimeValid} onClick={handleImportModZip}>
            <Plus size={14} /> Import Mod ZIP
          </button>
        </div>
        {managedMods.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            No additional local mods imported. Imported mods are file-tracked so uninstalling never deletes core runtime files.
          </div>
        ) : (
          managedMods.map((mod) => (
            <div className="list-item" key={mod.id}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{mod.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {mod.files.length} file(s) · Installed {new Date(mod.installedAt).toLocaleDateString()}
                  {mod.conflicts.length > 0 ? ` · Overwrote ${mod.conflicts.length} existing file(s)` : ''}
                </div>
              </div>
              <button
                className="btn btn-danger"
                onClick={() =>
                  runAction(
                    () => window.lightLauncher.removeManagedMod(mod.id),
                    `Removed mod ${mod.name}.`
                  )
                }
              >
                <Trash2 size={14} /> Uninstall
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
