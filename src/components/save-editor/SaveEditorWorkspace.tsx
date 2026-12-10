import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Compass,
  Crosshair,
  DollarSign,
  Download,
  FolderOpen,
  HardDrive,
  History,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Shirt,
  Sparkles,
  Target,
  Trophy,
  Upload,
  X
} from 'lucide-react';
import { SaveBackupEntry } from '../../../electron/services/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, ContextMenuItem } from '../ui/ContextMenu';
import { CustomSelect } from '../ui/CustomSelect';
import { PillBadge, SaveEditorMark } from '../ui/StudioPrimitives';
import { ArsenalPanel } from './panels/ArsenalPanel';
import { CompletionPanel } from './panels/CompletionPanel';
import { FinancesPanel } from './panels/FinancesPanel';
import { GaragePanel } from './panels/GaragePanel';
import { OverviewPanel } from './panels/OverviewPanel';
import { RawInspectorPanel } from './panels/RawInspectorPanel';
import { TrophiesPanel } from './panels/TrophiesPanel';
import { WardrobePanel } from './panels/WardrobePanel';
import { WorldPanel } from './panels/WorldPanel';
import { saveEditorClient } from './SaveEditorClient';
import {
  buildPatchPayload,
  CompletionData,
  countPendingEdits,
  createEmptyPatch,
  EditorSection,
  EngineState,
  GarageData,
  ItemsData,
  PendingPatch,
  RawSectionInfo,
  SlotDetailData,
  TrophiesData,
  WorldData
} from './types';

interface SaveEditorWorkspaceProps {
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error', title?: string) => void;
}

interface NavDef {
  id: EditorSection;
  label: string;
  short: string;
  icon: React.FC<{ size?: number }>;
}

