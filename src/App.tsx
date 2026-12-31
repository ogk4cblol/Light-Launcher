import React, { useEffect, useState, useCallback } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import {
  ConsolePreset,
  CrashReport,
  InstallPlan,
  LauncherSettings,
  LauncherStateSnapshot,
  LauncherUpdateState,
  LogEntry,
  NavTab,
  RuntimeId
} from '../electron/services/types';
import { PAGE_VARIANTS } from './lib/motion';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { RuntimeInspection, RuntimeManagerPanel } from './components/RuntimeManagerPanel';
import { ServersView } from './components/ServersView';
import { ModsView } from './components/ModsView';
import { SavesView } from './components/SavesView';
import { SaveEditorWorkspace } from './components/save-editor/SaveEditorWorkspace';
import { SettingsView } from './components/SettingsView';
import { CrashView, LogView } from './components/LogAndCrashViews';
import { LauncherUpdateModal, OnboardingWizard, UpdateModal, VersionsModal } from './components/Modals';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { sanitizeNotificationText, ToastCenter, ToastItem, ToastTone } from './components/ui/ToastCenter';

export default function App() {
  const [state, setState] = useState<LauncherStateSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('play');
  const [saveEditorVisited, setSaveEditorVisited] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [crashes, setCrashes] = useState<CrashReport[]>([]);
  const [splashUrl, setSplashUrl] = useState<string | null>(null);
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<InstallPlan | null>(null);
  const [runtimeInspection, setRuntimeInspection] = useState<RuntimeInspection | null>(null);
  const [runtimeManagerOpen, setRuntimeManagerOpen] = useState(false);
  const [runtimeBusy, setRuntimeBusy] = useState(false);
  const [launcherUpdate, setLauncherUpdate] = useState<LauncherUpdateState | null>(null);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);
  const [showLauncherUpdateModal, setShowLauncherUpdateModal] = useState(false);
  const [settingsInitCat, setSettingsInitCat] = useState<'updates' | undefined>(undefined);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);
  const lastToastRef = React.useRef<{ key: string; ts: number }>({ key: '', ts: 0 });

  const pushToast = useCallback((message: string, tone: ToastTone = 'info', title?: string) => {
    const safeMessage = sanitizeNotificationText(message, 'Action completed.');
    const safeTitle = title ? sanitizeNotificationText(title) : undefined;
    const dedupeKey = `${tone}|${safeTitle || ''}|${safeMessage}`;
    const now = Date.now();
    if (lastToastRef.current.key === dedupeKey && now - lastToastRef.current.ts < 2500) {
      return;
    }
    lastToastRef.current = { key: dedupeKey, ts: now };
    const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message: safeMessage, tone, title: safeTitle }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (msg: string) => {
      const lower = msg.toLowerCase();
      const tone: ToastTone =
        lower.includes('error') || lower.includes('failed')
          ? 'error'
          : lower.includes('saved') ||
              lower.includes('updated') ||
              lower.includes('created') ||
              lower.includes('applied') ||
              lower.includes('restored') ||
              lower.includes('cleared') ||
              lower.includes('deleted')
            ? 'success'
            : 'info';
      pushToast(msg, tone);
    },
    [pushToast]
  );

  const refreshRuntimeInspection = useCallback(async () => {
    try {
      const data = await window.lightLauncher.inspectAllRuntimes();
      setRuntimeInspection(data as RuntimeInspection);
      if (data?.larp?.plan?.resolvable && data.larp.updateAvailable) {
        setPendingUpdate(data.larp.plan);
      }
      return data as RuntimeInspection;
    } catch {
      return null;
    }
  }, []);

  const refreshState = useCallback(async () => {
    const snap = await window.lightLauncher.getState();
    setState(snap);
    const [logRes, crashList] = await Promise.all([
      window.lightLauncher.getLogs(),
      window.lightLauncher.getCrashes()
    ]);
    setLogs(logRes.logs);
    setCrashes(crashList);

    if (snap.gameValidation.splashPath) {
      window.lightLauncher.readImageDataUrl(snap.gameValidation.splashPath).then(setSplashUrl);
    }
    if (snap.gameValidation.iconPath) {
      window.lightLauncher.readImageDataUrl(snap.gameValidation.iconPath).then(setIconUrl);
    }
    return snap;
  }, []);

  const checkUpdates = useCallback(
    async (silent = false) => {
      const inspected = await refreshRuntimeInspection();
      const res = await window.lightLauncher.checkLarpUpdates();
      const snap = await window.lightLauncher.getState();
      const larpPlan = inspected?.larp?.plan || res.plan;
      const larpReady = Boolean(
        inspected?.larp?.installed &&
          inspected.larp.updateAvailable &&
          larpPlan?.resolvable &&
          !snap.settings.skippedLarpVersions.includes(larpPlan.targetVersion)
      );
      const amdReady = Boolean(
        inspected?.larpAmd?.installed && inspected.larpAmd.updateAvailable && inspected.larpAmd.plan?.resolvable
      );
      const vodkaReady = Boolean(inspected?.vodka?.installed && inspected.vodka.updateAvailable);
      const darnerReady = Boolean(inspected?.darner?.status.installed && inspected.darner.updateAvailable);
      const available: string[] = [];
      if (larpReady && larpPlan) available.push(`LarpCity ${larpPlan.targetVersion}`);
      if (amdReady) available.push(`LarpCity AMD ${inspected?.larpAmd?.latestVersion || inspected?.larpAmd?.plan.targetVersion}`);
      if (vodkaReady) available.push(`VODKA ${inspected?.vodka?.latestVersion || 'update'}`);
      if (darnerReady) available.push(`Darner ${inspected?.darner?.latestRelease?.tagName || 'update'}`);

      if (snap.settings.autoInstallUpdates && available.length > 0) {
        if (snap.gameRunning || snap.gameLaunching) {
          if (!silent) {
            pushToast('Runtime updates are ready and will install after the game closes.', 'info', 'Runtime Updates');
          }
          return;
        }
        const installed: string[] = [];
        try {
          if (larpReady && larpPlan) {
            await window.lightLauncher.installLarpPlan(larpPlan.targetVersion);
            installed.push(`LarpCity ${larpPlan.targetVersion}`);
            setPendingUpdate(null);
          }
          if (amdReady) {
            const amd = await window.lightLauncher.installLarpAmdPlan();
            installed.push(`LarpCity AMD ${amd.finalVersion}`);
          }
          if (vodkaReady) {
            const vodka = await window.lightLauncher.vodkaInstall(inspected?.vodka?.latestVersion || undefined);
            installed.push(`VODKA ${vodka.version}`);
          }
          if (darnerReady) {
            const darner = await window.lightLauncher.darnerInstall();
            installed.push(`Darner ${darner.version}`);
          }
          await refreshState();
          await refreshRuntimeInspection();
          if (installed.length > 0) {
            pushToast(`Installed runtime updates: ${installed.join(', ')}. The game was not started.`, 'success', 'Runtime Updates');
          }
        } catch (e) {
          pushToast(e instanceof Error ? e.message : String(e), 'error', 'Runtime Update Failed');
        }
        return;
      }

      if (larpReady && larpPlan) {
        setPendingUpdate(larpPlan);
        if (!silent) setShowUpdateModal(true);
      }

      if (!silent) {
        if (available.length === 0) {
          if (res.error && !inspected) {
            pushToast(res.error, 'error', 'Update Check Failed');
            return;
          }
          pushToast('VODKA, LarpCity, LarpCity AMD, and Darner are up to date.', 'success', 'Runtime Updates');
          return;
        }
        const others = available.filter((name) => !name.startsWith('LarpCity '));
        if (others.length > 0 || !larpReady) {
          pushToast(`Updates available: ${available.join(', ')}.`, 'info', 'Runtime Updates');
          if (others.length > 0) setRuntimeManagerOpen(true);
        }
      }
    },
    [pushToast, refreshRuntimeInspection, refreshState]
  );

  useEffect(() => {
    let mounted = true;
    refreshState().then((snap) => {
      if (!mounted) return;
      if (!snap.settings.onboardingCompleted) {
        setShowOnboarding(true);
      }
      refreshRuntimeInspection();
      if (snap.settings.checkUpdatesOnStartup) {
        checkUpdates(true);
        window.lightLauncher
          .launcherUpdaterCheck()
          .then((st) => {
            if (!mounted) return;
            setLauncherUpdate(st);
            if (st.status === 'update-available' && snap.settings.autoDownloadLauncherUpdates) {
              window.lightLauncher.launcherUpdaterDownload().catch(() => {});
            }
          })
          .catch(() => {});
      } else {
        window.lightLauncher
          .launcherUpdaterGetState()
          .then((st) => mounted && setLauncherUpdate(st))
          .catch(() => {});
      }
      window.lightLauncher.checkMenyooUpdate().catch(() => {});
    });

    const unsubLauncherUpd = window.lightLauncher.onLauncherUpdate((st) => {
      setLauncherUpdate(st);
    });
    const unsubLog = window.lightLauncher.onLog((entry) => {
      setLogs((prev) => [...prev.slice(-1499), entry]);
    });
    const unsubState = window.lightLauncher.onStateChanged(() => {
      refreshState();
    });
    const unsubDl = window.lightLauncher.onDownloadsUpdate((tasks) => {
      setState((prev) => (prev ? { ...prev, activeDownloads: tasks } : prev));
    });
    const unsubMax = window.lightLauncher.onWindowMaximized((max) => {
      setIsMaximized(max);
    });

    return () => {
      mounted = false;
      unsubLauncherUpd();
      unsubLog();
      unsubState();
      unsubDl();
      unsubMax();
    };
  }, [refreshState, refreshRuntimeInspection, checkUpdates]);

  if (!state) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="ll-splash-loader">
          <div className="ll-splash-mark" aria-hidden="true">
            <svg width="56" height="56" viewBox="0 0 256 256" fill="none">
              <defs>
                <linearGradient id="llSplashGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="50%" stopColor="#a855f7" />
                  <stop offset="100%" stopColor="#ec4899" />
                </linearGradient>
              </defs>
              <rect x="8" y="8" width="240" height="240" rx="54" fill="url(#llSplashGrad)" />
              <rect x="12" y="12" width="232" height="232" rx="50" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="4" />
              <path d="M84 62 H118 L104 158 H164 L158 190 H66 Z" fill="#ffffff" />
              <path
                d="M174 134 L182 152 L201 154 L186 167 L190 186 L174 176 L158 186 L162 167 L147 154 L166 152 Z"
                fill="#fef08a"
              />
            </svg>
          </div>
          <div className="ll-splash-title">LIGHT LAUNCHER</div>
          <div className="ll-splash-sub">Preparing GTA VI runtime &amp; save environment...</div>
          <div className="skeleton" style={{ height: 5, width: '100%', borderRadius: 999 }} />
        </div>
      </div>
    );
  }

  const updateSettings = async (patch: Partial<LauncherSettings>) => {
    await window.lightLauncher.updateSettings(patch);
    await refreshState();
  };

  const handleShortcut = async (kind: 'saves' | 'log' | 'game' | 'package' | 'config') => {
    try {
      const activeRt: RuntimeId = state.settings.activeRuntime || 'larpcity';
      if (kind === 'game') {
        await window.lightLauncher.openPath(state.settings.gameDir);
      } else if (kind === 'package') {
        const target =
          activeRt === 'darner'
            ? runtimeInspection?.darner.status.installDir || state.settings.darnerDir || state.settings.larpDir
            : activeRt === 'larp-amd'
              ? runtimeInspection?.larpAmd?.installDir || state.settings.larpAmdDir || state.settings.larpDir
              : activeRt === 'vodka'
                ? runtimeInspection?.vodka?.installDir || state.settings.vodkaDir || state.settings.larpDir
                : state.settings.larpDir;
        await window.lightLauncher.openPath(target);
      } else if (kind === 'saves') {
        const res = await window.lightLauncher.listSaves();
        await window.lightLauncher.openPath(res.saveRoot);
      } else if (kind === 'log') {
        const rtDir =
          activeRt === 'larp-amd'
            ? runtimeInspection?.larpAmd?.installDir || state.settings.larpAmdDir || state.settings.larpDir
            : state.settings.larpDir;
        const playLog = `${rtDir}\\logs\\play.log`;
        try {
          await window.lightLauncher.openPath(playLog);
        } catch {
          const r = await window.lightLauncher.getLogs();
          await window.lightLauncher.openPath(r.logFilePath);
        }
      } else if (kind === 'config') {
        const rtDir =
          activeRt === 'larp-amd'
            ? runtimeInspection?.larpAmd?.installDir || state.settings.larpAmdDir || state.settings.larpDir
            : state.settings.larpDir;
        await window.lightLauncher.openPath(`${rtDir}\\options.ini`);
      }
    } catch (e) {
      pushToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const handleSelectRuntime = async (runtime: RuntimeId) => {
    if (runtime === (state.settings.activeRuntime || 'larpcity')) return;
    await updateSettings({ activeRuntime: runtime });
    await refreshRuntimeInspection();
    const label = runtime === 'darner' ? 'Darner' : runtime === 'larp-amd' ? 'LarpCity AMD' : runtime === 'vodka' ? 'VODKA' : 'LarpCity';
    pushToast(`Switched active runtime to ${label}.`, 'success');
  };

  const handlePrimaryAction = async () => {
    if (!state.gameValidation.valid) {
      const dir = await window.lightLauncher.pickFolder('Select GTA VI Game Folder');
      if (dir) await updateSettings({ gameDir: dir });
      return;
    }

    const activeRt: RuntimeId = state.settings.activeRuntime || 'larpcity';

    if (activeRt === 'darner') {
      const darnerStatus = runtimeInspection?.darner?.status;
      if (!darnerStatus?.installed || !darnerStatus?.valid || runtimeInspection?.darner?.updateAvailable) {
        setRuntimeBusy(true);
        try {
          const res = await window.lightLauncher.darnerInstall();
          pushToast(
            `${darnerStatus?.installed ? 'Updated' : 'Installed'} Darner ${res.version}.`,
            'success',
            'Darner Ready'
          );
          await refreshState();
          await refreshRuntimeInspection();
        } catch (e) {
          pushToast(e instanceof Error ? e.message : String(e), 'error', 'Darner Install Failed');
        } finally {
          setRuntimeBusy(false);
        }
        return;
      }
      try {
        await window.lightLauncher.darnerLaunch();
        pushToast('Launching GTA VI via Darner...', 'info');
      } catch (e) {
        pushToast(e instanceof Error ? e.message : String(e), 'error', 'Darner Launch Failed');
      }
      return;
    }

    if (activeRt === 'vodka') {
      const vodka = runtimeInspection?.vodka;
      if (!vodka?.installed || !vodka?.valid || vodka?.updateAvailable) {
        setRuntimeBusy(true);
        try {
          const res = await window.lightLauncher.vodkaInstall(vodka?.latestVersion || undefined);
          pushToast(
            `${vodka?.installed ? 'Updated' : 'Installed'} VODKA ${res.version}. Press Play when you want to start the game.`,
            'success',
            vodka?.installed ? 'VODKA Updated' : 'VODKA Ready'
          );
          await refreshState();
          await refreshRuntimeInspection();
        } catch (e) {
          pushToast(e instanceof Error ? e.message : String(e), 'error', 'VODKA Install Failed');
        } finally {
          setRuntimeBusy(false);
        }
        return;
      }
      try {
        await window.lightLauncher.launchGame(false);
      } catch (e) {
        pushToast(e instanceof Error ? e.message : String(e), 'error', 'VODKA Launch Failed');
      }
      return;
    }

    if (activeRt === 'larp-amd') {
      const amd = runtimeInspection?.larpAmd;
      if (!amd?.installed || !amd?.valid || amd?.updateAvailable) {
        setRuntimeBusy(true);
        try {
          const res = await window.lightLauncher.installLarpAmdPlan();
          pushToast(
            `${amd?.installed ? 'Updated' : 'Installed'} LarpCity AMD ${res.finalVersion}.`,
            'success',
            'LarpCity AMD Ready'
          );
          await refreshState();
          await refreshRuntimeInspection();
        } catch (e) {
          pushToast(e instanceof Error ? e.message : String(e), 'error', 'LarpCity AMD Install Failed');
        } finally {
          setRuntimeBusy(false);
        }
        return;
      }
      try {
        await window.lightLauncher.launchGame(false);
      } catch (e) {
        pushToast(e instanceof Error ? e.message : String(e), 'error', 'LarpCity AMD Launch Failed');
      }
      return;
    }

    // LarpCity active runtime
    if (!state.runtimeValid) {
      setRuntimeManagerOpen(true);
      return;
    }
    if (pendingUpdate && pendingUpdate.resolvable && pendingUpdate.targetVersion !== state.runtimeVersion) {
      setShowUpdateModal(true);
      return;
    }
    try {
      await window.lightLauncher.launchGame(false);
    } catch (e) {
      pushToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const handleSelectConsole = async (preset: ConsolePreset) => {
    if (preset === state.settings.consolePreset) return;
    await updateSettings({ consolePreset: preset });
    pushToast(`Switched console preset to ${preset === 'series-s' ? 'Xbox Series S' : 'Xbox Series X'}.`, 'success');
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (activeTab !== 'play') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setParallax({ x: -nx * 10, y: -ny * 8 });
  };

  const hasAnyRuntimeUpdate = Boolean(
    (pendingUpdate && pendingUpdate.resolvable && pendingUpdate.targetVersion !== state.runtimeVersion) ||
      runtimeInspection?.larpAmd?.updateAvailable ||
      runtimeInspection?.vodka?.updateAvailable ||
      runtimeInspection?.darner?.updateAvailable
  );

  return (
    <MotionConfig reducedMotion={state.settings.reducedMotion ? 'always' : 'user'}>
      <div className={`app-shell ${isMaximized ? 'maximized' : ''} ${activeTab === 'save-garage' ? 'studio-active' : ''}`}>
        {activeTab !== 'save-garage' && (
          <Sidebar
            state={state}
            iconDataUrl={iconUrl}
            collapsed={state.settings.sidebarCollapsed}
            onToggleCollapse={() => updateSettings({ sidebarCollapsed: !state.settings.sidebarCollapsed })}
            onSelectLibrary={() => setActiveTab('play')}
            onShortcut={(k) => handleShortcut(k)}
          />
        )}

        <main className="main-stage" onMouseMove={handleMouseMove}>
          <div className="hero-bg-wrap">
            <motion.div
              className={`hero-bg ${activeTab !== 'play' ? 'dimmed' : ''}`}
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{
                opacity: activeTab === 'save-garage' ? 0.14 : 1,
                scale: activeTab === 'play' ? 1.02 : 1.06,
                x: activeTab === 'play' ? parallax.x : 0,
                y: activeTab === 'play' ? parallax.y : 0
              }}
              transition={{
                opacity: { duration: 0.4 },
                x: { type: 'tween', ease: 'easeOut', duration: 0.35 },
                y: { type: 'tween', ease: 'easeOut', duration: 0.35 }
              }}
              style={splashUrl ? { backgroundImage: `url("${splashUrl}")` } : undefined}
            />
          </div>
          <div className="hero-vignette" />

          <TopBar
            activeTab={activeTab}
            onSelectTab={(tab) => {
              if (tab === 'save-garage') setSaveEditorVisited(true);
              setActiveTab(tab);
            }}
            hasUpdate={hasAnyRuntimeUpdate}
            hasLauncherUpdate={
              launcherUpdate?.status === 'update-available' || launcherUpdate?.status === 'ready-to-install'
            }
            hasCrashes={crashes.length > 0}
            isMaximized={isMaximized}
          />

          {!dismissedUpdateBanner &&
            (launcherUpdate?.status === 'update-available' ||
              launcherUpdate?.status === 'ready-to-install' ||
              launcherUpdate?.status === 'downloading' ||
              launcherUpdate?.status === 'verifying') && (
              <div className={`se-update-banner ${launcherUpdate.release?.required ? 'required' : ''}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className={`pill ${launcherUpdate.release?.required ? 'err' : 'ok'}`}>
                    {launcherUpdate.release?.required
                      ? 'Required Update'
                      : launcherUpdate.status === 'ready-to-install'
                        ? 'Ready to Install'
                        : 'Update Available'}
                  </span>
                  <span>
                    <strong>Light Launcher v{launcherUpdate.latestVersion}</strong> (installed v{state.appVersion})
                    {launcherUpdate.status === 'downloading' && launcherUpdate.download
                      ? ` · Downloading ${launcherUpdate.download.percent.toFixed(0)}%`
                      : launcherUpdate.status === 'verifying'
                        ? ' · Verifying signature...'
                        : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="se-btn se-btn-primary se-btn-sm"
                    onClick={() => {
                      if (launcherUpdate.status === 'ready-to-install') {
                        window.lightLauncher
                          .launcherUpdaterInstall(false)
                          .catch((e) => pushToast(e instanceof Error ? e.message : String(e), 'error'));
                      } else {
                        setShowLauncherUpdateModal(true);
                        if (launcherUpdate.status === 'update-available') {
                          window.lightLauncher
                            .launcherUpdaterDownload()
                            .catch((e) => pushToast(e instanceof Error ? e.message : String(e), 'error'));
                        }
                      }
                    }}
                  >
                    {launcherUpdate.status === 'ready-to-install'
                      ? 'Restart & Install'
                      : launcherUpdate.status === 'downloading' || launcherUpdate.status === 'verifying'
                        ? 'View Progress'
                        : 'Update Now'}
                  </button>
                  <button
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => setShowLauncherUpdateModal(true)}
                  >
                    Details
                  </button>
                  {!launcherUpdate.release?.required && (
                    <>
                      <button className="se-btn se-btn-ghost se-btn-sm" onClick={() => setDismissedUpdateBanner(true)}>
                        Later
                      </button>
                      <button
                        className="se-btn se-btn-ghost se-btn-sm"
                        onClick={async () => {
                          if (launcherUpdate.latestVersion) {
                            await window.lightLauncher.launcherUpdaterSkip(launcherUpdate.latestVersion);
                            setDismissedUpdateBanner(true);
                            pushToast(`Skipped v${launcherUpdate.latestVersion}.`, 'info');
                          }
                        }}
                      >
                        Skip
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

          <div
            className={`view-container ${
              activeTab === 'play' ? 'play-mode' : activeTab === 'save-garage' ? 'editor-mode' : ''
            }`}
          >
            <AnimatePresence mode="wait">
              {activeTab === 'play' && (
                <motion.div
                  key="play"
                  variants={PAGE_VARIANTS}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  style={{ width: '100%' }}
                >
                  <HomeView
                    state={state}
                    pendingUpdate={pendingUpdate}
                    runtimeInspection={runtimeInspection}
                    runtimeBusy={runtimeBusy}
                    onPrimaryAction={handlePrimaryAction}
                    onLaunchWithoutMods={() =>
                      window.lightLauncher.launchGame(true).catch((e) => pushToast(String(e), 'error'))
                    }
                    onStopGame={() => setStopConfirmOpen(true)}
                    onSelectConsole={handleSelectConsole}
                    onSelectRuntime={handleSelectRuntime}
                    onOpenRuntimeManager={() => {
                      refreshRuntimeInspection();
                      setRuntimeManagerOpen(true);
                    }}
                    onOpenShortcut={(k) => handleShortcut(k)}
                    onVerify={async () => {
                      const res = await window.lightLauncher.verifyInstallation();
                      pushToast(
                        `Game: ${res.game.valid ? 'OK' : 'Missing files'} · ${res.runtime.name || 'Runtime'} ${res.runtime.valid ? res.runtime.version || 'OK' : 'Missing'}${res.runtime.valid && res.runtime.version ? ' OK' : ''}`,
                        res.game.valid && res.runtime.valid ? 'success' : 'warning'
                      );
                    }}
                    onCheckUpdates={() => checkUpdates(false)}
                    onBackupNow={async () => {
                      try {
                        await window.lightLauncher.backupSaves('manual-menu');
                        pushToast('Save backup created!', 'success');
                      } catch (e) {
                        pushToast(e instanceof Error ? e.message : String(e), 'error');
                      }
                    }}
                    onOpenVersionsModal={() => setShowVersionsModal(true)}
                    onOpenSetupWizard={() => setShowOnboarding(true)}
                  />
                </motion.div>
              )}

              {activeTab === 'servers' && (
                <motion.div key="servers" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
                  <ServersView state={state} onNotify={pushToast} />
                </motion.div>
              )}

              {activeTab === 'mods' && (
                <motion.div key="mods" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
                  <ModsView state={state} onToast={showToast} onRefresh={refreshState} />
                </motion.div>
              )}

              {activeTab === 'saves' && (
                <motion.div key="saves" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
                  <SavesView
                    state={state}
                    onToast={showToast}
                    onOpenSaveGarage={() => {
                      setSaveEditorVisited(true);
                      setActiveTab('save-garage');
                    }}
                  />
                </motion.div>
              )}

              {activeTab === 'settings' && (
                <motion.div key="settings" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
                  <SettingsView
                    state={state}
                    launcherUpdate={launcherUpdate}
                    initialCategory={settingsInitCat}
                    onUpdate={updateSettings}
                    onToast={showToast}
                    onCheckUpdates={() => checkUpdates(false)}
                  />
                </motion.div>
              )}

              {activeTab === 'log' && (
                <motion.div key="log" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
                  <LogView
                    logs={logs}
                    onClear={async () => {
                      await window.lightLauncher.clearLogs();
                      setLogs([]);
                    }}
                    onToast={showToast}
                  />
                </motion.div>
              )}

              {activeTab === 'crash' && (
                <motion.div key="crash" variants={PAGE_VARIANTS} initial="initial" animate="animate" exit="exit">
                  <CrashView
                    crashes={crashes}
                    onVerify={async () => {
                      const res = await window.lightLauncher.verifyInstallation();
                      pushToast(
                        `Game: ${res.game.valid ? 'OK' : 'Missing'} · ${res.runtime.name || 'Runtime'} ${res.runtime.valid ? res.runtime.version || 'OK' : 'Missing'}${res.runtime.valid && res.runtime.version ? ' OK' : ''}`,
                        res.game.valid && res.runtime.valid ? 'success' : 'warning'
                      );
                    }}
                    onDisableMenyoo={async () => {
                      await window.lightLauncher.setMenyooEnabled(false);
                      pushToast('Menyoo DX12 temporarily disabled.', 'info');
                      refreshState();
                    }}
                    onRefreshCrashes={async () => {
                      const res = (await window.lightLauncher.refreshCrashes()) as {
                        crashes?: CrashReport[];
                      };
                      const list = Array.isArray(res) ? res : res?.crashes || [];
                      setCrashes(list);
                      return list;
                    }}
                    onDeleteCrash={async (id) => {
                      const res = (await window.lightLauncher.deleteCrash(id)) as {
                        deleted?: boolean;
                        remaining?: CrashReport[];
                      };
                      const list = Array.isArray(res) ? res : res?.remaining || [];
                      setCrashes(list);
                      pushToast('Crash report deleted.', 'success');
                    }}
                    onClearAllCrashes={async (includeRuntimeLogs) => {
                      const res = (await window.lightLauncher.clearAllCrashes(includeRuntimeLogs)) as {
                        clearedCount?: number;
                        removedLogFiles?: string[];
                      };
                      setCrashes([]);
                      const cleared = res?.clearedCount ?? 0;
                      const removedLogs = res?.removedLogFiles?.length ?? 0;
                      pushToast(
                        `Cleared ${cleared} crash report(s)${removedLogs > 0 ? ` and ${removedLogs} runtime crash log(s)` : ''}.`,
                        'success'
                      );
                    }}
                    onToast={showToast}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Keep native Save Editor Studio mounted once opened so staged edits & engine state persist across tabs */}
            {saveEditorVisited && (
              <div
                style={{
                  display: activeTab === 'save-garage' ? 'flex' : 'none',
                  width: '100%',
                  height: '100%'
                }}
              >
                <SaveEditorWorkspace onNotify={pushToast} onRefreshLauncher={refreshState} />
              </div>
            )}
          </div>
        </main>

        <RuntimeManagerPanel
          open={runtimeManagerOpen}
          activeRuntime={state.settings.activeRuntime || 'larpcity'}
          inspection={runtimeInspection}
          loading={runtimeBusy}
          downloads={state.activeDownloads}
          onClose={() => setRuntimeManagerOpen(false)}
          onSelectRuntime={handleSelectRuntime}
          onRefresh={async () => {
            await refreshRuntimeInspection();
            await refreshState();
          }}
          onOpenVersionsModal={() => {
            setRuntimeManagerOpen(false);
            setShowVersionsModal(true);
          }}
          onNotify={pushToast}
        />

        <AnimatePresence>
          {showOnboarding && (
            <OnboardingWizard
              state={state}
              onFinish={() => setShowOnboarding(false)}
              onToast={showToast}
              onRefresh={refreshState}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showLauncherUpdateModal && launcherUpdate && (
            <LauncherUpdateModal
              update={launcherUpdate}
              onClose={() => setShowLauncherUpdateModal(false)}
              onDownload={() => {
                window.lightLauncher
                  .launcherUpdaterDownload()
                  .catch((e) => pushToast(e instanceof Error ? e.message : String(e), 'error'));
              }}
              onInstall={() => {
                window.lightLauncher
                  .launcherUpdaterInstall(false)
                  .catch((e) => pushToast(e instanceof Error ? e.message : String(e), 'error'));
              }}
              onRetry={() => {
                window.lightLauncher
                  .launcherUpdaterCheck()
                  .catch((e) => pushToast(e instanceof Error ? e.message : String(e), 'error'));
              }}
              onSkip={async () => {
                if (launcherUpdate.latestVersion) {
                  await window.lightLauncher.launcherUpdaterSkip(launcherUpdate.latestVersion);
                  setShowLauncherUpdateModal(false);
                  setDismissedUpdateBanner(true);
                  pushToast(`Skipped v${launcherUpdate.latestVersion}.`, 'info');
                }
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showUpdateModal && pendingUpdate && (
            <UpdateModal
              plan={pendingUpdate}
              currentVersion={state.runtimeVersion}
              onUpdateNow={async () => {
                setShowUpdateModal(false);
                try {
                  await window.lightLauncher.installLarpPlan(pendingUpdate.targetVersion);
                  setPendingUpdate(null);
                  pushToast(`Updated LarpCity to ${pendingUpdate.targetVersion}!`, 'success');
                  refreshState();
                  refreshRuntimeInspection();
                } catch (e) {
                  pushToast(e instanceof Error ? e.message : String(e), 'error');
                }
              }}
              onLater={() => setShowUpdateModal(false)}
              onSkip={async () => {
                setShowUpdateModal(false);
                await updateSettings({
                  skippedLarpVersions: [...state.settings.skippedLarpVersions, pendingUpdate.targetVersion]
                });
                setPendingUpdate(null);
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showVersionsModal && (
            <VersionsModal
              onClose={() => setShowVersionsModal(false)}
              onToast={showToast}
              onRefresh={() => {
                refreshState();
                refreshRuntimeInspection();
              }}
            />
          )}
        </AnimatePresence>

        <ConfirmDialog
          open={stopConfirmOpen}
          title="Stop Running GTA VI Session?"
          message="Unsaved in-game progress will be lost if you force-close the game process."
          confirmLabel="Stop GTA VI"
          danger
          onConfirm={() => {
            setStopConfirmOpen(false);
            window.lightLauncher.stopGame();
          }}
          onCancel={() => setStopConfirmOpen(false)}
        />

        <ToastCenter toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
}
