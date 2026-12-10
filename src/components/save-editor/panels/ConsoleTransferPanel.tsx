import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  KeyRound,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Shield,
  Upload,
  Wifi,
  X
} from 'lucide-react';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { PillBadge } from '../../ui/StudioPrimitives';
import { saveEditorClient } from '../SaveEditorClient';
import { EngineState } from '../types';

export type ConsolePlatformTab = 'xbox' | 'ps5';

interface ConsoleTransferPanelProps {
  engineState: EngineState | null;
  activeTab: ConsolePlatformTab;
  onChangeTab: (tab: ConsolePlatformTab) => void;
  onRefreshState: () => Promise<EngineState | null>;
  onOpenEditorAfterLoad: (platform: 'xbox' | 'ps5', preferredSlot?: string) => Promise<void>;
  onImportLocalFile: (platform: 'xbox' | 'ps5') => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error', title?: string) => void;
}

function formatStage(stage?: string | null): string {
  if (!stage) return 'Working...';
  return stage
    .replace(/^xbox_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatLogLine(entry: string | { t?: number; m?: string } | unknown): string {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    const obj = entry as { t?: number; m?: string };
    if (typeof obj.m === 'string') return obj.m;
    try {
      return JSON.stringify(obj);
    } catch {
      return String(obj);
    }
  }
  return String(entry ?? '');
}

function formatConsoleError(
  code?: string | { code?: string; detail?: string } | null,
  detail?: string | null
): string {
  let c = '';
  let d = (detail || '').trim();
  if (code && typeof code === 'object') {
    c = (code.code || '').trim();
    if (!d && code.detail) d = String(code.detail).trim();
  } else if (typeof code === 'string') {
    c = code.trim();
  }
  const map: Record<string, string> = {
    xbox_signed_out:
      'No Xbox account is signed in to the Windows Xbox app. Click "Open Windows Xbox App", sign in with your Microsoft account, then click "Sign In with Xbox" again.',
    xbox_app_missing:
      'The Windows Xbox app (Microsoft Store) was not found or is out of date. Install/update the Xbox app from the Microsoft Store, sign in, and retry.',
    xbox_gaming_services:
      'Windows Gaming Services is missing or out of date. Open the Microsoft Store → Library → update Gaming Services and the Xbox app, then retry.',
    xbox_signin_expired:
      'Your Windows Xbox app sign-in session expired. Open the Windows Xbox app, sign out and back in, then retry.',
    xbox_broker_timeout:
      'Timed out waiting for the Windows Xbox app sign-in broker. Open the Windows Xbox app to make sure it is signed in and responsive, then retry.',
    xbox_broker_failed:
      'Could not connect to the Windows Xbox app sign-in broker. Open the Windows Xbox app and verify you are signed in, then retry.',
    xbox_cloud_locked:
      'Your GTA VI Xbox cloud save is currently locked because the game is still running on your Xbox or PC. Close GTA VI first and retry.',
    xbox_service_busy: 'Xbox Live servers are temporarily busy. Wait a moment and try again.',
    xbox_windows_arm: 'Xbox Cloud sign-in is not yet supported on Windows ARM64 devices.',
    xbox_keys_missing: 'Xbox ASAV v2 keys are not installed yet. Check your internet connection and retry.',
    busy: 'Another save session is currently open in the editor. Please retry.'
  };
  if (c && map[c]) return map[c];
  if (d) return c && !d.includes(c) ? `${c}: ${d}` : d;
  if (c) return c;
  return 'Transfer failed.';
}

export const ConsoleTransferPanel: React.FC<ConsoleTransferPanelProps> = ({
  engineState,
  activeTab,
  onChangeTab,
  onRefreshState,
  onOpenEditorAfterLoad,
  onImportLocalFile,
  onNotify
}) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedTitleId, setSelectedTitleId] = useState<string>('');
  const [discoveredPs5, setDiscoveredPs5] = useState<
    Array<{ host: string; name?: string; id?: string; model?: string; paired?: boolean }>
  >([]);
  const [manualPs5Host, setManualPs5Host] = useState('');
  const [ps5Ipv4, setPs5Ipv4] = useState(false);
  const [ps5GlobalIpv6, setPs5GlobalIpv6] = useState(false);
  const [ps5TargetUser, setPs5TargetUser] = useState('');
  const [showWorkerConfig, setShowWorkerConfig] = useState(false);
  const [workerHost, setWorkerHost] = useState(engineState?.ownPs5?.host || '');
  const [workerKeyPort, setWorkerKeyPort] = useState(String(engineState?.ownPs5?.keyPort || 9022));
  const [workerJobPort, setWorkerJobPort] = useState(
    String(engineState?.ownPs5?.jobPort || engineState?.ownPs5?.cryptPort || 9023)
  );
  const [confirmAction, setConfirmAction] = useState<null | 'xbox-upload' | 'xbox-restore' | 'ps5-upload'>(null);

  const job = engineState?.job;
  const jobRunning = job?.status === 'running';
  const xbox = engineState?.xboxCloud;
  const garlic = engineState?.garlic;
  const ps5Console = engineState?.console;
  const ps5Paired = Boolean(engineState?.paired || ps5Console?.paired);
  const garlicWaiting = garlic?.signin?.status === 'waiting';

  // Keep selected Xbox title ID synced to GTA VI or first detected title
  useEffect(() => {
    if (!selectedTitleId && xbox?.games && xbox.games.length > 0) {
      const gta = xbox.games.find((g) => /gta|grand\s*theft/i.test(g.name));
      setSelectedTitleId(gta?.id || xbox.games[0].id);
    }
  }, [xbox?.games, selectedTitleId]);

  // Poll engine state while any console transfer job or GarlicSaves sign-in is active
  useEffect(() => {
    if (!jobRunning && !garlicWaiting) return;
    const timer = window.setInterval(() => {
      onRefreshState().catch(() => {});
    }, 1200);
    return () => window.clearInterval(timer);
  }, [jobRunning, garlicWaiting, onRefreshState]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
      await onRefreshState();
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      onNotify(formatConsoleError(raw, raw), 'error', 'Console Sync Error');
    } finally {
      setBusy(null);
    }
  };

  // --- Xbox Live Cloud Actions ---
  const handleXboxSignIn = () =>
    run('xbox-signin', async () => {
      await saveEditorClient.xboxSignIn();
      const st = await saveEditorClient.waitForJob(65_000);
      const gt = st.xboxCloud?.identity?.gamertag;
      if (gt) {
        onNotify(`Signed in to Xbox Live as @${gt}. Click Step 2 to connect GTA VI Cloud Storage.`, 'success', 'Xbox Signed In');
      } else if (st.xboxCloud?.identity) {
        onNotify('Signed in to Xbox Live. Click Step 2 to connect GTA VI Cloud Storage.', 'success', 'Xbox Signed In');
      }
    });

  const handleXboxConfirm = () =>
    run('xbox-confirm', async () => {
      await saveEditorClient.xboxConfirm(selectedTitleId);
      const st = await saveEditorClient.waitForJob(60_000);
      if (st.xboxCloud?.connected) {
        onNotify('Connected to Xbox Cloud Connected Storage.', 'success', 'Xbox Connected');
      }
    });

  const handleXboxDownload = () =>
    run('xbox-download', async () => {
      await saveEditorClient.xboxDownload();
      const st = await saveEditorClient.waitForJob(120_000);
      const count = st.xboxCloud?.saves?.length || 0;
      onNotify(
        count > 0
          ? `Downloaded ${count} GTA VI cloud save(s) from Xbox Live.`
          : 'Xbox cloud download finished.',
        'success',
        'Xbox Cloud Pull'
      );
    });

  const handleXboxOpenEditor = (preferredSlot?: string) =>
    run(`xbox-editor${preferredSlot ? `-${preferredSlot}` : ''}`, async () => {
      // Always close any active PC local-edit session first so the engine never rejects with "busy"
      if (!engineState?.xboxCloudSession) {
        await saveEditorClient.closeLocalEdit().catch(() => {});
      }
      await saveEditorClient.xboxOpenEditor(true);
      await saveEditorClient.waitForJob(60_000);
      await onOpenEditorAfterLoad('xbox', preferredSlot);
      onNotify(
        preferredSlot
          ? `Opened Xbox Cloud save (${preferredSlot}) in Save Editor. Edits automatically sync for Send to Xbox.`
          : 'Xbox Cloud saves loaded into Save Editor. All edits automatically sync for Send to Xbox.',
        'success',
        'Ready to Edit'
      );
    });

  const handleXboxUploadConfirmed = () =>
    run('xbox-upload', async () => {
      setConfirmAction(null);
      await saveEditorClient.xboxUpload();
      await saveEditorClient.waitForJob(120_000);
      onNotify('Edited saves uploaded and verified on Xbox Cloud!', 'success', 'Sent to Xbox');
    });

  const handleXboxRestoreConfirmed = () =>
    run('xbox-restore', async () => {
      setConfirmAction(null);
      await saveEditorClient.xboxRestore();
      await saveEditorClient.waitForJob(120_000);
      onNotify('Pre-upload backup restored to Xbox Cloud.', 'success', 'Xbox Cloud Restored');
    });

  // --- PS5 GarlicSaves & Data Transfer Actions ---
  const handlePs5SignIn = () =>
    run('ps5-signin', async () => {
      const g = await saveEditorClient.ps5SignIn();
      if (g?.signin?.link) {
        window.lightLauncher.openExternal(g.signin.link).catch(() => {});
      }
      onNotify('GarlicSaves sign-in started. Authorize the code in your browser.', 'info', 'GarlicSaves Sign-In');
    });

  const handlePs5Discover = () =>
    run('ps5-discover', async () => {
      const res = await saveEditorClient.ps5Discover();
      const list = res.consoles || [];
      setDiscoveredPs5(list);
      if (list.length === 0) {
        onNotify('No PS5 found via LAN broadcast. Enter your PS5 IP address manually or check Windows Firewall.', 'warning', 'PS5 Discovery');
      } else {
        onNotify(`Found ${list.length} PlayStation 5 console(s) on your network.`, 'success', 'PS5 Found');
      }
    });

  const handlePs5Connect = (host: string) =>
    run('ps5-connect', async () => {
      const trimmed = host.trim();
      if (!trimmed) throw new Error('Enter your PS5 IP address first.');
      await saveEditorClient.ps5ConnectHost(trimmed);
      onNotify(`Connected to PS5 at ${trimmed}.`, 'success', 'PS5 Connected');
    });

  const handlePs5ConnectLast = () =>
    run('ps5-last', async () => {
      const res = await saveEditorClient.ps5ConnectLast();
      if (!res.found) {
        onNotify('Last used PS5 did not respond. Try Scan Network or enter its IP.', 'warning', 'PS5 Not Found');
      } else {
        onNotify('Reconnected to your last used PlayStation 5.', 'success', 'PS5 Connected');
      }
    });

  const handlePs5Pair = () =>
    run('ps5-pair', async () => {
      await saveEditorClient.ps5Pair();
      onNotify('PS5 pairing started — follow the Data Transfer prompt on your PS5.', 'info', 'PS5 Pairing');
    });

  const handlePs5Download = (reuse = false) =>
    run('ps5-download', async () => {
      await saveEditorClient.ps5Download(reuse);
      await saveEditorClient.waitForJob(300_000);
      await onOpenEditorAfterLoad('ps5');
      onNotify('PS5 saves downloaded and decrypted into Save Editor!', 'success', 'PS5 Saves Ready');
    });

  const handlePs5UploadConfirmed = () =>
    run('ps5-upload', async () => {
      setConfirmAction(null);
      const kc = await saveEditorClient.ps5KeyCheck();
      if (kc && kc.ok === false) {
        throw new Error(kc.detail || kc.error || 'PS5 key service check failed. Please verify sign-in before sending.');
      }
      await saveEditorClient.ps5Upload({
        ...(ps5TargetUser ? { to: ps5TargetUser } : {}),
        ipv4: ps5Ipv4,
        globalIpv6: ps5GlobalIpv6
      });
      onNotify('PS5 Send-Back started — accept the transfer on your PlayStation 5.', 'info', 'Sending to PS5');
    });

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Console Sign-In &amp; Save Transfer</h2>
          <p className="se-view-sub">
            Sign in to Xbox Live Cloud or PlayStation 5 (GarlicSaves / PS5 Data Transfer) to pull saves directly from your console, edit them, and send them back.
          </p>
        </div>
        <div className="se-btn-group">
          <button
            type="button"
            className="se-btn se-btn-ghost se-btn-sm"
            disabled={!!busy}
            onClick={() => onRefreshState()}
          >
            <RefreshCw size={13} /> Refresh Status
          </button>
        </div>
      </div>

      {/* Platform Switcher Tabs */}
      <div className="se-console-tabs">
        <button
          type="button"
          className={`se-console-tab ${activeTab === 'xbox' ? 'active' : ''}`}
          onClick={() => onChangeTab('xbox')}
        >
          <Gamepad2 size={15} />
          <span>Xbox Series X|S (Xbox Live Cloud)</span>
          {xbox?.connected && <PillBadge tone="green">Connected</PillBadge>}
        </button>
        <button
          type="button"
          className={`se-console-tab ${activeTab === 'ps5' ? 'active' : ''}`}
          onClick={() => onChangeTab('ps5')}
        >
          <Gamepad2 size={15} />
          <span>PlayStation 5 (GarlicSaves &amp; Data Transfer)</span>
          {ps5Console && <PillBadge tone="green">Connected</PillBadge>}
        </button>
      </div>

      {/* Live Background Job Monitor */}
      {(jobRunning || job?.status === 'error') && (
        <div className={`se-console-job-banner ${job?.status === 'error' ? 'error' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              {jobRunning ? (
                <Loader2 size={15} className="se-spin" style={{ color: '#c4b5fd' }} />
              ) : (
                <AlertTriangle size={15} style={{ color: '#f87171' }} />
              )}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  {jobRunning
                    ? formatStage(job?.stage || job?.kind)
                    : `Transfer Error: ${formatConsoleError(job?.error, job?.detail)}`}
                </div>
                {job?.detail && jobRunning && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{job.detail}</div>
                )}
              </div>
            </div>
            {jobRunning && (
              <button
                type="button"
                className="se-btn se-btn-danger se-btn-sm"
                onClick={() => saveEditorClient.cancelJob().then(() => onRefreshState())}
              >
                <X size={13} /> Cancel
              </button>
            )}
          </div>
          {job?.log && job.log.length > 0 && (
            <div className="se-console-job-log">
              {job.log.slice(-5).map((line, i) => (
                <div key={i}>{formatLogLine(line)}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== XBOX SERIES X|S CLOUD WORKFLOW ==================== */}
      {activeTab === 'xbox' && (
        <div className="se-console-flow">
          {/* Step 1: Xbox Live Sign-In */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">1</span>
                <div>
                  <h3>Sign In with Xbox Live (Microsoft Account)</h3>
                  <p>Uses the Windows Xbox sign-in broker to authenticate your Xbox Series X|S Connected Storage account.</p>
                </div>
              </div>
              <PillBadge tone={xbox?.identity ? 'green' : 'neutral'}>
                {xbox?.identity?.gamertag ? `@${xbox.identity.gamertag}` : 'Not Signed In'}
              </PillBadge>
            </div>

            {xbox?.identity && (
              <div className="se-console-kv">
                <span>
                  Gamertag: <strong>{xbox.identity.gamertag || 'Signed In'}</strong>
                </span>
                {xbox.identity.xuid && (
                  <span>
                    XUID: <code>{xbox.identity.xuid}</code>
                  </span>
                )}
              </div>
            )}

            <div className="se-btn-group" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={jobRunning || !!busy}
                onClick={handleXboxSignIn}
              >
                {busy === 'xbox-signin' ? <Loader2 size={13} className="se-spin" /> : <LogIn size={13} />}
                {xbox?.identity ? 'Switch / Re-Sign In Xbox Account' : 'Sign In with Xbox'}
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => saveEditorClient.xboxOpenApp().catch((e) => onNotify(String(e), 'error'))}
              >
                <ExternalLink size={13} /> Open Windows Xbox App
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => onImportLocalFile('xbox')}
              >
                <Upload size={13} /> Import Local Xbox Save File...
              </button>
            </div>
          </section>

          {/* Step 2: Confirm Account & Connect to GTA VI Cloud Storage */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">2</span>
                <div>
                  <h3>Connect to GTA VI Cloud Connected Storage</h3>
                  <p>Confirm your Microsoft account and attach to your GTA VI Xbox Series cloud save container.</p>
                </div>
              </div>
              <PillBadge tone={xbox?.connected ? 'green' : 'neutral'}>
                {xbox?.connected ? 'Connected' : 'Waiting'}
              </PillBadge>
            </div>

            {xbox?.games && xbox.games.length > 0 && (
              <div className="se-console-select-row">
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Detected Title:</label>
                <select
                  className="se-native-compact-select"
                  value={selectedTitleId}
                  onChange={(e) => setSelectedTitleId(e.target.value)}
                >
                  {xbox.games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.id})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="se-btn-group">
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={!xbox?.identity || jobRunning || !!busy}
                onClick={handleXboxConfirm}
              >
                {busy === 'xbox-confirm' ? <Loader2 size={13} className="se-spin" /> : <Link2 size={13} />}
                Confirm Account &amp; Connect Cloud
              </button>
            </div>
          </section>

          {/* Step 3: Pull Saves from Xbox Cloud & Edit */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">3</span>
                <div>
                  <h3>Download Saves from Xbox Cloud &amp; Edit</h3>
                  <p>Pulls your latest cloud story saves locally so you can edit cash, garage, wardrobe, world stats, and trophies.</p>
                </div>
              </div>
              <PillBadge tone={xbox?.saves && xbox.saves.length > 0 ? 'purple' : 'neutral'}>
                {xbox?.saves?.length || 0} save(s)
              </PillBadge>
            </div>

            <div className="se-btn-group" style={{ marginBottom: xbox?.saves?.length ? 12 : 0 }}>
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={!xbox?.connected || jobRunning || !!busy}
                onClick={handleXboxDownload}
              >
                {busy === 'xbox-download' ? <Loader2 size={13} className="se-spin" /> : <CloudDownload size={13} />}
                Download Saves from Xbox Cloud
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={!xbox?.batch || jobRunning || !!busy}
                onClick={() => handleXboxOpenEditor()}
              >
                {busy === 'xbox-editor' ? <Loader2 size={13} className="se-spin" /> : <CheckCircle2 size={13} />}
                Open Latest in Editor
              </button>
              {xbox?.folder && (
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  onClick={() => saveEditorClient.xboxOpenFolder('download').catch((e) => onNotify(String(e), 'error'))}
                >
                  <FolderOpen size={13} /> Open Folder
                </button>
              )}
            </div>

            {xbox?.saves && xbox.saves.length > 0 && (
              <div className="se-backup-list">
                {xbox.saves.map((s) => {
                  const slotKey = s.slot || s.container;
                  return (
                    <div key={s.container} className="se-backup-row">
                      <div>
                        <div className="se-backup-name">
                          {s.title || s.slot || s.container}
                          {typeof s.percent === 'number' && <PillBadge tone="purple">{s.percent.toFixed(1)}%</PillBadge>}
                        </div>
                        <div className="se-backup-meta">
                          Container: {s.container}
                          {s.savedAt ? ` · Saved ${new Date(s.savedAt).toLocaleString()}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="se-btn se-btn-primary se-btn-sm"
                        disabled={!xbox?.batch || jobRunning || !!busy}
                        onClick={() => handleXboxOpenEditor(slotKey)}
                      >
                        {busy === `xbox-editor-${slotKey}` ? (
                          <Loader2 size={13} className="se-spin" />
                        ) : (
                          <CheckCircle2 size={13} />
                        )}
                        Open in Editor
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Step 4: Send Edited Saves Back to Xbox Cloud */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">4</span>
                <div>
                  <h3>Send Edited Saves Back to Xbox Cloud</h3>
                  <p>Re-signs and uploads your edited story saves back to Xbox Live Connected Storage with an automatic pre-upload restore point.</p>
                </div>
              </div>
              <PillBadge tone={(xbox?.pending || 0) > 0 ? 'green' : 'neutral'}>
                {xbox?.pending || 0} modified container(s)
              </PillBadge>
            </div>

            <div className="se-btn-group" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={!xbox?.connected || !xbox?.batch || (xbox?.pending || 0) === 0 || jobRunning || !!busy}
                onClick={() => setConfirmAction('xbox-upload')}
              >
                <CloudUpload size={13} /> Send Edited Saves to Xbox Cloud
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={!xbox?.batch || jobRunning || !!busy}
                onClick={() => run('xbox-backup', async () => { await saveEditorClient.xboxBackup(); })}
              >
                <Save size={13} /> Save Local Backup Copy
              </button>
              {xbox?.canRestore && (
                <button
                  type="button"
                  className="se-btn se-btn-danger se-btn-sm"
                  disabled={!xbox?.connected || jobRunning || !!busy}
                  onClick={() => setConfirmAction('xbox-restore')}
                >
                  <RotateCcw size={13} /> Restore Pre-Upload Cloud Backup
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ==================== PLAYSTATION 5 WORKFLOW ==================== */}
      {activeTab === 'ps5' && (
        <div className="se-console-flow">
          {/* Step 1: GarlicSaves Sign-In / Own Jailbroken PS5 Worker */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">1</span>
                <div>
                  <h3>Sign In to GarlicSaves (PS5 Save Decryption &amp; Re-Signing)</h3>
                  <p>Required to decrypt and re-sign retail PS5 saves (no jailbreak needed), or use your own jailbroken PS5 worker below.</p>
                </div>
              </div>
              <PillBadge tone={garlic?.signedIn ? 'green' : garlicWaiting ? 'amber' : 'neutral'}>
                {garlic?.signedIn
                  ? garlic.username
                    ? `Signed In (${garlic.username})`
                    : 'Signed In'
                  : garlicWaiting
                    ? 'Waiting for Browser...'
                    : 'Not Signed In'}
              </PillBadge>
            </div>

            {garlicWaiting && garlic?.signin?.code && (
              <div className="se-garlic-code-box">
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Authorize this device code in your browser:</div>
                  <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '0.14em', color: '#e9d5ff', marginTop: 2 }}>
                    {garlic.signin.code}
                  </div>
                  {garlic.signin.expiresIn ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Expires in {garlic.signin.expiresIn}s
                    </div>
                  ) : null}
                </div>
                <div className="se-btn-group">
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(garlic.signin?.code || '');
                      onNotify('Copied GarlicSaves code to clipboard.', 'info');
                    }}
                  >
                    <Copy size={13} /> Copy Code
                  </button>
                  {garlic.signin.link && (
                    <button
                      type="button"
                      className="se-btn se-btn-primary se-btn-sm"
                      onClick={() => window.lightLauncher.openExternal(garlic.signin!.link!)}
                    >
                      <ExternalLink size={13} /> Open Sign-In Page
                    </button>
                  )}
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => run('ps5-signin-cancel', async () => { await saveEditorClient.ps5SignInCancel(); })}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="se-btn-group" style={{ flexWrap: 'wrap' }}>
              {!garlic?.signedIn ? (
                <button
                  type="button"
                  className="se-btn se-btn-primary se-btn-sm"
                  disabled={!!busy || garlicWaiting}
                  onClick={handlePs5SignIn}
                >
                  {busy === 'ps5-signin' ? <Loader2 size={13} className="se-spin" /> : <KeyRound size={13} />}
                  Sign In to GarlicSaves
                </button>
              ) : (
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  disabled={!!busy}
                  onClick={() => run('ps5-signout', async () => { await saveEditorClient.ps5SignOut(); })}
                >
                  <LogOut size={13} /> Sign Out of GarlicSaves
                </button>
              )}
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => setShowWorkerConfig((v) => !v)}
              >
                <Server size={13} /> {showWorkerConfig ? 'Hide Own Jailbroken PS5 Worker' : 'Own Jailbroken PS5 Worker (Optional)'}
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => onImportLocalFile('ps5')}
              >
                <Upload size={13} /> Import Local PS5 File...
              </button>
            </div>

            {showWorkerConfig && (
              <div className="se-worker-box">
                <div className="se-inline-fields" style={{ marginBottom: 10 }}>
                  <label className="se-field-col" style={{ flex: 2 }}>
                    <span>Jailbroken PS5 IP Address</span>
                    <input
                      className="se-input"
                      placeholder="192.168.1.50"
                      value={workerHost}
                      onChange={(e) => setWorkerHost(e.target.value)}
                    />
                  </label>
                  <label className="se-field-col">
                    <span>Key Port</span>
                    <input
                      className="se-input"
                      value={workerKeyPort}
                      onChange={(e) => setWorkerKeyPort(e.target.value)}
                    />
                  </label>
                  <label className="se-field-col">
                    <span>Job Port</span>
                    <input
                      className="se-input"
                      value={workerJobPort}
                      onChange={(e) => setWorkerJobPort(e.target.value)}
                    />
                  </label>
                </div>
                <div className="se-btn-group">
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() =>
                      run('worker-test', async () => {
                        const r = await saveEditorClient.ps5WorkerTest({
                          host: workerHost.trim(),
                          keyPort: Number(workerKeyPort) || 9022,
                          jobPort: Number(workerJobPort) || 9023
                        });
                        onNotify(`Worker test result: ${JSON.stringify(r)}`, 'info', 'Worker Test');
                      })
                    }
                  >
                    Test Connection
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    onClick={() =>
                      run('worker-save', async () => {
                        await saveEditorClient.ps5WorkerSave({
                          on: true,
                          host: workerHost.trim(),
                          keyPort: Number(workerKeyPort) || 9022,
                          jobPort: Number(workerJobPort) || 9023
                        });
                        onNotify('Saved jailbroken PS5 local worker settings.', 'success', 'Worker Enabled');
                      })
                    }
                  >
                    Enable Local Worker
                  </button>
                  {engineState?.ownPs5?.on && (
                    <button
                      type="button"
                      className="se-btn se-btn-danger se-btn-sm"
                      onClick={() =>
                        run('worker-off', async () => {
                          await saveEditorClient.ps5WorkerSave({ on: false });
                          onNotify('Disabled local PS5 worker.', 'info');
                        })
                      }
                    >
                      Disable
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Step 2: Discover & Connect to PS5 Console */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">2</span>
                <div>
                  <h3>Connect to Your PlayStation 5 (Same Local Network)</h3>
                  <p>Scan your LAN for your PS5 or enter its IP address (PS5 Settings → Network → Connection Status).</p>
                </div>
              </div>
              <PillBadge tone={ps5Console ? 'green' : 'neutral'}>
                {ps5Console ? `${ps5Console.name || 'PS5'} (${ps5Console.host})` : 'No PS5 Connected'}
              </PillBadge>
            </div>

            <div className="se-btn-group" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={jobRunning || !!busy}
                onClick={handlePs5Discover}
              >
                {busy === 'ps5-discover' ? <Loader2 size={13} className="se-spin" /> : <Radar size={13} />}
                Scan Network for PS5
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={jobRunning || !!busy}
                onClick={handlePs5ConnectLast}
              >
                <Wifi size={13} /> Connect Last PS5
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={!!busy}
                onClick={() =>
                  run('ps5-fw', async () => {
                    const fw = await saveEditorClient.ps5FirewallAllow();
                    onNotify(
                      fw.ok !== false
                        ? 'Windows Firewall rules allowed for PS5 Data Transfer.'
                        : fw.error || 'Could not update firewall rules.',
                      fw.ok !== false ? 'success' : 'warning',
                      'Windows Firewall'
                    );
                  })
                }
              >
                <Shield size={13} /> Allow Firewall Rules
              </button>
            </div>

            <div className="se-console-ip-row">
              <input
                className="se-input"
                placeholder="Manual PS5 IP (e.g. 192.168.1.42)"
                value={manualPs5Host}
                onChange={(e) => setManualPs5Host(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && manualPs5Host.trim()) handlePs5Connect(manualPs5Host);
                }}
              />
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={!manualPs5Host.trim() || jobRunning || !!busy}
                onClick={() => handlePs5Connect(manualPs5Host)}
              >
                Connect IP
              </button>
            </div>

            {discoveredPs5.length > 0 && (
              <div className="se-backup-list" style={{ marginTop: 10 }}>
                {discoveredPs5.map((c) => (
                  <div key={c.host} className="se-backup-row">
                    <div>
                      <div className="se-backup-name">
                        {c.name || 'PlayStation 5'} <PillBadge tone="neutral">{c.host}</PillBadge>
                        {c.paired && <PillBadge tone="green">Paired</PillBadge>}
                      </div>
                      {c.model && <div className="se-backup-meta">Model: {c.model}</div>}
                    </div>
                    <button
                      type="button"
                      className="se-btn se-btn-primary se-btn-sm"
                      onClick={() => handlePs5Connect(c.host)}
                    >
                      Select PS5
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Step 3: Pair & Pull Saves from PS5 */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">3</span>
                <div>
                  <h3>Pair with PS5 &amp; Download GTA VI Saves</h3>
                  <p>On your PS5, open Settings → System → System Software → Data Transfer, then pair and pull your saves.</p>
                </div>
              </div>
              <PillBadge tone={ps5Paired ? 'green' : 'neutral'}>
                {ps5Paired ? 'Paired' : 'Not Paired'}
              </PillBadge>
            </div>

            <div className="se-btn-group" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={!ps5Console || (!garlic?.signedIn && !engineState?.ownPs5?.on) || jobRunning || !!busy}
                onClick={handlePs5Pair}
              >
                <Link2 size={13} /> {ps5Paired ? 'Re-Pair PS5' : 'Pair with PS5'}
              </button>
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={!ps5Console || (!garlic?.signedIn && !engineState?.ownPs5?.on) || jobRunning || !!busy}
                onClick={() => handlePs5Download(false)}
              >
                {busy === 'ps5-download' ? <Loader2 size={13} className="se-spin" /> : <CloudDownload size={13} />}
                Download Saves from PS5
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                disabled={!ps5Console || (!garlic?.signedIn && !engineState?.ownPs5?.on) || jobRunning || !!busy}
                onClick={() => run('ps5-retry', async () => { await saveEditorClient.ps5RetryDecrypt(); })}
              >
                <RefreshCw size={13} /> Retry Decrypt
              </button>
              {ps5Paired && (
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  disabled={jobRunning || !!busy}
                  onClick={() => run('ps5-forget', async () => { await saveEditorClient.ps5ForgetPairing(); })}
                >
                  Forget Pairing
                </button>
              )}
            </div>
          </section>

          {/* Step 4: Send Edited Saves Back to PS5 */}
          <section className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-step-num">4</span>
                <div>
                  <h3>Send Edited Saves Back to PlayStation 5</h3>
                  <p>After committing your edits in Save Editor, re-encrypt and transfer the modified saves right back to your PS5.</p>
                </div>
              </div>
              <PillBadge tone={engineState?.readyToUpload ? 'green' : 'neutral'}>
                {engineState?.readyToUpload ? 'Ready to Send' : 'No Edits Staged'}
              </PillBadge>
            </div>

            {engineState?.users && engineState.users.length > 1 && (
              <div className="se-console-select-row">
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Target PS5 Account (optional transfer):</label>
                <select
                  className="se-native-compact-select"
                  value={ps5TargetUser}
                  onChange={(e) => setPs5TargetUser(e.target.value)}
                >
                  <option value="">Same account ({engineState.user?.name || engineState.user?.id || 'Original'})</option>
                  {engineState.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name || u.id} ({u.id})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="se-console-opts-row">
              <label className="se-inline-check">
                <input type="checkbox" checked={ps5Ipv4} onChange={(e) => setPs5Ipv4(e.target.checked)} />
                <span>Force IPv4 Transfer</span>
              </label>
              <label className="se-inline-check">
                <input type="checkbox" checked={ps5GlobalIpv6} onChange={(e) => setPs5GlobalIpv6(e.target.checked)} />
                <span>Use Global IPv6</span>
              </label>
            </div>

            <div className="se-btn-group">
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={!ps5Console || (!engineState?.readyToUpload && !ps5TargetUser) || jobRunning || !!busy}
                onClick={() => setConfirmAction('ps5-upload')}
              >
                <CloudUpload size={13} /> Send Edited Saves to PS5
              </button>
            </div>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction === 'xbox-upload'
            ? 'Send Edited Saves to Xbox Cloud?'
            : confirmAction === 'xbox-restore'
              ? 'Restore Pre-Upload Backup to Xbox Cloud?'
              : 'Send Edited Saves to PlayStation 5?'
        }
        description={
          confirmAction === 'xbox-upload'
            ? 'This uploads your edited GTA VI saves to your Xbox Live Connected Storage account. A pre-upload restore point is kept automatically.'
            : confirmAction === 'xbox-restore'
              ? 'This overwrites your current Xbox Cloud saves with the pre-upload backup snapshot.'
              : 'This transfers your re-signed GTA VI saves back to your PlayStation 5 over Data Transfer. Make sure GTA VI is closed on your PS5.'
        }
        confirmLabel={
          confirmAction === 'xbox-restore' ? 'Restore Cloud Backup' : 'Confirm & Send to Console'
        }
        danger={confirmAction === 'xbox-restore'}
        onConfirm={() => {
          if (confirmAction === 'xbox-upload') handleXboxUploadConfirmed();
          else if (confirmAction === 'xbox-restore') handleXboxRestoreConfirmed();
          else if (confirmAction === 'ps5-upload') handlePs5UploadConfirmed();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
