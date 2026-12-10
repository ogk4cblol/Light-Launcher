import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MoreVertical,
  ChevronDown,
  FolderOpen,
  Save,
  Settings,
  ShieldCheck,
  Wrench,
  RefreshCw,
  Layers,
  Play,
  Square,
  Download,
  Cpu,
  Sparkles,
  Loader2,
  Gamepad2,
  Check
} from 'lucide-react';
import { ConsolePreset, InstallPlan, LauncherStateSnapshot } from '../../electron/services/types';
import { DROPDOWN_VARIANTS, HERO_ITEM, HERO_STAGGER } from '../lib/motion';
import { GtaViLogo } from './GtaViLogo';

interface HomeViewProps {
  state: LauncherStateSnapshot;
  pendingUpdate: InstallPlan | null;
  onPrimaryAction: () => void;
  onLaunchWithoutMods: () => void;
  onStopGame: () => void;
  onSelectConsole: (preset: ConsolePreset) => void;
  onOpenShortcut: (kind: 'game' | 'package' | 'saves' | 'config') => void;
  onVerify: () => void;
  onCheckUpdates: () => void;
  onBackupNow: () => void;
  onOpenVersionsModal: () => void;
  onOpenSetupWizard: () => void;
}

export function formatPlaytime(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds < 60) {
    return totalSeconds > 0 ? '< 1 min' : 'Not played yet';
  }
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

