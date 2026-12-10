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
  Cpu,
  Crosshair,
  DollarSign,
  Download,
  Eye,
  FolderOpen,
  HardDrive,
  History,
  LayoutDashboard,
  Loader2,
  MoreHorizontal,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Shirt,
  Sparkles,
  Target,
  Trophy,
  Undo2,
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
import { RuntimesPanel } from './panels/RuntimesPanel';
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
  onRefreshLauncher?: () => void;
}

interface NavDef {
  id: EditorSection;
  label: string;
  short: string;
  icon: React.FC<{ size?: number }>;
  alwaysEnabled?: boolean;
}

const STUDIO_NAV: NavDef[] = [
  { id: 'overview', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, alwaysEnabled: true },
  { id: 'finances', label: 'Finances & Bank', short: 'Money', icon: DollarSign },
  { id: 'world', label: 'World & Stats', short: 'World', icon: Compass },
  { id: 'arsenal', label: 'Arsenal & Ammo', short: 'Guns', icon: Crosshair },
  { id: 'garage', label: 'Garage & Rides', short: 'Garage', icon: Car },
  { id: 'wardrobe', label: 'Wardrobe & Style', short: 'Style', icon: Shirt },
  { id: 'completion', label: '100% Checklist', short: '100%', icon: Target },
  { id: 'trophies', label: 'Trophies & Awards', short: 'Trophy', icon: Trophy },
  { id: 'inspector', label: 'Raw Inspector', short: 'Raw', icon: Code2 },
  { id: 'runtimes', label: 'Runtimes', short: 'Run', icon: Cpu, alwaysEnabled: true }
];

interface PendingDiffEntry {
  id: string;
  category: string;
  label: string;
  from: string;
  to: string;
  revert: (prev: PendingPatch) => PendingPatch;
}

function cleanSlotIdentifier(val: unknown): string {
  if (typeof val !== 'string') return '';
  const t = val.trim();
  if (!t || t.toLowerCase() === 'undefined' || t.toLowerCase() === 'null' || t.toLowerCase() === 'nan') {
    return '';
  }
  return t;
}

function formatLoadedSaveMessage(res: Record<string, unknown> | null | undefined, st: EngineState | null): string {
  const opened = (res?.opened && typeof res.opened === 'object' ? (res.opened as Record<string, unknown>) : null);
  const slotId =
    cleanSlotIdentifier(res?.loadedSlot) ||
    cleanSlotIdentifier(opened?.slot) ||
    cleanSlotIdentifier(st?.slots?.[0]?.inner) ||
    cleanSlotIdentifier(st?.slots?.[0]?.label);
  const title = cleanSlotIdentifier(res?.title) || cleanSlotIdentifier(opened?.title);

  if (slotId && title && !slotId.toLowerCase().includes(title.toLowerCase())) {
    return `Loaded PC save ${slotId} (${title}) successfully.`;
  }
  if (slotId) {
    return `Loaded PC save ${slotId} successfully.`;
  }
  return 'PC save loaded successfully.';
}

