import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FolderOpen,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Upload
} from 'lucide-react';
import {
  LauncherSettings,
  LauncherStateSnapshot,
  SaveGarageApplyResult,
  SaveGaragePcSaveInfo,
  SaveGarageStatus
} from '../../electron/services/types';

interface SaveGarageViewProps {
  state: LauncherStateSnapshot;
  onUpdateSettings: (patch: Partial<LauncherSettings>) => Promise<void>;
  onToast: (msg: string) => void;
  onGoToPlay: () => void;
}

export const SaveGarageView: React.FC<SaveGarageViewProps> = ({
  state,
  onUpdateSettings,
  onToast,
  onGoToPlay
}) => {
  const [status, setStatus] = useState<SaveGarageStatus | null>(null);
  const [pcSaves, setPcSaves] = useState<SaveGaragePcSaveInfo[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [lastApplied, setLastApplied] = useState<SaveGarageApplyResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const didAutoStart = useRef(false);

  const refreshStatus = useCallback(async () => {
    try {
      const st = await window.lightLauncher.saveGarageStatus();
      setStatus(st);
      return st;
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, []);

  const inspectPcSaves = useCallback(async () => {
    try {
      const res = await window.lightLauncher.saveGarageInspectPc();
      setPcSaves(res.saves);
      if (res.saves.length > 0 && !selectedSlot) {
        setSelectedSlot(res.saves[0].slot);
      }
      return res;
    } catch {
      return null;
    }
  }, [selectedSlot]);

  useEffect(() => {
    let active = true;
    (async () => {
      const st = await refreshStatus();
      if (!active || !st) return;

      if (st.installed && !st.running && !st.starting && !didAutoStart.current) {
        didAutoStart.current = true;
        setBusyAction('Starting Save Editor engine...');
        setErrorMsg(null);
        try {
          const started = await window.lightLauncher.saveGarageStart();
          if (!active) return;
          setStatus(started);
          setIframeKey((k) => k + 1);
          await inspectPcSaves();
        } catch (e) {
          if (active) setErrorMsg(e instanceof Error ? e.message : String(e));
        } finally {
          if (active) setBusyAction(null);
        }
      } else if (st.running) {
        inspectPcSaves();
      }
    })();

    const poll = setInterval(() => {
      refreshStatus();
    }, 3000);

    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [refreshStatus, inspectPcSaves]);

  const handleStartOrRestart = async (isRestart: boolean) => {
    setBusyAction(isRestart ? 'Restarting Save Editor...' : 'Starting Save Editor...');
    setErrorMsg(null);
    try {
      const st = isRestart
        ? await window.lightLauncher.saveGarageRestart()
        : await window.lightLauncher.saveGarageStart();
      setStatus(st);
      setIframeKey((k) => k + 1);
      await inspectPcSaves();
      onToast(isRestart ? 'Save Editor restarted.' : 'Save Editor ready!');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErrorMsg(msg);
      onToast(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadPcSave = async () => {
    setBusyAction('Loading your PC save into Save Editor...');
    setErrorMsg(null);
    setLastApplied(null);
    try {
      const res = await window.lightLauncher.saveGarageLoadPc(selectedSlot || undefined);
      setPcSaves(res.allSaves);
      setSelectedSlot(res.opened.slot);
      await refreshStatus();
      setIframeKey((k) => k + 1);
      onToast(`Loaded ${res.opened.slot} ("${res.opened.title}") into Save Editor.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErrorMsg(msg);
      onToast(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyToPc = async () => {
    if (state.gameRunning) {
      onToast('Close GTA VI before applying an edited save to PC.');
      return;
    }
    setBusyAction('Backing up saves, signing PC Port container, and installing...');
    setErrorMsg(null);
    try {
      const res = await window.lightLauncher.saveGarageApplyPc(selectedSlot || undefined);
      setLastApplied(res);
      await refreshStatus();
      onToast(`Applied ${res.appliedSlot} (${res.versionFolder}) to LarpCity! Backup saved.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErrorMsg(msg);
      onToast(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickSaveEditorDir = async () => {
    const dir = await window.lightLauncher.pickFolder('Select Save Editor Engine Folder');
    if (!dir) return;
    await onUpdateSettings({ saveGarageDir: dir });
    didAutoStart.current = false;
    await handleStartOrRestart(true);
  };

  const step1Done = Boolean(status?.activeSaveOpen);
  const step2Done = Boolean(status?.activeSaveOpen && status?.activeSaveModified);
  const step3Done = Boolean(lastApplied);
  const activeStep = step3Done ? 4 : step2Done ? 3 : step1Done ? 2 : 1;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        gap: 8,
        overflow: 'hidden'
      }}
    >
      {/* Sleek Single-Row Native Toolbar (Leaves >90% Viewport for Save Editor) */}
      <div
        className="panel"
        style={{
          padding: '8px 12px',
          marginBottom: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          background: 'rgba(12, 14, 21, 0.92)',
          borderColor: 'rgba(255, 255, 255, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Sliders size={15} style={{ color: 'var(--accent-purple)' }} />
            <span style={{ fontWeight: 700, fontSize: 13.5, letterSpacing: '0.04em' }}>
              SAVE EDITOR
            </span>
          </div>

          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: 999,
              background: status?.running ? 'rgba(34, 197, 94, 0.12)' : 'rgba(245, 158, 11, 0.12)',
              border: `1px solid ${status?.running ? 'rgba(34, 197, 94, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
              color: status?.running ? '#4ade80' : '#fbbf24'
            }}
          >
            {status?.running
              ? 'Engine Ready'
              : status?.starting || busyAction
                ? 'Starting...'
                : status?.installed
                  ? 'Offline'
                  : 'Missing Engine'}
          </span>

          {status?.running && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '3px 9px',
                borderRadius: 999,
                background: status.activeSaveOpen ? 'rgba(168, 85, 247, 0.14)' : 'rgba(255, 255, 255, 0.05)',
                border: `1px solid ${status.activeSaveOpen ? 'rgba(168, 85, 247, 0.35)' : 'var(--border-hairline)'}`,
                color: status.activeSaveOpen ? '#d8b4fe' : 'var(--text-secondary)'
              }}
            >
              {status.activeSaveOpen
                ? `${status.activeSaveSlot || 'PC Save'}${status.activeSaveModified ? ' · Edited' : ''}`
                : 'No Save Loaded'}
            </span>
          )}

          {lastApplied && (
            <button
              className="btn btn-primary"
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={onGoToPlay}
            >
              <Play size={12} /> Installed {lastApplied.appliedSlot} ({lastApplied.versionFolder}) · Play Now
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
          {pcSaves.length > 0 && (
            <select
              value={selectedSlot}
              onChange={(e) => setSelectedSlot(e.target.value)}
              disabled={Boolean(busyAction)}
              title="Select PC save slot"
              style={{
                background: 'rgba(8, 10, 16, 0.9)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 8,
                padding: '5px 10px',
                fontSize: 12,
                maxWidth: 210
              }}
            >
              {pcSaves.map((s) => (
                <option key={s.id} value={s.slot} style={{ background: '#0f1118' }}>
                  {s.slot === 'SARC0015' ? 'Autosave (SARC0015)' : s.slot} — {s.title}
                </option>
              ))}
            </select>
          )}

          <button
            className="btn btn-primary"
            style={{ padding: '6px 12px', fontSize: 12 }}
            disabled={Boolean(busyAction) || !status?.running}
            onClick={handleLoadPcSave}
          >
            <Upload size={13} /> 1. Load PC Save
          </button>

          <button
            className="btn"
            style={{
              padding: '6px 12px',
              fontSize: 12,
              background:
                status?.activeSaveOpen && !state.gameRunning
                  ? 'linear-gradient(135deg, rgba(34, 197, 94, 0.22), rgba(16, 185, 129, 0.18))'
                  : undefined,
              borderColor:
                status?.activeSaveOpen && !state.gameRunning ? 'rgba(34, 197, 94, 0.45)' : undefined
            }}
            disabled={Boolean(busyAction) || !status?.running || !status?.activeSaveOpen || state.gameRunning}
            onClick={handleApplyToPc}
            title={state.gameRunning ? 'Close GTA VI before applying edits' : 'Auto-backup & apply edited save to PC'}
          >
            <Download size={13} /> 2. Apply to PC
          </button>

          <button
            className="btn"
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setShowGuide((v) => !v)}
            title="Toggle 4-step PC Save walkthrough"
          >
            <BookOpen size={13} /> Guide · Step {activeStep}/4{' '}
            {showGuide ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {status?.running && (
            <>
              <button
                className="btn"
                style={{ padding: '6px 8px' }}
                onClick={() => setIframeKey((k) => k + 1)}
                title="Reload Save Editor"
              >
                <RefreshCw size={13} />
              </button>
              <button
                className="btn"
                style={{ padding: '6px 8px' }}
                onClick={() => status.url && window.lightLauncher.openExternal(status.url)}
                title="Pop out in browser"
              >
                <ExternalLink size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Collapsible 4-Step PC Save Guide Drawer */}
      {showGuide && (
        <div
          className="panel"
          style={{
            padding: '10px 14px',
            marginBottom: 0,
            background: 'rgba(14, 16, 26, 0.95)',
            borderColor: 'rgba(168, 85, 247, 0.28)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700 }}>
              <Sparkles size={14} style={{ color: 'var(--accent-purple)' }} />
              PC Save Editing Guide — Step {activeStep} of 4
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={13} style={{ color: '#4ade80' }} />
              Automatic backup runs before every apply · Native PC Port ASAV v2 format
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
            {[
              {
                num: 1,
                title: 'Load Your PC Save',
                done: step1Done,
                body: 'Close GTA VI, pick a slot above (e.g. SARC0015 Autosave), and click "1. Load PC Save".'
              },
              {
                num: 2,
                title: 'Edit & Save Below',
                done: step2Done,
                body: 'Edit Money, Garage, Outfits, Weapons, or 100% Completion below, then click "Save edits to this save".'
              },
              {
                num: 3,
                title: 'Apply Back to PC',
                done: step3Done,
                body: 'Click "2. Apply to PC". Your current saves are backed up automatically and the new v<N+1> save is installed.'
              },
              {
                num: 4,
                title: 'Launch & Load',
                done: false,
                body: 'Switch to PLAY and launch GTA VI. Your edited save is marked newest and ready to load.'
              }
            ].map((step) => {
              const isCurrent = activeStep === step.num;
              return (
                <div
                  key={step.num}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: step.done
                      ? 'rgba(34, 197, 94, 0.08)'
                      : isCurrent
                        ? 'rgba(168, 85, 247, 0.12)'
                        : 'rgba(8, 10, 16, 0.6)',
                    border: `1px solid ${
                      step.done
                        ? 'rgba(34, 197, 94, 0.35)'
                        : isCurrent
                          ? 'rgba(168, 85, 247, 0.45)'
                          : 'var(--border-hairline)'
                    }`
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      marginBottom: 3,
                      color: step.done ? '#4ade80' : isCurrent ? '#d8b4fe' : 'var(--text-primary)'
                    }}
                  >
                    {step.done ? <CheckCircle2 size={13} /> : <span>{step.num}.</span>}
                    {step.title}
                  </div>
                  <div style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--text-secondary)' }}>{step.body}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Status / Error Bar */}
      {(busyAction || errorMsg || state.gameRunning) && (
        <div
          style={{
            padding: '7px 12px',
            borderRadius: 8,
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            background: errorMsg
              ? 'rgba(239, 68, 68, 0.14)'
              : state.gameRunning
                ? 'rgba(245, 158, 11, 0.14)'
                : 'rgba(56, 189, 248, 0.12)',
            border: `1px solid ${
              errorMsg
                ? 'rgba(239, 68, 68, 0.38)'
                : state.gameRunning
                  ? 'rgba(245, 158, 11, 0.38)'
                  : 'rgba(56, 189, 248, 0.35)'
            }`
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={14} />
            <span>
              {busyAction
                ? busyAction
                : errorMsg
                  ? errorMsg
                  : 'GTA VI is running — close the game before applying edited saves to PC.'}
            </span>
          </div>
          {errorMsg && (
            <button className="btn" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => setErrorMsg(null)}>
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Full-Height Native-Themed Save Editor Workspace */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          borderRadius: 10,
          overflow: 'hidden',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          background: '#090b11',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {status?.running && status.url ? (
          <iframe
            key={iframeKey}
            src={status.url}
            title="Save Editor"
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              background: '#090b11'
            }}
          />
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              padding: 32,
              textAlign: 'center'
            }}
          >
            <Sliders size={36} style={{ color: 'var(--accent-purple)', opacity: 0.9 }} />
            <div style={{ fontSize: 16, fontWeight: 700 }}>
              {busyAction
                ? busyAction
                : status?.installed
                  ? 'Save Editor Engine Ready'
                  : 'Save Editor Engine Not Found'}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 460, lineHeight: 1.5 }}>
              {status?.installed
                ? 'Start the local Save Editor engine to inspect and edit your GTA VI PC saves directly inside Light Launcher.'
                : 'Select the Save Editor engine folder if it was moved outside the bundled resources directory.'}
            </div>
            <div className="btn-row">
              {status?.installed && (
                <button
                  className="btn btn-primary"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleStartOrRestart(false)}
                >
                  <RotateCcw size={14} /> Start Save Editor
                </button>
              )}
              <button className="btn" onClick={handlePickSaveEditorDir}>
                <FolderOpen size={14} /> Locate Engine Folder
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