const STUDIO_NAV: NavDef[] = [
  { id: 'overview', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { id: 'finances', label: 'Finances & Bank', short: 'Money', icon: DollarSign },
  { id: 'world', label: 'World & Stats', short: 'World', icon: Compass },
  { id: 'arsenal', label: 'Arsenal & Ammo', short: 'Guns', icon: Crosshair },
  { id: 'garage', label: 'Garage & Rides', short: 'Garage', icon: Car },
  { id: 'wardrobe', label: 'Wardrobe & Style', short: 'Style', icon: Shirt },
  { id: 'completion', label: '100% Checklist', short: '100%', icon: Target },
  { id: 'trophies', label: 'Trophies & Awards', short: 'Trophy', icon: Trophy },
  { id: 'inspector', label: 'Raw Inspector', short: 'Raw', icon: Code2 }
];

export const SaveEditorWorkspace: React.FC<SaveEditorWorkspaceProps> = ({ onNotify }) => {
  const [section, setSection] = useState<EditorSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [engineReady, setEngineReady] = useState(false);
  const [engineStatus, setEngineStatus] = useState<'booting' | 'ready' | 'error'>('booting');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  const [state, setState] = useState<EngineState | null>(null);
  const [activeSlotFile, setActiveSlotFile] = useState<string>('');
  const [pcBackupList, setPcBackupList] = useState<SaveBackupEntry[]>([]);

  // Cached per-slot section data
  const [detail, setDetail] = useState<SlotDetailData | null>(null);
  const [world, setWorld] = useState<WorldData | null>(null);
  const [garage, setGarage] = useState<GarageData | null>(null);
  const [items, setItems] = useState<ItemsData | null>(null);
  const [itemCatalog, setItemCatalog] = useState<Array<{ hash: string; name: string; category?: string; kind?: string; owner?: string }>>([]);
  const [completion, setCompletion] = useState<CompletionData | null>(null);
  const [trophies, setTrophies] = useState<TrophiesData | null>(null);
  const [rawSections, setRawSections] = useState<RawSectionInfo[]>([]);

  const [pending, setPending] = useState<PendingPatch>(createEmptyPatch);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', confirmLabel: 'Confirm', onConfirm: () => {} });

  const [dragOver, setDragOver] = useState(false);
  const catalogLoadedRef = useRef(false);

  const pendingCount = useMemo(() => countPendingEdits(pending), [pending]);

  const activeSlot = useMemo(
    () => state?.slots?.find((s) => s.file === activeSlotFile) || state?.slots?.[0] || null,
    [state?.slots, activeSlotFile]
  );

  const refreshBackups = useCallback(async () => {
    try {
      const res = await window.lightLauncher.listSaves();
      setPcBackupList(res?.backups || []);
    } catch {
      // ignore
    }
  }, []);

  const loadSlotCore = useCallback(async (file: string, slotSummary?: EngineState['slots'][number]) => {
    const [d, w, g, tr] = await Promise.all([
      saveEditorClient.getSlotDetail(file, slotSummary),
      saveEditorClient.getWorld(file),
      saveEditorClient.getGarage(file).catch(() => null),
      saveEditorClient.getTrophies(file).catch(() => null)
    ]);
    setDetail(d);
    setWorld(w);
    setGarage(g);
    setTrophies(tr);
    // Clear secondary caches so they reload fresh when visited
    setItems(null);
    setCompletion(null);
    setRawSections([]);
  }, []);

  const refreshEngineState = useCallback(
    async (preferredSlot?: string) => {
      const st = await saveEditorClient.getState();
      setState(st);
      if (st.loaded && st.slots && st.slots.length > 0) {
        const targetSlot =
          (preferredSlot && st.slots.find((s) => s.file === preferredSlot)) ||
          (activeSlotFile && st.slots.find((s) => s.file === activeSlotFile)) ||
          st.slots[0];
        setActiveSlotFile(targetSlot.file);
        await loadSlotCore(targetSlot.file, targetSlot);
      } else {
        setActiveSlotFile('');
        setDetail(null);
        setWorld(null);
      }
      return st;
    },
    [activeSlotFile, loadSlotCore]
  );

  // Boot headless Python save engine once on mount
  useEffect(() => {
    let alive = true;
    (async () => {
      setEngineStatus('booting');
      setEngineError(null);
      try {
        const res = await window.lightLauncher.saveGarageStart();
        if (!alive) return;
        if (!res.running) {
          setEngineStatus('error');
          setEngineError(res.lastError || 'Could not start Save Editor engine.');
          return;
        }
        setEngineReady(true);
        setEngineStatus('ready');
        await refreshBackups();
        const st = await refreshEngineState();
        // Auto-load local PC save on first entry if detected and nothing loaded yet
        if (!st.loaded) {
          const pcInfo = await window.lightLauncher.saveGarageInspectPc();
          const detectedSaves = pcInfo?.saves || [];
          if (alive && detectedSaves.length > 0) {
            setBusyMessage(`Loading GTA VI PC save (${detectedSaves[0].title || detectedSaves[0].slot})...`);
            try {
              await window.lightLauncher.saveGarageLoadPc(detectedSaves[0].slot);
              if (alive) {
                await refreshEngineState();
                onNotify(`Auto-loaded local PC save (${detectedSaves[0].title || detectedSaves[0].slot}).`, 'success', 'Save Loaded');
              }
            } catch {
              // Silent fallback to welcome screen
            } finally {
              if (alive) setBusyMessage(null);
            }
          }
        }
      } catch (err) {
        if (alive) {
          setEngineStatus('error');
          setEngineError(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Lazy-load secondary panel data when switching tabs
  useEffect(() => {
    if (!engineReady || !activeSlotFile) return;
    let alive = true;

    (async () => {
      try {
        if (section === 'garage' && !garage) {
          const g = await saveEditorClient.getGarage(activeSlotFile);
          if (alive) setGarage(g);
        } else if (section === 'wardrobe') {
          const [it, cat] = await Promise.all([
            items ? Promise.resolve(items) : saveEditorClient.getItems(activeSlotFile),
            itemCatalog.length > 0 ? Promise.resolve({ items: itemCatalog }) : saveEditorClient.getItemsCatalog()
          ]);
          if (alive) {
            if (!items) setItems(it);
            if (itemCatalog.length === 0) setItemCatalog(cat.items || []);
          }
        } else if (section === 'completion' && !completion) {
          const comp = await saveEditorClient.getCompletion(activeSlotFile);
          if (alive) setCompletion(comp);
        } else if (section === 'trophies' && !trophies) {
          const tr = await saveEditorClient.getTrophies(activeSlotFile);
          if (alive) setTrophies(tr);
        } else if (section === 'inspector' && rawSections.length === 0) {
          const raw = await saveEditorClient.getRawSections(activeSlotFile);
          if (alive) setRawSections(raw.sections || []);
        }
      } catch (err) {
        if (alive) onNotify(err instanceof Error ? err.message : String(err), 'error', 'Data Load Failed');
      }
    })();

    return () => {
      alive = false;
    };
  }, [engineReady, activeSlotFile, section, garage, items, completion, trophies, rawSections.length, onNotify]);

  // Actions
  const handleLoadPcSave = async () => {
    setBusyMessage('Loading GTA VI PC save profile...');
    try {
      const res = await window.lightLauncher.saveGarageLoadPc();
      setPending(createEmptyPatch());
      const st = await refreshEngineState();
      await refreshBackups();
      const loadedName = st.slots?.[0]?.label || res.loadedSlot || 'PC Save';
      onNotify(`Loaded ${loadedName} successfully.`, 'success', 'PC Save Loaded');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'PC Load Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportFile = async (filePath?: string) => {
    setBusyMessage('Importing save archive...');
    try {
      const res = await window.lightLauncher.saveEditorImportFile(filePath);
      if (res.canceled) return;
      if (!res.ok) throw new Error(res.error || 'Import failed');
      setPending(createEmptyPatch());
      await refreshEngineState();
      onNotify(`Imported ${res.name || 'save file'} successfully.`, 'success', 'Save Imported');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Import Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleApplyToPc = async () => {
    setBusyMessage('Creating automatic backup & writing edited save to PC...');
    try {
      const res = await window.lightLauncher.saveGarageApplyPc();
      await refreshBackups();
      onNotify(
        `Applied ${res.filesWritten} edited file(s) to PC (${res.appliedSlot}). Safety backup saved as ${res.backupName}.`,
        'success',
        'Applied to PC'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Apply Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportFormat = async (format: 'pcport' | 'xbox' | 'ps5-file' | 'ps5-container') => {
    setBusyMessage(`Exporting ${format.toUpperCase()} save archive...`);
    try {
      const res = await window.lightLauncher.saveEditorExportFile(format);
      if (res.canceled) return;
      if (!res.ok) throw new Error(res.error || 'Export failed');
      onNotify(`Exported edited save to ${res.savedPath}`, 'success', 'Export Complete');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Export Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleCommitPending = async () => {
    if (!activeSlotFile || pendingCount === 0) return;
    setBusyMessage(`Committing ${pendingCount} staged edit(s) and recalculating checksums...`);
    try {
      const payload = buildPatchPayload(pending);
      const res = await saveEditorClient.commitPatch(activeSlotFile, payload);
      setPending(createEmptyPatch());
      await refreshEngineState(activeSlotFile);
      onNotify(
        `Committed ${res.changes?.length || pendingCount} change(s) to ${activeSlot?.label || activeSlotFile}. Click "Apply to PC" or "Export" when ready.`,
        'success',
        'Edits Committed'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Commit Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRestoreOriginal = () => {
    if (!activeSlotFile) return;
    setConfirmState({
      open: true,
      title: 'Restore Original Save Slot?',
      message: `This will discard all committed edits on ${activeSlot?.label || activeSlotFile} and restore the original bytes from when the save was loaded.`,
      confirmLabel: 'Restore Original',
      danger: true,
      onConfirm: async () => {
        setConfirmState((c) => ({ ...c, open: false }));
        setBusyMessage('Restoring original slot...');
        try {
          await saveEditorClient.restoreOriginal(activeSlotFile);
          setPending(createEmptyPatch());
          await refreshEngineState(activeSlotFile);
          onNotify('Restored slot to original unmodified state.', 'info', 'Slot Restored');
        } catch (err) {
          onNotify(err instanceof Error ? err.message : String(err), 'error', 'Restore Failed');
        } finally {
          setBusyMessage(null);
        }
      }
    });
  };

  const handleRestoreBackup = (backup: SaveBackupEntry) => {
    if (!backup?.zipPath) return;
    setConfirmState({
      open: true,
      title: `Restore Automatic Backup "${backup.name}"?`,
      message: 'Your current GTA VI PC save directory will be replaced with this verified snapshot and reloaded into Save Editor.',
      confirmLabel: 'Restore Backup',
      danger: true,
      onConfirm: async () => {
        setConfirmState((c) => ({ ...c, open: false }));
        setBusyMessage(`Restoring backup ${backup.name}...`);
        try {
          await window.lightLauncher.restoreBackup(backup.zipPath);
          await window.lightLauncher.saveGarageLoadPc();
          setPending(createEmptyPatch());
          await refreshEngineState();
          onNotify(`Restored backup "${backup.name}" and reloaded PC saves.`, 'success', 'Backup Restored');
        } catch (err) {
          onNotify(err instanceof Error ? err.message : String(err), 'error', 'Backup Restore Failed');
        } finally {
          setBusyMessage(null);
        }
      }
    });
  };

  const handleQuickBoost = (kind: 'millionaire' | 'max-stats' | 'reveal-map' | 'refill-ammo') => {
    if (!detail || !world) return;
    if (kind === 'millionaire') {
      setPending((prev) => ({
        ...prev,
        money: {
          ...prev.money,
          lucia_cash: 99999999,
          jason_cash: 99999999,
          bank: 500000000
        }
      }));
      onNotify('Staged $99.9M cash for Lucia & Jason + $500M BuckMe Bank.', 'success', 'Quick Boost Staged');
    } else if (kind === 'max-stats') {
      const nextSkills: Record<string, Record<string, number>> = { lucia: {}, jason: {} };
      for (const ch of world.skills?.characters || []) {
        for (const s of ch.skills) {
          nextSkills[ch.key][s.key] = s.max;
        }
      }
      setPending((prev) => ({
        ...prev,
        health: {
          lucia: { health: 600, armor: 100 },
          jason: { health: 600, armor: 100 }
        },
        skills: nextSkills
      }));
      onNotify('Staged maximum health, armor, and all skills for Lucia & Jason.', 'success', 'Quick Boost Staged');
    } else if (kind === 'reveal-map') {
      setPending((prev) => ({ ...prev, mapFog: 'reveal' }));
      onNotify('Staged full Leonida map fog reveal.', 'success', 'Quick Boost Staged');
    } else if (kind === 'refill-ammo') {
      const nextAmmo: PendingPatch['ammo'] = {};
      for (const a of detail.ammo || []) {
        if (a.value < a.max) nextAmmo[`${a.inv}:${a.idx}`] = { inv: a.inv, idx: a.idx, value: a.value, newValue: a.max };
      }
      setPending((prev) => ({
        ...prev,
        ammo: nextAmmo,
        missingAmmo: { lucia: 'all', jason: 'all' },
        consumables: { lucia: 'all', jason: 'all' }
      }));
      onNotify('Staged full ammo, missing ammo types, and max consumables for both characters.', 'success', 'Quick Boost Staged');
    }
  };

  const slotOptions = useMemo(
    () =>
      (state?.slots || []).map((s) => ({
        value: s.file,
        label: s.label || s.file,
        description: `${s.mission || 'Free Roam'}${s.pct ? ` · ${s.pct}%` : ''}`,
        badge: s.changes.length > 0 ? `${s.changes.length} edited` : s.autosave ? 'Auto' : undefined
      })),
    [state?.slots]
  );

  // Drag-and-drop file import handlers
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
    if (f?.path) {
      handleImportFile(f.path);
    }
  };

  return (
    <div
      className="se-studio-shell"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Drag overlay */}
      <AnimatePresence>
        {dragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="se-drop-overlay"
          >
            <div className="se-drop-card">
              <Upload size={34} style={{ color: 'var(--se-accent-light)' }} />
              <h3>Drop Save File to Import</h3>
              <p>Supports PC Port ZIP, Xbox container, PS5 save, or decrypted JSAV</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible Left Studio Navigation Rail */}
      <aside className={`se-rail ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="se-rail-brand">
          <SaveEditorMark size={30} />
          {!sidebarCollapsed && (
            <div className="se-rail-brand-text">
              <span className="se-rail-title">Save Editor</span>
              <span className="se-rail-sub">Studio Engine</span>
            </div>
          )}
          <button
            type="button"
            className="se-rail-collapse-btn"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        <nav className="se-rail-nav">
          {STUDIO_NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const disabled = !state?.loaded && item.id !== 'overview';
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                className={`se-rail-item ${active ? 'active' : ''}`}
                onClick={() => setSection(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
              >
                {active && (
                  <motion.span
                    layoutId="se-rail-indicator"
                    className="se-rail-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <Icon size={17} />
                {!sidebarCollapsed && <span className="se-rail-label">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="se-rail-footer">
          <div className="se-engine-chip" title={engineError || 'Headless save parser active'}>
            <span
              className={`se-status-dot ${
                engineStatus === 'ready' ? 'online' : engineStatus === 'error' ? 'error' : 'booting'
              }`}
            />
            {!sidebarCollapsed && (
              <span>
                {engineStatus === 'ready'
                  ? 'Engine Online'
                  : engineStatus === 'error'
                    ? 'Engine Offline'
                    : 'Starting...'}
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="se-main-column">
        {/* Top Studio Command Bar */}
        <header className="se-command-bar">
          <div className="se-command-left">
            {state?.loaded && slotOptions.length > 0 ? (
              <CustomSelect
                value={activeSlotFile}
                options={slotOptions}
                onChange={async (nextFile) => {
                  setPending(createEmptyPatch());
                  setActiveSlotFile(nextFile);
                  setBusyMessage('Loading slot...');
                  try {
                    const summary = state?.slots?.find((s) => s.file === nextFile);
                    await loadSlotCore(nextFile, summary);
                  } finally {
                    setBusyMessage(null);
                  }
                }}
                placeholder="Select save slot..."
                style={{ width: 290 }}
              />
            ) : (
              <div className="se-command-empty-slot">
                <Sparkles size={15} style={{ color: 'var(--se-accent-light)' }} />
                <span>No save loaded — pick PC Save or Import Archive</span>
              </div>
            )}

            {state?.loaded && state.name && (
              <PillBadge tone="neutral">{state.name}</PillBadge>
            )}
          </div>

          <div className="se-command-actions">
            <button
              type="button"
              className="se-btn se-btn-ghost se-btn-sm"
              disabled={!engineReady || !!busyMessage}
              onClick={handleLoadPcSave}
            >
              <HardDrive size={14} /> Load PC Save
            </button>

            <button
              type="button"
              className="se-btn se-btn-ghost se-btn-sm"
              disabled={!engineReady || !!busyMessage}
              onClick={() => handleImportFile()}
            >
              <FolderOpen size={14} /> Import File
            </button>

            {state?.loaded && (
              <>
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  disabled={!!busyMessage}
                  onClick={() => handleExportFormat('pcport')}
                >
                  <Download size={14} /> Export
                </button>

                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  disabled={!!busyMessage || !activeSlot || activeSlot.changes.length === 0}
                  onClick={handleRestoreOriginal}
                  title="Restore this slot to unmodified bytes"
                >
                  <RotateCcw size={14} /> Revert
                </button>

                <button
                  type="button"
                  className="se-btn se-btn-primary se-btn-sm"
                  disabled={!!busyMessage}
                  onClick={handleApplyToPc}
                >
                  <Save size={14} /> Apply to PC
                </button>
              </>
            )}
          </div>
        </header>

        {/* Busy progress banner */}
        <AnimatePresence>
          {busyMessage && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="se-busy-banner"
            >
              <Loader2 size={14} className="se-spin" />
              <span>{busyMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Content Viewport */}
        <div className="se-content-scroll">
          {engineStatus === 'error' ? (
            <div className="se-state-hero">
              <AlertTriangle size={40} style={{ color: '#f87171' }} />
              <h2>Save Engine Unavailable</h2>
              <p>{engineError || 'The headless save editing engine failed to initialize.'}</p>
              <button
                type="button"
                className="se-btn se-btn-primary"
                onClick={() => window.location.reload()}
              >
                <RefreshCw size={15} /> Retry Engine Startup
              </button>
            </div>
          ) : engineStatus === 'booting' ? (
            <div className="se-state-hero">
              <Loader2 size={36} className="se-spin" style={{ color: 'var(--se-accent-light)' }} />
              <h2>Initializing Save Editor Studio</h2>
              <p>Starting headless binary parser &amp; checksum verification engine...</p>
            </div>
          ) : !state?.loaded ? (
            <div className="se-welcome-stage">
              <div className="se-welcome-glow" />
              <SaveEditorMark size={64} />
              <h1 className="se-welcome-title">Save Editor Studio</h1>
              <p className="se-welcome-desc">
                Edit GTA VI PC Port, Xbox, and PS5 saves with real-time ASAV v2 re-encryption, automatic pre-write
                backups, and full coverage across finances, world state, arsenal, 333+ vehicles, wardrobe, 100%
                completion, and raw save structures.
              </p>
              <div className="se-welcome-cta">
                <button type="button" className="se-btn se-btn-primary se-btn-lg" onClick={handleLoadPcSave}>
                  <HardDrive size={17} /> Load GTA VI PC Save
                </button>
                <button type="button" className="se-btn se-btn-ghost se-btn-lg" onClick={() => handleImportFile()}>
                  <FolderOpen size={17} /> Import Save Archive
                </button>
              </div>
              {pcBackupList.length > 0 && (
                <div className="se-welcome-backups">
                  <History size={14} />
                  <span>{pcBackupList.length} automatic PC save backup(s) available</span>
                </div>
              )}
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${section}-${activeSlotFile}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="se-page-inner"
              >
                {section === 'overview' && activeSlot && (
                  <OverviewPanel
                    slot={activeSlot}
                    detail={detail}
                    world={world}
                    garage={garage}
                    trophies={trophies}
                    backups={pcBackupList}
                    pending={pending}
                    onUpdatePending={setPending}
                    onImportFile={() => handleImportFile()}
                    onExportTarget={(t) => handleExportFormat(t)}
                    onRestoreBackup={handleRestoreBackup}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'finances' && activeSlot && (
                  <FinancesPanel slot={activeSlot} pending={pending} onUpdatePending={setPending} />
                )}
                {section === 'world' && (
                  <WorldPanel
                    world={world}
                    pending={pending}
                    onUpdatePending={setPending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'arsenal' && (
                  <ArsenalPanel
                    detail={detail}
                    pending={pending}
                    onUpdatePending={setPending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'garage' && (
                  <GaragePanel
                    garage={garage}
                    pending={pending}
                    onUpdatePending={setPending}
                    onOpenContextMenu={(x, y, menuItems) => setContextMenu({ x, y, items: menuItems })}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'wardrobe' && (
                  <WardrobePanel
                    items={items}
                    catalog={itemCatalog}
                    pending={pending}
                    onUpdatePending={setPending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'completion' && (
                  <CompletionPanel
                    completion={completion}
                    pending={pending}
                    onUpdatePending={setPending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'trophies' && (
                  <TrophiesPanel
                    trophies={trophies}
                    pending={pending}
                    onUpdatePending={setPending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'inspector' && (
                  <RawInspectorPanel
                    slotFile={activeSlotFile}
                    sections={rawSections}
                    pending={pending}
                    onUpdatePending={setPending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* Sticky Floating Pending Edits Action Bar */}
        <AnimatePresence>
          {pendingCount > 0 && (
            <div className="se-pending-anchor">
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="se-pending-bar"
              >
                <div className="se-pending-left">
                  <span className="se-pending-badge">{pendingCount}</span>
                  <div>
                    <div className="se-pending-title">
                      {pendingCount} Staged Edit{pendingCount === 1 ? '' : 's'} Ready
                    </div>
                    <div className="se-pending-sub">
                      Commit to validate &amp; re-sign {activeSlot?.label || activeSlotFile}
                    </div>
                  </div>
                </div>
                <div className="se-pending-actions">
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    disabled={!!busyMessage}
                    onClick={() => setPending(createEmptyPatch())}
                  >
                    <X size={14} /> Discard
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    disabled={!!busyMessage}
                    onClick={handleCommitPending}
                  >
                    <CheckCircle2 size={14} /> Commit Edits to Save
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* Custom Right-Click Context Menu */}
      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />

      {/* Custom Confirmation Modal */}
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((c) => ({ ...c, open: false }))}
      />
    </div>
  );
};