function buildPendingDiffList(pending: PendingPatch): PendingDiffEntry[] {
  const list: PendingDiffEntry[] = [];

  for (const [key, m] of Object.entries(pending.money)) {
    const who = m.inv === 0 ? 'Lucia' : 'Jason';
    list.push({
      id: `money:${key}`,
      category: 'Finances',
      label: `${who} Account #${m.idx}`,
      from: `$${Math.round(m.value).toLocaleString()}`,
      to: `$${Math.round(m.newValue).toLocaleString()}`,
      revert: (prev) => {
        const next = { ...prev.money };
        delete next[key];
        return { ...prev, money: next };
      }
    });
  }

  for (const [key, a] of Object.entries(pending.ammo)) {
    const who = a.inv === 0 ? 'Lucia' : 'Jason';
    list.push({
      id: `ammo:${key}`,
      category: 'Arsenal',
      label: `${who} Ammo #${a.idx}`,
      from: String(a.value),
      to: String(a.newValue),
      revert: (prev) => {
        const next = { ...prev.ammo };
        delete next[key];
        return { ...prev, ammo: next };
      }
    });
  }

  if (pending.missingAmmo.lucia || pending.missingAmmo.jason) {
    list.push({
      id: 'missingAmmo',
      category: 'Arsenal',
      label: 'Grant Missing Ammo Types',
      from: 'Current pool',
      to: 'All ammo types',
      revert: (prev) => ({ ...prev, missingAmmo: {} })
    });
  }

  if (pending.consumables.lucia || pending.consumables.jason) {
    list.push({
      id: 'consumables',
      category: 'Arsenal',
      label: 'Refill Consumables',
      from: 'Current stock',
      to: 'Maximum',
      revert: (prev) => ({ ...prev, consumables: {} })
    });
  }

  if (pending.world.health !== undefined) {
    list.push({
      id: 'world:health',
      category: 'World & Stats',
      label: 'Player Health',
      from: 'Current HP',
      to: `${pending.world.health} HP`,
      revert: (prev) => {
        const w = { ...prev.world };
        delete w.health;
        return { ...prev, world: w };
      }
    });
  }

  if (pending.world.armour !== undefined) {
    list.push({
      id: 'world:armour',
      category: 'World & Stats',
      label: 'Body Armor',
      from: 'Current vest',
      to: 'Full (100%)',
      revert: (prev) => {
        const w = { ...prev.world };
        delete w.armour;
        return { ...prev, world: w };
      }
    });
  }

  if (pending.world.fog) {
    list.push({
      id: 'world:fog',
      category: 'World & Stats',
      label: 'Map Exploration',
      from: 'Partial fog',
      to: 'Entire Leonida Revealed',
      revert: (prev) => {
        const w = { ...prev.world };
        delete w.fog;
        return { ...prev, world: w };
      }
    });
  }

  if (pending.world.radio) {
    list.push({
      id: 'world:radio',
      category: 'World & Stats',
      label: 'Radio Stations',
      from: 'Story defaults',
      to: 'All Unlocked',
      revert: (prev) => {
        const w = { ...prev.world };
        delete w.radio;
        return { ...prev, world: w };
      }
    });
  }

  if (pending.world.teleport) {
    const tp = pending.world.teleport as { x?: number; y?: number; z?: number };
    list.push({
      id: 'world:teleport',
      category: 'World & Stats',
      label: 'Player Teleport',
      from: 'Current location',
      to: `(${Math.round(Number(tp.x || 0))}, ${Math.round(Number(tp.y || 0))}, ${Math.round(Number(tp.z || 0))})`,
      revert: (prev) => {
        const w = { ...prev.world };
        delete w.teleport;
        return { ...prev, world: w };
      }
    });
  }

  for (const [k, v] of Object.entries(pending.completion || {})) {
    list.push({
      id: `comp:${k}`,
      category: '100% Checklist',
      label: k,
      from: 'Incomplete',
      to: typeof v === 'object' ? JSON.stringify(v) : String(v),
      revert: (prev) => {
        const next = { ...prev.completion };
        delete next[k];
        return { ...prev, completion: next };
      }
    });
  }

  for (const [idx, v] of (pending.garage?.add || []).entries()) {
    list.push({
      id: `gadd:${idx}`,
      category: 'Garage',
      label: `Add Vehicle (${v.model})`,
      from: 'Not owned',
      to: 'Added to garage',
      revert: (prev) => ({
        ...prev,
        garage: { ...prev.garage, add: prev.garage.add.filter((_, i) => i !== idx) }
      })
    });
  }

  for (const [idx, r] of (pending.raw || []).entries()) {
    list.push({
      id: `raw:${idx}`,
      category: 'Raw Inspector',
      label: `${r.section}.${r.path.join('.')}`,
      from: String(r.value),
      to: String(r.newValue),
      revert: (prev) => ({
        ...prev,
        raw: prev.raw.filter((_, i) => i !== idx)
      })
    });
  }

  return list;
}

