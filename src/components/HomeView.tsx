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
  Check,
  SlidersHorizontal
} from 'lucide-react';
import { ConsolePreset, InstallPlan, LauncherStateSnapshot, RuntimeId } from '../../electron/services/types';
import { DROPDOWN_VARIANTS, HERO_ITEM, HERO_STAGGER } from '../lib/motion';
import { GtaViLogo } from './GtaViLogo';
import { DarnerIcon, LarpAmdIcon, LarpIcon, RuntimeInspection } from './RuntimeManagerPanel';

interface HomeViewProps {
  state: LauncherStateSnapshot;
  pendingUpdate: InstallPlan | null;
  runtimeInspection: RuntimeInspection | null;
  runtimeBusy: boolean;
  onPrimaryAction: () => void;
  onLaunchWithoutMods: () => void;
  onStopGame: () => void;
  onSelectConsole: (preset: ConsolePreset) => void;
  onSelectRuntime: (runtime: RuntimeId) => void;
  onOpenRuntimeManager: () => void;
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
  runtimeInspection,
  runtimeBusy,
  onPrimaryAction,
  onLaunchWithoutMods,
  onStopGame,
  onSelectConsole,
  onSelectRuntime,
  onOpenRuntimeManager,
  onOpenShortcut,
  onVerify,
  onCheckUpdates,
  onBackupNow,
  onOpenVersionsModal,
  onOpenSetupWizard
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [runtimeOpen, setRuntimeOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (consoleRef.current && !consoleRef.current.contains(e.target as Node)) setConsoleOpen(false);
      if (runtimeRef.current && !runtimeRef.current.contains(e.target as Node)) setRuntimeOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const { settings, hardware, gameValidation, runtimeValid, runtimeVersion, gameRunning, gameLaunching, menyoo } =
    state;
  const activeRuntime: RuntimeId = settings.activeRuntime || 'larpcity';
  const runtimeLabel =
    activeRuntime === 'darner'
      ? 'Darner'
      : activeRuntime === 'vodka'
        ? 'VODKA'
        : activeRuntime === 'larp-amd'
          ? 'LarpCity AMD'
          : 'LarpCity';

  const darner = runtimeInspection?.darner;
  const larp = runtimeInspection?.larp;
  const larpAmd = runtimeInspection?.larpAmd;
  const vodka = runtimeInspection?.vodka;

  const darnerInstalled = Boolean(darner?.status.installed);
  const darnerValid = Boolean(darner?.status.valid);
  const darnerOutdated = Boolean(darner?.updateAvailable);

  const larpInstalled = Boolean(larp?.installed ?? (runtimeValid || Boolean(settings.larpDir)));
  const larpValid = Boolean(larp?.valid ?? runtimeValid);
  const larpOutdated = Boolean(
    (larp?.updateAvailable && larp?.plan.resolvable) ||
      (pendingUpdate && pendingUpdate.resolvable && pendingUpdate.targetVersion !== runtimeVersion)
  );

  const larpAmdInstalled = Boolean(larpAmd?.installed);
  const larpAmdValid = Boolean(larpAmd?.valid);
  const larpAmdOutdated = Boolean(larpAmd?.updateAvailable && larpAmd?.plan.resolvable);

  const vodkaInstalled = Boolean(vodka?.installed);
  const vodkaValid = Boolean(vodka?.valid);
  const vodkaOutdated = Boolean(vodka?.updateAvailable);

  const selectedInstalled =
    activeRuntime === 'darner'
      ? darnerInstalled
      : activeRuntime === 'larp-amd'
        ? larpAmdInstalled
        : activeRuntime === 'vodka'
          ? vodkaInstalled
          : larpInstalled;
  const selectedValid =
    activeRuntime === 'darner'
      ? darnerValid
      : activeRuntime === 'larp-amd'
        ? larpAmdValid
        : activeRuntime === 'vodka'
          ? vodkaValid
          : larpValid;
  const selectedOutdated =
    activeRuntime === 'darner'
      ? darnerOutdated
      : activeRuntime === 'larp-amd'
        ? larpAmdOutdated
        : activeRuntime === 'vodka'
          ? vodkaOutdated
          : larpOutdated;
  const selectedInstalledVer =
    activeRuntime === 'darner'
      ? darner?.status.installedVersion || (darnerInstalled ? 'External build' : 'Not installed')
      : activeRuntime === 'larp-amd'
        ? larpAmd?.installedVersion || (larpAmdInstalled ? 'Detected' : 'Not installed')
        : activeRuntime === 'vodka'
          ? vodka?.installedVersion || (vodkaInstalled ? 'Detected' : 'Not installed')
          : larp?.installedVersion || runtimeVersion || (larpInstalled ? 'Detected' : 'Not installed');
  const selectedLatestVer =
    activeRuntime === 'darner'
      ? darner?.latestRelease?.tagName || 'Checking...'
      : activeRuntime === 'larp-amd'
        ? larpAmd?.latestVersion || 'Checking...'
        : activeRuntime === 'vodka'
          ? vodka?.latestVersion || 'Checking...'
          : larp?.latestVersion || pendingUpdate?.targetVersion || 'Checking...';
  const selectedDir =
    activeRuntime === 'darner'
      ? darner?.status.installDir || settings.darnerDir || 'Auto-resolved'
      : activeRuntime === 'larp-amd'
        ? larpAmd?.installDir || settings.larpAmdDir || 'Not configured'
        : activeRuntime === 'vodka'
          ? vodka?.installDir || settings.vodkaDir || 'Not configured'
          : larp?.installDir || settings.larpDir || 'Not configured';

  const runtimeTitle =
    activeRuntime === 'darner' ? 'DARNER' : activeRuntime === 'larp-amd' ? 'LARP-AMD' : activeRuntime === 'vodka' ? 'VODKA' : 'LARPCITY';
  let primaryLabel =
    activeRuntime === 'darner' ? 'PLAY (DARNER)' : activeRuntime === 'larp-amd' ? 'PLAY (LARP-AMD)' : activeRuntime === 'vodka' ? 'PLAY (VODKA)' : 'PLAY';
  let primaryClass = 'play-btn';
  if (gameRunning) {
    primaryLabel = 'RUNNING';
    primaryClass = 'play-btn running';
  } else if (gameLaunching || runtimeBusy) {
    primaryLabel = runtimeBusy ? 'WORKING...' : 'LAUNCHING';
    primaryClass = 'play-btn';
  } else if (!gameValidation.valid) {
    primaryLabel = 'LOCATE GAME';
    primaryClass = 'play-btn repair';
  } else if (!selectedInstalled) {
    primaryLabel = `INSTALL ${runtimeTitle}`;
    primaryClass = 'play-btn update';
  } else if (!selectedValid) {
    primaryLabel = `REPAIR ${runtimeTitle}`;
    primaryClass = 'play-btn repair';
  } else if (selectedOutdated) {
    primaryLabel = `UPDATE ${runtimeTitle}`;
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

  const isReady = gameValidation.valid && selectedValid;

  return (
    <motion.div className="home-hero" variants={HERO_STAGGER} initial="hidden" animate="show">
      {/* Clean transparent GTA VI logo */}
      <motion.div className="game-logo-box" variants={HERO_ITEM}>
        <GtaViLogo />
      </motion.div>

      {/* Play + Manage Runtime + Three-dot row */}
      <motion.div className="play-row" ref={menuRef} variants={HERO_ITEM}>
        <motion.button
          className={primaryClass}
          disabled={gameLaunching || runtimeBusy}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.975 }}
          onClick={gameRunning ? onStopGame : onPrimaryAction}
          title={gameRunning ? 'Click to stop GTA VI' : primaryLabel}
        >
          {gameLaunching || runtimeBusy ? (
            <Loader2 size={17} className="spin" />
          ) : gameRunning ? (
            <Square size={15} fill="currentColor" />
          ) : primaryLabel.startsWith('UPDATE') || primaryLabel.startsWith('INSTALL') ? (
            <Download size={16} />
          ) : primaryLabel.startsWith('REPAIR') ? (
            <Wrench size={16} />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
          <span>{primaryLabel}</span>
        </motion.button>

        <motion.button
          className="more-btn rt-manage-trigger"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.96 }}
          onClick={onOpenRuntimeManager}
          title="Manage VODKA, LarpCity, LarpCity AMD, and Darner"
          style={{ width: 'auto', padding: '0 14px', gap: 7, fontSize: 12.5, fontWeight: 600 }}
        >
          <SlidersHorizontal size={15} />
          <span>Runtimes</span>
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
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRuntimeManager();
                }}
              >
                <SlidersHorizontal size={14} /> Manage runtimes
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onCheckUpdates();
                }}
              >
                <RefreshCw size={14} /> Check for runtime updates
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onVerify();
                }}
              >
                <ShieldCheck size={14} /> Verify installation
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenVersionsModal();
                }}
              >
                <Layers size={14} /> Manage LarpCity versions
              </button>
              <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '5px 0' }} />
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('game'); }}>
                <FolderOpen size={14} /> Open game directory
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('package'); }}>
                <FolderOpen size={14} /> Open runtime directory
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('saves'); }}>
                <Save size={14} /> Open saves directory
              </button>
              <button className="dropdown-item" onClick={() => { setMenuOpen(false); onOpenShortcut('config'); }}>
                <Settings size={14} /> Open runtime configuration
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
                disabled={!isReady || gameRunning || activeRuntime === 'darner'}
                onClick={() => {
                  setMenuOpen(false);
                  onLaunchWithoutMods();
                }}
              >
                <Play size={14} /> Launch without managed mods
              </button>
              {gameRunning && (
                <button
                  className="dropdown-item danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onStopGame();
                  }}
                >
                  <Square size={14} /> Stop game (unsaved progress lost)
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Runtime + Console Selectors Side-by-Side */}
      <motion.div className="hero-selectors-row" variants={HERO_ITEM}>
        {/* Runtime Selector */}
        <div className="console-box" ref={runtimeRef}>
          <button className="console-trigger" onClick={() => setRuntimeOpen((v) => !v)}>
            <div>
              <span className="console-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>RUNTIME</span>
                <span
                  className={`ll-rt-dot ${
                    !selectedInstalled ? 'missing' : !selectedValid || selectedOutdated ? 'warn' : 'ok'
                  }`}
                >
                  {!selectedInstalled ? 'Missing' : !selectedValid ? 'Repair' : selectedOutdated ? 'Update' : 'Ready'}
                </span>
              </span>
              <span className="console-value">
                {activeRuntime === 'darner' ? (
                  <DarnerIcon size={16} />
                ) : activeRuntime === 'larp-amd' ? (
                  <LarpAmdIcon size={16} />
                ) : activeRuntime === 'vodka' ? (
                  <LarpIcon size={16} />
                ) : (
                  <LarpIcon size={16} />
                )}
                <span>
                  {activeRuntime === 'darner'
                    ? 'Darner'
                    : activeRuntime === 'larp-amd'
                      ? 'LarpCity AMD'
                      : activeRuntime === 'vodka'
                        ? 'VODKA'
                        : 'LarpCity'}
                </span>
              </span>
            </div>
            <motion.span
              animate={{ rotate: runtimeOpen ? 180 : 0 }}
              transition={{ duration: 0.16 }}
              style={{ display: 'inline-flex' }}
            >
              <ChevronDown size={16} color="rgba(255,255,255,0.68)" />
            </motion.span>
          </button>

          <AnimatePresence>
            {runtimeOpen && (
              <motion.div
                className="console-menu"
                variants={DROPDOWN_VARIANTS}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                <button
                  className={`console-option ${activeRuntime === 'larpcity' ? 'selected' : ''}`}
                  onClick={() => {
                    setRuntimeOpen(false);
                    onSelectRuntime('larpcity');
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <LarpIcon size={17} /> LarpCity
                    </span>
                    {activeRuntime === 'larpcity' && <Check size={14} color="#86efac" />}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {larpValid ? `Installed ${larp?.installedVersion || runtimeVersion || 'Ready'}` : 'Not installed'} ·
                    Latest {larp?.latestVersion || 'GitHub'}
                  </span>
                </button>
                <button
                  className={`console-option ${activeRuntime === 'larp-amd' ? 'selected' : ''}`}
                  onClick={() => {
                    setRuntimeOpen(false);
                    onSelectRuntime('larp-amd');
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <LarpAmdIcon size={17} /> LarpCity AMD
                    </span>
                    {activeRuntime === 'larp-amd' && <Check size={14} color="#86efac" />}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {larpAmdValid ? `Installed ${larpAmd?.installedVersion || 'Ready'}` : 'Not installed'} ·
                    Latest {larpAmd?.latestVersion || 'iceboerg00/larp-amd'}
                  </span>
                </button>
                <button
                  className={`console-option ${activeRuntime === 'vodka' ? 'selected' : ''}`}
                  onClick={() => {
                    setRuntimeOpen(false);
                    onSelectRuntime('vodka');
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <LarpIcon size={17} /> VODKA
                    </span>
                    {activeRuntime === 'vodka' && <Check size={14} color="#86efac" />}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {vodkaValid ? `Installed ${vodka?.installedVersion || 'Ready'}` : 'Not installed'} ·
                    Latest {vodka?.latestVersion || 'skuza-oss/vodka'}
                  </span>
                </button>
                <button
                  className={`console-option ${activeRuntime === 'darner' ? 'selected' : ''}`}
                  onClick={() => {
                    setRuntimeOpen(false);
                    onSelectRuntime('darner');
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                      <DarnerIcon size={17} /> Darner
                    </span>
                    {activeRuntime === 'darner' && <Check size={14} color="#86efac" />}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {darnerValid ? `Installed ${darner?.status.installedVersion || 'External'}` : 'Not installed'} ·
                    Latest {darner?.latestRelease?.tagName || 'gtahub.st'}
                  </span>
                </button>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '5px 0' }} />
                <button
                  className="console-option"
                  onClick={() => {
                    setRuntimeOpen(false);
                    onOpenRuntimeManager();
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 12.5, color: '#c4b5fd', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <SlidersHorizontal size={13} /> Open Runtime Manager (Install / Update / Repair / Uninstall)
                  </span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Console Selector */}
        <div className="console-box" ref={consoleRef}>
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
                  onClick={() => {
                    setConsoleOpen(false);
                    onSelectConsole('series-x');
                  }}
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
                  onClick={() => {
                    setConsoleOpen(false);
                    onSelectConsole('series-s');
                  }}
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
        </div>
      </motion.div>

      {/* Clean Status, Selected Runtime Details & Hardware Info */}
      <motion.div className="meta-lines" variants={HERO_ITEM}>
        <div className="meta-primary">
          {settings.frameRate} fps &nbsp;·&nbsp; {budgetLabel}
        </div>
        <div className="meta-status-row">
          <span className={`status-dot ${isReady && !selectedOutdated ? 'ok' : 'warn'}`} />
          <span>
            {gameRunning
              ? 'Game is running'
              : !gameValidation.valid
                ? 'Game directory required'
                : !selectedInstalled
                  ? `${runtimeLabel} not installed`
                  : !selectedValid
                    ? `${runtimeLabel} installation incomplete`
                    : selectedOutdated
                      ? `Update available (${selectedInstalledVer} → ${selectedLatestVer})`
                      : `Ready to play via ${runtimeLabel}`}
          </span>
        </div>
        <div className="meta-path" title={selectedDir}>
          Runtime: {selectedDir}
        </div>
        <div className="status-strip">
          <button
            type="button"
            className={`pill pill-btn ${selectedValid ? 'ok' : 'warn'}`}
            onClick={onOpenRuntimeManager}
            title="Open Runtime Manager"
          >
            {runtimeLabel} {selectedInstalledVer}
            {selectedOutdated ? ` · New ${selectedLatestVer}` : ''}
          </button>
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
            style={{ padding: '11px 14px', marginBottom: 14, width: 380 }}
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
