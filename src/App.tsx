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
import { PAGE_VARIANTS, TOAST_VARIANTS } from './lib/motion';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { ModsView } from './components/ModsView';
import { SavesView } from './components/SavesView';
import { SaveGarageView } from './components/SaveGarageView';
import { SettingsView } from './components/SettingsView';
import { CrashView, LogView } from './components/LogAndCrashViews';
import { OnboardingWizard, UpdateModal, VersionsModal } from './components/Modals';

export default function App() {
  const [state, setState] = useState<LauncherStateSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('play');
  const [saveGarageVisited, setSaveGarageVisited] = useState(false);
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
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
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
      const res = await window.lightLauncher.checkLarpUpdates();
      if (res.error) {
        if (!silent) showToast(res.error);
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
          showToast('LarpCity is up to date.');
        }
      } else if (!silent) {
        showToast(res.plan?.errorReason || 'No compatible binary releases currently published on GitHub.');
      }
    },
    [showToast]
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
        <div style={{ textAlign: 'center', width: 220 }}>
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.14em', marginBottom: 12 }}>
            LIGHT LAUNCHER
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
      showToast(e instanceof Error ? e.message : String(e));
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
      showToast(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSelectConsole = async (preset: ConsolePreset) => {
    if (preset === state.settings.consolePreset) return;
    await updateSettings({ consolePreset: preset });
    showToast(`Switched console preset to ${preset === 'series-s' ? 'Xbox Series S' : 'Xbox Series X'}.`);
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
      <div className={`app-shell ${isMaximized ? 'maximized' : ''}`}>
        <Sidebar
          state={state}
          iconDataUrl={iconUrl}
          collapsed={state.settings.sidebarCollapsed}
          onToggleCollapse={() => updateSettings({ sidebarCollapsed: !state.settings.sidebarCollapsed })}
          onSelectLibrary={() => setActiveTab('play')}
          onShortcut={(k) => handleShortcut(k)}
        />

        <main className="main-stage" onMouseMove={handleMouseMove}>
          <div className="hero-bg-wrap">
            <motion.div
              className={`hero-bg ${activeTab !== 'play' ? 'dimmed' : ''}`}
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{
                opacity: 1,
                scale: activeTab === 'play' ? 1.02 : 1.06,
                x: activeTab === 'play' ? parallax.x : 0,
                y: activeTab === 'play' ? parallax.y : 0
              }}
              transition={{ opacity: { duration: 0.5 }, x: { type: 'tween', ease: 'easeOut', duration: 0.35 }, y: { type: 'tween', ease: 'easeOut', duration: 0.35 } }}
              style={splashUrl ? { backgroundImage: `url("${splashUrl}")` } : undefined}
            />
          </div>
          <div className="hero-vignette" />

          <TopBar
            activeTab={activeTab}
            onSelectTab={(tab) => {
              if (tab === 'save-garage') setSaveGarageVisited(true);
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
              <div
                style={{
                  margin: '4px 18px 2px',
                  padding: '8px 14px',
                  borderRadius: 10,
                  background: 'linear-gradient(90deg, rgba(168, 85, 247, 0.2), rgba(56, 189, 248, 0.14))',
                  border: '1px solid rgba(168, 85, 247, 0.42)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  fontSize: 12.5,
                  zIndex: 5
                }}
              >
                <div>
                  <strong>Light Launcher v{launcherUpdate.latestVersion}</strong> is available (you have v{state.appVersion}).
                  {launcherUpdate.status === 'ready-to-install' && ' Verified & ready to install.'}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn btn-primary"
                    style={{ padding: '4px 11px', fontSize: 12 }}
                    onClick={() => {
                      if (launcherUpdate.status === 'ready-to-install') {
                        window.lightLauncher
                          .launcherUpdaterInstall(false)
                          .catch((e) => showToast(e instanceof Error ? e.message : String(e)));
                      } else {
                        setSettingsInitCat('updates');
                        setActiveTab('settings');
                        window.lightLauncher
                          .launcherUpdaterDownload()
                          .catch((e) => showToast(e instanceof Error ? e.message : String(e)));
                      }
                    }}
                  >
                    {launcherUpdate.status === 'ready-to-install' ? 'Restart & Install' : 'Update Now'}
                  </button>
                  <button
                    className="btn"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => {
                      setSettingsInitCat('updates');
                      setActiveTab('settings');
                    }}
                  >
                    Details
                  </button>
                  <button
                    className="btn"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setDismissedUpdateBanner(true)}
                  >
                    Later
                  </button>
                  <button
                    className="btn"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={async () => {
                      if (launcherUpdate.latestVersion) {
                        await window.lightLauncher.launcherUpdaterSkip(launcherUpdate.latestVersion);
                        setDismissedUpdateBanner(true);
                        showToast(`Skipped v${launcherUpdate.latestVersion}.`);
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
                      window.lightLauncher.launchGame(true).catch((e) => showToast(String(e)))
                    }
                    onStopGame={() => {
                      if (window.confirm('Stop GTA VI? Unsaved in-game progress will be lost.')) {
                        window.lightLauncher.stopGame();
                      }
                    }}
                    onSelectConsole={handleSelectConsole}
                    onOpenShortcut={(k) => handleShortcut(k)}
                    onVerify={async () => {
                      const res = await window.lightLauncher.verifyInstallation();
                      showToast(
                        `Game: ${res.game.valid ? 'OK' : 'Missing files'} · Runtime: ${res.runtime.valid ? 'OK' : 'Missing files'}`
                      );
                    }}
                    onCheckUpdates={() => checkUpdates(false)}
                    onBackupNow={async () => {
                      try {
                        await window.lightLauncher.backupSaves('manual-menu');
                        showToast('Save backup created!');
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e));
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
                      setSaveGarageVisited(true);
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
                      showToast(`Game: ${res.game.valid ? 'OK' : 'Missing'} · Runtime: ${res.runtime.valid ? 'OK' : 'Missing'}`);
                    }}
                    onDisableMenyoo={async () => {
                      await window.lightLauncher.setMenyooEnabled(false);
                      showToast('Menyoo DX12 temporarily disabled.');
                      refreshState();
                    }}
                    onToast={showToast}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Save Garage stays mounted once opened (hidden when another tab is shown), so its engine keeps
                running and an edit in progress is not lost when the player checks another tab */}
            {saveGarageVisited && (
              <div
                style={{
                  display: activeTab === 'save-garage' ? 'block' : 'none',
                  width: '100%',
                  height: '100%'
                }}
              >
                <SaveGarageView
                  state={state}
                  onUpdateSettings={updateSettings}
                  onToast={showToast}
                  onGoToPlay={() => setActiveTab('play')}
                />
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
                  showToast(`Updated LarpCity to ${pendingUpdate.targetVersion}!`);
                  refreshState();
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e));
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

        <AnimatePresence>
          {toast && (
            <motion.div
              className="toast"
              variants={TOAST_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