function formatSpeed(bps: number): string {
  if (bps < 1024) return `${bps} B/s`;
  if (bps < 1048576) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${(bps / 1048576).toFixed(1)} MB/s`;
}

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  pendingUpdate,
  onPrimaryAction,
  onLaunchWithoutMods,
  onStopGame,
  onSelectConsole,
  onOpenShortcut,
  onVerify,
  onCheckUpdates,
  onBackupNow,
  onOpenVersionsModal,
  onOpenSetupWizard
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (consoleRef.current && !consoleRef.current.contains(e.target as Node)) setConsoleOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const { settings, hardware, gameValidation, runtimeValid, runtimeVersion, gameRunning, gameLaunching, menyoo } =
    state;

  let primaryLabel = 'PLAY';
  let primaryClass = 'play-btn';
  if (gameRunning) {
    primaryLabel = 'RUNNING';
    primaryClass = 'play-btn running';
  } else if (gameLaunching) {
    primaryLabel = 'LAUNCHING';
    primaryClass = 'play-btn';
  } else if (!gameValidation.valid) {
    primaryLabel = 'LOCATE GAME';
    primaryClass = 'play-btn repair';
  } else if (!runtimeValid) {
    primaryLabel = settings.larpDir ? 'REPAIR' : 'INSTALL';
    primaryClass = 'play-btn update';
  } else if (pendingUpdate && pendingUpdate.resolvable) {
    primaryLabel = 'UPDATE';
    primaryClass = 'play-btn update';
  }

  const budgetLabel =
    settings.streamBudget === 'default'
      ? settings.consolePreset === 'series-s'
        ? 'default budget (3977 MB)'
        : 'default budget (6236 MB)'
      : `${settings.streamBudget} MB budget`;

  const activeDownload = state.activeDownloads.find(
    (d) => d.status === 'downloading' || d.status === 'verifying' || d.status === 'extracting'
  );

  const isReady = gameValidation.valid && runtimeValid;

  return (
    <motion.div
      className="home-hero"
      variants={HERO_STAGGER}
      initial="hidden"
      animate="show"
    >
      {/* Clean transparent GTA VI logo — no square cover box duplication */}
      <motion.div className="game-logo-box" variants={HERO_ITEM}>
        <GtaViLogo />
      </motion.div>

      {/* Play + Three-dot row */}
      <motion.div className="play-row" ref={menuRef} variants={HERO_ITEM}>
        <motion.button
          className={primaryClass}
          disabled={gameLaunching}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.975 }}
          onClick={gameRunning ? onStopGame : onPrimaryAction}
          title={gameRunning ? 'Click to stop GTA VI' : primaryLabel}
        >
          {gameLaunching ? (
            <Loader2 size={17} className="spin" />
          ) : gameRunning ? (
            <Square size={15} fill="currentColor" />
          ) : primaryLabel === 'UPDATE' || primaryLabel === 'INSTALL' ? (
            <Download size={16} />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
          <span>{primaryLabel}</span>
        </motion.button>

        <motion.button
          className="more-btn"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setMenuOpen((v) => !v)}
          title="More options"
        >
          <MoreVertical size={18} />
        </motion.button>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              className="dropdown-menu"
              variants={DROPDOWN_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('game'); }}>
                <FolderOpen size={14} /> Open game directory
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('package'); }}>
                <FolderOpen size={14} /> Open package directory
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('saves'); }}>
                <Save size={14} /> Open saves directory
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('config'); }}>
                <Settings size={14} /> Open runtime configuration
              </button>
              <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '5px 0' }} />
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onVerify(); }}>
                <ShieldCheck size={14} /> Verify installation
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onCheckUpdates(); }}>
                <RefreshCw size={14} /> Check for updates
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenVersionsModal(); }}>
                <Layers size={14} /> Manage installed versions
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onBackupNow(); }}>
                <Save size={14} /> Create save backup
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenSetupWizard(); }}>
                <Wrench size={14} /> Run setup wizard
              </button>
              <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '5px 0' }} />
              <button
                className="dropdown-item"
                disabled={!isReady || gameRunning}
                onClick={() => { setMenuOpen(false); onLaunchWithoutMods(); }}
              >
                <Play size={14} /> Launch without managed mods
              </button>
              {gameRunning && (
                <button
                  className="dropdown-item danger"
                  onClick={() => { setMenuOpen(false); onStopGame(); }}
                >
                  <Square size={14} /> Stop game (unsaved progress lost)
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Console Selector */}
      <motion.div className="console-box" ref={consoleRef} variants={HERO_ITEM}>
        <button className="console-trigger" onClick={() => setConsoleOpen((v) => !v)}>
          <div>
            <span className="console-label">CONSOLE</span>
            <span className="console-value">
              <Gamepad2 size={14} color="rgba(255,255,255,0.75)" />
              {settings.consolePreset === 'series-s' ? 'Xbox Series S' : 'Xbox Series X'}
            </span>
          </div>
          <motion.span
            animate={{ rotate: consoleOpen ? 180 : 0 }}
            transition={{ duration: 0.16 }}
            style={{ display: 'inline-flex' }}
          >
            <ChevronDown size={16} color="rgba(255,255,255,0.68)" />
          </motion.span>
        </button>

        <AnimatePresence>
          {consoleOpen && (
            <motion.div
              className="console-menu"
              variants={DROPDOWN_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <button
                className={`console-option ${settings.consolePreset === 'series-x' ? 'selected' : ''}`}
                onClick={() => { setConsoleOpen(false); onSelectConsole('series-x'); }}
              >
                <span style={{ fontWeight: 600, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Xbox Series X {hardware.recommendedConsole === 'series-x' ? '· Recommended' : ''}</span>
                  {settings.consolePreset === 'series-x' && <Check size={14} color="#86efac" />}
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Highest visual preset · 6236 MB default budget · 12+ GB VRAM
                </span>
              </button>
              <button
                className={`console-option ${settings.consolePreset === 'series-s' ? 'selected' : ''}`}
                onClick={() => { setConsoleOpen(false); onSelectConsole('series-s'); }}
              >
                <span style={{ fontWeight: 600, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Xbox Series S {hardware.recommendedConsole === 'series-s' ? '· Recommended' : ''}</span>
                  {settings.consolePreset === 'series-s' && <Check size={14} color="#86efac" />}
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Lighter VRAM preset · 3977 MB default budget · Best for 6–12 GB VRAM
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Clean Status & Hardware Information */}
      <motion.div className="meta-lines" variants={HERO_ITEM}>
        <div className="meta-primary">
          {settings.frameRate} fps &nbsp;·&nbsp; {budgetLabel}
        </div>
        <div className="meta-status-row">
          <span className={`status-dot ${isReady ? 'ok' : 'warn'}`} />
          <span>
            {gameRunning
              ? 'Game is running'
              : !gameValidation.valid
                ? 'Game directory required'
                : !runtimeValid
                  ? 'LarpCity runtime required'
                  : 'Ready to play'}
          </span>
        </div>
        <div className="meta-path" title={settings.gameDir || 'Game folder not configured'}>
          Game: {settings.gameDir || 'Not selected'}
        </div>
        <div className="status-strip">
          <span className={`pill ${runtimeValid ? 'ok' : 'warn'}`} title={settings.larpDir || 'No runtime installed'}>
            LarpCity {runtimeValid ? runtimeVersion || 'Ready' : 'Missing'}
          </span>
          <span className="pill" title={menyoo.installed ? `Hotkey: ${menyoo.openKey}` : 'Install from MODS tab'}>
            <Sparkles size={11} />
            Menyoo {menyoo.installed ? (menyoo.enabled ? 'Active' : 'Disabled') : 'Off'}
          </span>
          <span className="pill" title={`${hardware.primaryGpu.name} · Driver ${hardware.primaryGpu.driverVersion}`}>
            <Cpu size={11} />
            {hardware.primaryGpu.name.replace(/^NVIDIA GeForce /i, '')}
          </span>
        </div>
      </motion.div>

      {/* Active Download Progress Bar */}
      <AnimatePresence>
        {activeDownload && (
          <motion.div
            className="panel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            style={{ padding: '11px 14px', marginBottom: 14, width: 340 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 5 }}>
              <span style={{ fontWeight: 600 }}>{activeDownload.label}</span>
              <span>{activeDownload.percent}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${activeDownload.percent}%` }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 5 }}>
              <span>{formatSpeed(activeDownload.speedBytesPerSec)}</span>
              <span>{activeDownload.etaSeconds != null ? `ETA ${activeDownload.etaSeconds}s` : activeDownload.status}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Playtime */}
      <motion.div className="playtime-block" variants={HERO_ITEM}>
        <div className="playtime-label">PLAY TIME</div>
        <div className="playtime-value">{formatPlaytime(state.playtime.totalSeconds)}</div>
      </motion.div>
    </motion.div>
  );
};