export const SaveEditorWorkspace: React.FC<SaveEditorWorkspaceProps> = ({ onNotify, onRefreshLauncher }) => {
  const [section, setSection] = useState<EditorSection>(() => {
    try {
      const saved = localStorage.getItem('se.activeSection') as EditorSection | null;
      if (saved && STUDIO_NAV.some((n) => n.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'overview';
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('se.navCollapsed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('se.activeSection', section);
    } catch {
      // ignore
    }
  }, [section]);

  useEffect(() => {
    try {
      localStorage.setItem('se.navCollapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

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
  const [itemCatalog, setItemCatalog] = useState<
    Array<{ hash: string; name: string; category?: string; kind?: string; owner?: string }>
  >([]);
  const [completion, setCompletion] = useState<CompletionData | null>(null);
  const [trophies, setTrophies] = useState<TrophiesData | null>(null);
  const [rawSections, setRawSections] = useState<RawSectionInfo[]>([]);

  // Pending patch with full Undo / Redo history
  const [pending, setPendingRaw] = useState<PendingPatch>(createEmptyPatch);
  const [undoStack, setUndoStack] = useState<PendingPatch[]>([]);
  const [redoStack, setRedoStack] = useState<PendingPatch[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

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

  const updatePending = useCallback((updater: (prev: PendingPatch) => PendingPatch) => {
    setPendingRaw((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      setUndoStack((hist) => [...hist.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const resetPending = useCallback(() => {
    setPendingRaw(createEmptyPatch());
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setPendingRaw((cur) => {
        setRedoStack((r) => [...r.slice(-39), cur]);
        return previous;
      });
      return hist.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setPendingRaw((cur) => {
        setUndoStack((hist) => [...hist.slice(-39), cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  // Keyboard shortcuts for Undo (Ctrl+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  // Close More menu on outside click
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [moreMenuOpen]);

  const pendingCount = useMemo(() => countPendingEdits(pending), [pending]);
  const pendingDiffs = useMemo(() => buildPendingDiffList(pending), [pending]);

  const activeSlot = useMemo(
    () => state?.slots?.find((s) => s.file === activeSlotFile) || state?.slots?.[0] || null,
    [state?.slots, activeSlotFile]
  );

  const refreshBackups = useCallback(async () => {
    try {
      const res = await window.lightLauncher.listSaves();
      setPcBackupList(res?.backups || []);
    } catch {
      // non-fatal
    }
  }, []);

  const clearSlotCaches = useCallback(() => {
    setDetail(null);
    setWorld(null);
    setGarage(null);
    setItems(null);
    setCompletion(null);
    setTrophies(null);
    setRawSections([]);
  }, []);

  const loadSlotCore = useCallback(
    async (slotFile: string, slotSummary?: unknown) => {
      clearSlotCaches();
      if (!slotFile) return;
      const [det, wrd, trp] = await Promise.allSettled([
        saveEditorClient.getSlotDetail(slotFile),
        saveEditorClient.getWorld(slotFile),
        saveEditorClient.getTrophies(slotFile)
      ]);
      if (det.status === 'fulfilled') setDetail(det.value);
      if (wrd.status === 'fulfilled') setWorld(wrd.value);
      if (trp.status === 'fulfilled') setTrophies(trp.value);
      const hasGarage = (slotSummary as { garage?: boolean } | undefined)?.garage !== false;
      if (hasGarage) {
        saveEditorClient
          .getGarage(slotFile)
          .then(setGarage)
          .catch(() => {});
      }
    },
    [clearSlotCaches]
  );

  const refreshEngineState = useCallback(
    async (preferredFile?: string) => {
      const st = await saveEditorClient.getState();
      setState(st);
      if (st.loaded && st.slots.length > 0) {
        const chosen =
          (preferredFile && st.slots.find((s) => s.file === preferredFile)?.file) ||
          (activeSlotFile && st.slots.find((s) => s.file === activeSlotFile)?.file) ||
          st.slots[0].file;
        setActiveSlotFile(chosen);
        const summary = st.slots.find((s) => s.file === chosen);
        await loadSlotCore(chosen, summary);
      } else {
        setActiveSlotFile('');
        clearSlotCaches();
      }
      return st;
    },
    [activeSlotFile, clearSlotCaches, loadSlotCore]
  );

  // Boot headless Python save engine on first mount and auto-load PC save if available
  useEffect(() => {
    let alive = true;
    (async () => {
      setEngineStatus('booting');
      try {
        await window.lightLauncher.saveGarageStart();
        if (!alive) return;
        setEngineReady(true);
        setEngineStatus('ready');
        await refreshBackups();

        const st = await saveEditorClient.getState();
        if (!alive) return;
        if (st.loaded && st.slots.length > 0) {
          setState(st);
          setActiveSlotFile(st.slots[0].file);
          await loadSlotCore(st.slots[0].file, st.slots[0]);
        } else {
          try {
            const inspected = await window.lightLauncher.saveGarageInspectPc();
            const detectedSaves = inspected?.saves || [];
            if (alive && detectedSaves.length > 0) {
              setBusyMessage('Loading detected GTA VI PC save...');
              const loadRes = await window.lightLauncher.saveGarageLoadPc(detectedSaves[0].slot);
              if (!alive) return;
              const nextSt = await refreshEngineState();
              onNotify(formatLoadedSaveMessage(loadRes, nextSt), 'success', 'PC Save Loaded');
            }
          } catch {
            // Stay on clean welcome screen if no PC save exists yet
          } finally {
            if (alive) setBusyMessage(null);
          }
        }
      } catch (err) {
        if (!alive) return;
        setEngineStatus('error');
        setEngineError(err instanceof Error ? err.message : String(err));
      }
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lazy-load section-specific data when user navigates between tabs
  useEffect(() => {
    if (!engineReady || !activeSlotFile) return;
    let alive = true;

    (async () => {
      try {
        if (section === 'garage' && !garage) {
          const g = await saveEditorClient.getGarage(activeSlotFile);
          if (alive) setGarage(g);
        } else if (section === 'wardrobe' && !items) {
          const it = await saveEditorClient.getItems(activeSlotFile);
          if (alive) setItems(it);
          if (!catalogLoadedRef.current) {
            catalogLoadedRef.current = true;
            saveEditorClient
              .getItemsCatalog()
              .then((c) => {
                if (alive) setItemCatalog(c.items || []);
              })
              .catch(() => {});
          }
        } else if (section === 'completion' && !completion) {
          const c = await saveEditorClient.getCompletion(activeSlotFile);
          if (alive) setCompletion(c);
        } else if (section === 'trophies' && !trophies) {
          const t = await saveEditorClient.getTrophies(activeSlotFile);
          if (alive) setTrophies(t);
        } else if (section === 'inspector' && rawSections.length === 0) {
          const r = await saveEditorClient.getRawSections(activeSlotFile);
          if (alive) setRawSections(r.sections || []);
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
    setMoreMenuOpen(false);
    setBusyMessage('Loading GTA VI PC save profile...');
    try {
      const res = await window.lightLauncher.saveGarageLoadPc();
      resetPending();
      const st = await refreshEngineState();
      await refreshBackups();
      onNotify(formatLoadedSaveMessage(res, st), 'success', 'PC Save Loaded');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'PC Load Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportFile = async (filePath?: string) => {
    setMoreMenuOpen(false);
    setBusyMessage('Importing save archive...');
    try {
      const res = await window.lightLauncher.saveEditorImportFile(filePath);
      if (!res || res.canceled) return;
      if (!res.ok) throw new Error(res.error || 'Import failed');
      resetPending();
      await refreshEngineState();
      const label = cleanSlotIdentifier(res.name) || cleanSlotIdentifier(res.slot) || 'save file';
      onNotify(`Imported ${label} successfully.`, 'success', 'Save Imported');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Import Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleCommitPending = async (): Promise<boolean> => {
    if (!activeSlotFile || pendingCount === 0) return true;
    setReviewOpen(false);
    setBusyMessage(`Committing ${pendingCount} staged edit(s) and recalculating checksums...`);
    try {
      const payload = buildPatchPayload(activeSlotFile, pending);
      const res = await saveEditorClient.commitPatch(activeSlotFile, payload);
      resetPending();
      await refreshEngineState(activeSlotFile);
      const changedCount = res.changes?.length || pendingCount;
      onNotify(
        `Committed ${changedCount} verified change(s) to ${activeSlot?.label || activeSlotFile}. Click "Apply to PC" to write to disk.`,
        'success',
        'Edits Committed'
      );
      return true;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Commit Failed');
      return false;
    } finally {
      setBusyMessage(null);
    }
  };

  const handleApplyToPc = async () => {
    setMoreMenuOpen(false);
    if (pendingCount > 0) {
      const ok = await handleCommitPending();
      if (!ok) return;
    }
    setBusyMessage('Creating automatic backup & writing edited save to PC...');
    try {
      const res = await window.lightLauncher.saveGarageApplyPc();
      await refreshBackups();
      const slotText = cleanSlotIdentifier(res.appliedSlot);
      onNotify(
        `Applied ${res.filesWritten} edited file(s) to PC${slotText ? ` (${slotText})` : ''}. Safety backup saved as ${res.backupName}.`,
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
    setMoreMenuOpen(false);
    setBusyMessage(`Exporting ${format.toUpperCase()} save archive...`);
    try {
      const res = await window.lightLauncher.saveEditorExportFile(format);
      if (!res || res.canceled) return;
      if (!res.ok) throw new Error(res.error || 'Export failed');
      onNotify(`Exported edited save to ${res.savedPath}`, 'success', 'Export Complete');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Export Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRestoreOriginal = () => {
    setMoreMenuOpen(false);
    if (!activeSlotFile) return;
    setConfirmState({
      open: true,
      title: 'Revert Save Slot to Original?',
      message: `All edits made to ${activeSlot?.label || activeSlotFile} in this session will be discarded and restored to its original unmodified bytes.`,
      confirmLabel: 'Restore Original',
      danger: true,
      onConfirm: async () => {
        setConfirmState((c) => ({ ...c, open: false }));
        setBusyMessage('Restoring unmodified save bytes...');
        try {
          await saveEditorClient.restoreOriginal(activeSlotFile);
          resetPending();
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
    setConfirmState({
      open: true,
      title: 'Restore Automatic PC Backup?',
      message: `This will restore "${backup.name}" (${new Date(backup.createdAt).toLocaleString()}) back into your active GTA VI PC saves folder.`,
      confirmLabel: 'Restore Backup',
      danger: true,
      onConfirm: async () => {
        setConfirmState((c) => ({ ...c, open: false }));
        setBusyMessage(`Restoring backup ${backup.name}...`);
        try {
          await window.lightLauncher.restoreBackup(backup.zipPath);
          await window.lightLauncher.saveGarageLoadPc();
          resetPending();
          await refreshEngineState();
          await refreshBackups();
          onNotify(`Restored backup "${backup.name}" and reloaded PC saves.`, 'success', 'Backup Restored');
        } catch (err) {
          onNotify(err instanceof Error ? err.message : String(err), 'error', 'Backup Restore Failed');
        } finally {
          setBusyMessage(null);
        }
      }
    });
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

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
    if (f?.path) handleImportFile(f.path);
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
              <Upload size={32} style={{ color: 'var(--se-accent-light)' }} />
              <h3>Drop Save File to Import</h3>
              <p>Supports PC Port ZIP, Xbox container, PS5 save, or decrypted JSAV</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Clean Collapsible Navigation Rail */}
      <aside className={`se-rail ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="se-rail-brand">
          <SaveEditorMark size={26} />
          {!sidebarCollapsed && (
            <div className="se-rail-brand-text">
              <span className="se-rail-title">Save Editor</span>
              <span className="se-rail-sub">ASAV v2 Studio</span>
            </div>
          )}
          <button
            type="button"
            className="se-rail-collapse-btn"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {sidebarCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>

        <nav className="se-rail-nav" aria-label="Save Editor Sections">
          {STUDIO_NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const disabled = !state?.loaded && !item.alwaysEnabled;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                className={`se-rail-item ${active ? 'active' : ''}`}
                onClick={() => {
                  setMoreMenuOpen(false);
                  setSection(item.id);
                }}
                title={sidebarCollapsed ? item.label : undefined}
              >
                {active && (
                  <motion.span
                    layoutId="se-rail-indicator"
                    className="se-rail-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  />
                )}
                <Icon size={16} />
                {!sidebarCollapsed && <span className="se-rail-label">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="se-rail-footer">
          <div className="se-engine-chip" title={engineError || 'Headless save engine active'}>
            <span
              className={`se-status-dot ${
                engineStatus === 'ready' ? 'online' : engineStatus === 'error' ? 'error' : 'booting'
              }`}
            />
            {!sidebarCollapsed && (
              <span>
                {engineStatus === 'ready'
                  ? 'Engine Ready'
                  : engineStatus === 'error'
                    ? 'Engine Error'
                    : 'Starting...'}
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="se-main-column">
        {/* Clean Sticky Top Toolbar */}
        <header className="se-command-bar">
          <div className="se-command-left">
            {state?.loaded && slotOptions.length > 0 ? (
              <CustomSelect
                value={activeSlotFile}
                options={slotOptions}
                onChange={async (nextFile) => {
                  resetPending();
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
                style={{ width: 268 }}
              />
            ) : (
              <div className="se-command-empty-slot">
                <Sparkles size={14} style={{ color: 'var(--se-accent-light)' }} />
                <span>No save loaded</span>
              </div>
            )}

            {busyMessage && (
              <span className="se-inline-status">
                <Loader2 size={13} className="se-spin" />
                <span>{busyMessage}</span>
              </span>
            )}
          </div>

          <div className="se-command-actions">
            {state?.loaded && (
              <>
                <div className="se-undo-group">
                  <button
                    type="button"
                    className="se-icon-btn"
                    disabled={undoStack.length === 0 || !!busyMessage}
                    onClick={handleUndo}
                    title="Undo (Ctrl+Z)"
                    aria-label="Undo"
                  >
                    <Undo2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="se-icon-btn"
                    disabled={redoStack.length === 0 || !!busyMessage}
                    onClick={handleRedo}
                    title="Redo (Ctrl+Y)"
                    aria-label="Redo"
                  >
                    <Redo2 size={14} />
                  </button>
                </div>

                {pendingCount > 0 && (
                  <button
                    type="button"
                    className="se-pending-pill-btn"
                    onClick={() => setReviewOpen(true)}
                    title="Review pending edits"
                  >
                    <span className="se-pending-dot" />
                    <span>{pendingCount} Pending</span>
                  </button>
                )}

                <button
                  type="button"
                  className="se-btn se-btn-primary se-btn-sm"
                  disabled={!!busyMessage}
                  onClick={handleApplyToPc}
                >
                  <Save size={14} /> Apply Changes
                </button>
              </>
            )}

            {!state?.loaded && (
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={!engineReady || !!busyMessage}
                onClick={handleLoadPcSave}
              >
                <HardDrive size={14} /> Load PC Save
              </button>
            )}

            {/* Compact More Actions Dropdown */}
            <div className="se-more-wrap" ref={moreMenuRef}>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => setMoreMenuOpen((o) => !o)}
                aria-label="More actions"
                title="Import, Export & Save Actions"
              >
                <MoreHorizontal size={15} />
              </button>
              <AnimatePresence>
                {moreMenuOpen && (
                  <motion.div
                    className="se-more-menu"
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                  >
                    <button type="button" onClick={handleLoadPcSave} disabled={!engineReady || !!busyMessage}>
                      <HardDrive size={14} /> Reload PC Save
                    </button>
                    <button type="button" onClick={() => handleImportFile()} disabled={!engineReady || !!busyMessage}>
                      <FolderOpen size={14} /> Import Save / ZIP...
                    </button>
                    {state?.loaded && (
                      <>
                        <div className="se-more-divider" />
                        <button type="button" onClick={() => handleExportFormat('pcport')}>
                          <Download size={14} /> Export PC Port (.zip)
                        </button>
                        <button type="button" onClick={() => handleExportFormat('xbox')}>
                          <Download size={14} /> Export Xbox Series (.zip)
                        </button>
                        <button type="button" onClick={() => handleExportFormat('ps5-file')}>
                          <Download size={14} /> Export PS5 Save (.zip)
                        </button>
                        <div className="se-more-divider" />
                        <button
                          type="button"
                          className="danger"
                          disabled={!activeSlot || activeSlot.changes.length === 0}
                          onClick={handleRestoreOriginal}
                        >
                          <RotateCcw size={14} /> Revert Slot to Original
                        </button>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <div className={`se-content-scroll ${pendingCount > 0 ? 'has-pending-bar' : ''}`}>
          {section === 'runtimes' ? (
            <div className="se-page-inner">
              <RuntimesPanel onNotify={onNotify} onRefreshLauncher={onRefreshLauncher} />
            </div>
          ) : engineStatus === 'error' ? (
            <div className="se-state-hero">
              <AlertTriangle size={38} style={{ color: '#f87171' }} />
              <h2>Save Engine Unavailable</h2>
              <p>{engineError || 'The headless save editing engine failed to initialize.'}</p>
              <button type="button" className="se-btn se-btn-primary" onClick={() => window.location.reload()}>
                <RefreshCw size={15} /> Retry Engine Startup
              </button>
            </div>
          ) : engineStatus === 'booting' ? (
            <div className="se-state-hero">
              <Loader2 size={34} className="se-spin" style={{ color: 'var(--se-accent-light)' }} />
              <h2>Initializing Save Editor</h2>
              <p>Starting binary parser &amp; ASAV v2 verification engine...</p>
            </div>
          ) : !state?.loaded ? (
            <div className="se-welcome-stage">
              <div className="se-welcome-glow" />
              <SaveEditorMark size={56} />
              <h1 className="se-welcome-title">Save Editor Studio</h1>
              <p className="se-welcome-desc">
                Edit GTA VI PC Port, Xbox, and PS5 saves with binary-preserving ASAV v2 signing, automatic backups,
                full Undo/Redo, and integrated Darner &amp; LarpCity runtime management.
              </p>
              <div className="se-welcome-cta">
                <button type="button" className="se-btn se-btn-primary se-btn-lg" onClick={handleLoadPcSave}>
                  <HardDrive size={16} /> Load GTA VI PC Save
                </button>
                <button type="button" className="se-btn se-btn-ghost se-btn-lg" onClick={() => handleImportFile()}>
                  <FolderOpen size={16} /> Import Save Archive
                </button>
                <button type="button" className="se-btn se-btn-ghost se-btn-lg" onClick={() => setSection('runtimes')}>
                  <Cpu size={16} /> Manage Runtimes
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
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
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
                    onUpdatePending={updatePending}
                    onImportFile={() => handleImportFile()}
                    onExportTarget={(t) => handleExportFormat(t)}
                    onRestoreBackup={handleRestoreBackup}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'finances' && activeSlot && (
                  <FinancesPanel slot={activeSlot} pending={pending} onUpdatePending={updatePending} />
                )}
                {section === 'world' && (
                  <WorldPanel
                    world={world}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'arsenal' && (
                  <ArsenalPanel
                    detail={detail}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'garage' && (
                  <GaragePanel
                    garage={garage}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onOpenContextMenu={(x, y, menuItems) => setContextMenu({ x, y, items: menuItems })}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'wardrobe' && (
                  <WardrobePanel
                    items={items}
                    catalog={itemCatalog}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'completion' && (
                  <CompletionPanel
                    completion={completion}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'trophies' && (
                  <TrophiesPanel
                    trophies={trophies}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
                {section === 'inspector' && (
                  <RawInspectorPanel
                    slotFile={activeSlotFile}
                    sections={rawSections}
                    pending={pending}
                    onUpdatePending={updatePending}
                    onNotify={(m, t) => onNotify(m, t)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* Compact Non-Overlapping Sticky Bottom Bar */}
        <AnimatePresence>
          {pendingCount > 0 && section !== 'runtimes' && (
            <div className="se-pending-anchor">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="se-pending-bar"
              >
                <div className="se-pending-left">
                  <span className="se-pending-badge">{pendingCount}</span>
                  <div>
                    <div className="se-pending-title">
                      {pendingCount} Unsaved Change{pendingCount === 1 ? '' : 's'}
                    </div>
                    <div className="se-pending-sub">
                      {activeSlot?.label || activeSlotFile} · Ready to commit &amp; sign
                    </div>
                  </div>
                </div>
                <div className="se-pending-actions">
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => setReviewOpen(true)}
                  >
                    <Eye size={13} /> Review
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    disabled={!!busyMessage}
                    onClick={resetPending}
                  >
                    <X size={13} /> Discard
                  </button>
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    disabled={!!busyMessage}
                    onClick={handleCommitPending}
                  >
                    <CheckCircle2 size={13} /> Commit Edits
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* Review Pending Changes Diff Modal */}
      <AnimatePresence>
        {reviewOpen && (
          <motion.div
            className="se-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReviewOpen(false)}
          >
            <motion.div
              className="se-modal se-modal-wide"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="se-modal-head">
                <div>
                  <h3>Review Pending Changes ({pendingCount})</h3>
                  <span className="se-muted">
                    Inspect modified fields before committing to {activeSlot?.label || activeSlotFile}
                  </span>
                </div>
                <button type="button" className="se-icon-btn" onClick={() => setReviewOpen(false)}>
                  <X size={16} />
                </button>
              </div>

              <div className="se-diff-list">
                {pendingDiffs.length === 0 ? (
                  <div className="se-empty-inline">
                    <span>{pendingCount} staged modification(s) ready to commit.</span>
                  </div>
                ) : (
                  pendingDiffs.map((entry) => (
                    <div key={entry.id} className="se-diff-row">
                      <div className="se-diff-meta">
                        <PillBadge tone="muted">{entry.category}</PillBadge>
                        <strong>{entry.label}</strong>
                      </div>
                      <div className="se-diff-vals">
                        <span className="se-diff-from">{entry.from}</span>
                        <span className="se-diff-arrow">→</span>
                        <span className="se-diff-to">{entry.to}</span>
                        <button
                          type="button"
                          className="se-icon-btn"
                          title="Revert this change"
                          onClick={() => updatePending(entry.revert)}
                        >
                          <RotateCcw size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="se-modal-foot">
                <button type="button" className="se-btn se-btn-ghost" onClick={resetPending}>
                  Discard All
                </button>
                <button type="button" className="se-btn se-btn-ghost" onClick={handleCommitPending}>
                  <CheckCircle2 size={14} /> Commit to Buffer
                </button>
                <button type="button" className="se-btn se-btn-primary" onClick={handleApplyToPc}>
                  <Save size={14} /> Commit &amp; Apply to PC
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
