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
  NavTab
} from '../electron/services/types';
import { PAGE_VARIANTS } from './lib/motion';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { ModsView } from './components/ModsView';
import { SavesView } from './components/SavesView';
import { SaveEditorWorkspace } from './components/save-editor/SaveEditorWorkspace';
import { SettingsView } from './components/SettingsView';
import { CrashView, LogView } from './components/LogAndCrashViews';
import { OnboardingWizard, UpdateModal, VersionsModal } from './components/Modals';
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
  const [launcherUpdate, setLauncherUpdate] = useState<LauncherUpdateState | null>(null);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);
  const [settingsInitCat, setSettingsInitCat] = useState<'updates' | undefined>(undefined);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);

  const pushToast = useCallback((message: string, tone: ToastTone = 'info', title?: string) => {
    const safeMessage = sanitizeNotificationText(message, 'Action completed.');
    const safeTitle = title ? sanitizeNotificationText(title) : undefined;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, message: safeMessage, tone, title: safeTitle }]);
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
          : lower.includes('saved') || lower.includes('updated') || lower.includes('created') || lower.includes('applied') || lower.includes('restored')
            ? 'success'
            : 'info';
      pushToast(msg, tone);
    },
    [pushToast]
  );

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
      const res = await window.lightLauncher.checkLarpUpdates();
      if (res.error) {
        if (!silent) pushToast(res.error, 'error', 'Update Check Failed');
        return;
      }
      if (res.plan && res.plan.resolvable) {
        const snap = await window.lightLauncher.getState();
        const isNewer = res.plan.targetVersion !== snap.runtimeVersion;
        const isSkipped = snap.settings.skippedLarpVersions.includes(res.plan.targetVersion);
        if (isNewer && !isSkipped) {
          setPendingUpdate(res.plan);
          setShowUpdateModal(true);
        } else if (!silent) {
          pushToast('LarpCity runtime is up to date.', 'success');
        }
      } else if (!silent) {
        pushToast(res.plan?.errorReason || 'No compatible binary releases currently published on GitHub.', 'info');
      }
    },
    [pushToast]
  );

  useEffect(() => {
    let mounted = true;
    refreshState().then((snap) => {
      if (!mounted) return;
      if (!snap.settings.onboardingCompleted) {
        setShowOnboarding(true);
      }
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
        window.lightLauncher.launcherUpdaterGetState().then((st) => mounted && setLauncherUpdate(st)).catch(() => {});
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
  }, [refreshState, checkUpdates]);

  if (!state) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', width: 240 }}>
          <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '0.14em', marginBottom: 14 }}>
            SAVE EDITOR
          </div>
          <div className="skeleton" style={{ height: 6, width: '100%' }} />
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
      if (kind === 'game') {
        await window.lightLauncher.openPath(state.settings.gameDir);
      } else if (kind === 'package') {
        await window.lightLauncher.openPath(state.settings.larpDir);
      } else if (kind === 'saves') {
        const res = await window.lightLauncher.listSaves();
        await window.lightLauncher.openPath(res.saveRoot);
      } else if (kind === 'log') {
        const playLog = `${state.settings.larpDir}\\logs\\play.log`;
        try {
          await window.lightLauncher.openPath(playLog);
        } catch {
          const r = await window.lightLauncher.getLogs();
          await window.lightLauncher.openPath(r.logFilePath);
        }
      } else if (kind === 'config') {
        await window.lightLauncher.openPath(`${state.settings.larpDir}\\options.ini`);
      }
    } catch (e) {
      pushToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const handlePrimaryAction = async () => {
    if (!state.gameValidation.valid) {
      const dir = await window.lightLauncher.pickFolder('Select GTA VI Game Folder');
      if (dir) await updateSettings({ gameDir: dir });
      return;
    }
    if (!state.runtimeValid) {
      setShowOnboarding(true);
      return;
    }
    if (pendingUpdate && pendingUpdate.resolvable) {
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
            hasUpdate={Boolean(pendingUpdate && pendingUpdate.resolvable)}
            hasLauncherUpdate={
              launcherUpdate?.status === 'update-available' || launcherUpdate?.status === 'ready-to-install'
            }
            hasCrashes={crashes.length > 0}
            isMaximized={isMaximized}
          />

          {!dismissedUpdateBanner &&
            (launcherUpdate?.status === 'update-available' || launcherUpdate?.status === 'ready-to-install') && (
              <div className="se-update-banner">
                <div>
                  <strong>Save Editor &amp; Light Launcher v{launcherUpdate.latestVersion}</strong> is available (installed v{state.appVersion}).
                  {launcherUpdate.status === 'ready-to-install' && ' Verified & ready to install.'}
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
                        setSettingsInitCat('updates');
                        setActiveTab('settings');
                        window.lightLauncher
                          .launcherUpdaterDownload()
                          .catch((e) => pushToast(e instanceof Error ? e.message : String(e), 'error'));
                      }
                    }}
                  >
                    {launcherUpdate.status === 'ready-to-install' ? 'Restart & Install' : 'Update Now'}
                  </button>
                  <button
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => {
                      setSettingsInitCat('updates');
                      setActiveTab('settings');
                    }}
                  >
                    Details
                  </button>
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
                    onPrimaryAction={handlePrimaryAction}
                    onLaunchWithoutMods={() =>
                      window.lightLauncher.launchGame(true).catch((e) => pushToast(String(e), 'error'))
                    }
                    onStopGame={() => setStopConfirmOpen(true)}
                    onSelectConsole={handleSelectConsole}
                    onOpenShortcut={(k) => handleShortcut(k)}
                    onVerify={async () => {
                      const res = await window.lightLauncher.verifyInstallation();
                      pushToast(
                        `Game: ${res.game.valid ? 'OK' : 'Missing files'} · Runtime: ${res.runtime.valid ? 'OK' : 'Missing files'}`,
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
                        `Game: ${res.game.valid ? 'OK' : 'Missing'} · Runtime: ${res.runtime.valid ? 'OK' : 'Missing'}`,
                        res.game.valid && res.runtime.valid ? 'success' : 'warning'
                      );
                    }}
                    onDisableMenyoo={async () => {
                      await window.lightLauncher.setMenyooEnabled(false);
                      pushToast('Menyoo DX12 temporarily disabled.', 'info');
                      refreshState();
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
              onRefresh={refreshState}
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
