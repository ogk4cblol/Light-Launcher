import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Eye,
  FolderOpen,
  FolderSearch,
  Gamepad2,
  HardDrive,
  History,
  LayoutDashboard,
  Loader2,
  Monitor,
  MoreHorizontal,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shirt,
  Sparkles,
  Target,
  Trophy,
  Undo2,
  Upload,
  X
} from 'lucide-react';
import {
  DiscoveredSaveSlot,
  SaveBackupEntry,
  SavePlatformId,
  SaveSourceInfo
} from '../../../electron/services/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, ContextMenuItem } from '../ui/ContextMenu';
import { CustomSelect } from '../ui/CustomSelect';
import { PillBadge, SaveEditorMark } from '../ui/StudioPrimitives';
import { ArsenalPanel } from './panels/ArsenalPanel';
import { BackupsToolsPanel } from './panels/BackupsToolsPanel';
import { CompletionPanel } from './panels/CompletionPanel';
import { ConsolePlatformTab, ConsoleTransferPanel } from './panels/ConsoleTransferPanel';
import { FinancesPanel } from './panels/FinancesPanel';
import { GaragePanel } from './panels/GaragePanel';
import { OverviewPanel } from './panels/OverviewPanel';
import { RawInspectorPanel } from './panels/RawInspectorPanel';
import { TrophiesPanel } from './panels/TrophiesPanel';
import { MissionsData, MissionsPanel } from './panels/MissionsPanel';
import { WardrobePanel } from './panels/WardrobePanel';
import { WorldPanel } from './panels/WorldPanel';
import { saveEditorClient } from './SaveEditorClient';
import { formatPlatformLabel, PlatformFilter, SaveSourceBrowser } from './SaveSourceBrowser';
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
  keywords: string;
  icon: React.FC<{ size?: number }>;
  alwaysEnabled?: boolean;
}

const STUDIO_NAV: NavDef[] = [
  { id: 'saves', label: 'My Saves', short: 'Saves', keywords: 'my saves browser load switch slot mission pc xbox ps5 import duplicate delete', icon: HardDrive, alwaysEnabled: true },
  { id: 'overview', label: 'Overview', short: 'Home', keywords: 'overview summary mission character presets', icon: LayoutDashboard },
  { id: 'finances', label: 'Money & Stats', short: 'Money', keywords: 'money cash bank savings stash lucia jason stats', icon: DollarSign },
  { id: 'world', label: 'Player & World', short: 'Player', keywords: 'player weather time wanted health armor map stats teleport character', icon: Compass },
  { id: 'arsenal', label: 'Weapons & Inventory', short: 'Guns', keywords: 'weapons guns ammo attachments loadouts inventory', icon: Crosshair },
  { id: 'garage', label: 'Vehicles', short: 'Cars', keywords: 'vehicles cars bikes impound upgrades paint garage safehouses', icon: Car },
  { id: 'wardrobe', label: 'Wardrobe & Style', short: 'Style', keywords: 'clothes outfits items accessories hair', icon: Shirt },
  { id: 'completion', label: 'Story Progress', short: '100%', keywords: 'story progress collectibles checklist stunts gyms challenges', icon: Target },
  { id: 'missions', label: 'Missions', short: 'Story', keywords: 'missions story chapter progress', icon: Target },
  { id: 'trophies', label: 'Trophies', short: 'Trophies', keywords: 'achievements platinum awards trophies', icon: Trophy },
  { id: 'console', label: 'Xbox & PS5 Sync', short: 'Sync', keywords: 'xbox live cloud ps5 playstation garlicsaves sign in pair transfer conversion upload', icon: Gamepad2, alwaysEnabled: true },
  { id: 'backups', label: 'Backups & Recovery', short: 'Backups', keywords: 'restore snapshot backup recovery compatibility', icon: History, alwaysEnabled: true },
  { id: 'inspector', label: 'Advanced Inspector', short: 'Raw', keywords: 'json hex binary sections advanced raw', icon: Code2 }
];

interface LoadedSaveContext {
  sourceId: string;
  sourceLabel: string;
  runtimeLabel: string;
  buildLabel?: string;
  saveRoot?: string;
  platform: SavePlatformId;
  platformLabel: string;
  compatibilityNote: string;
  canDirectApply: boolean;
}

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

function formatLoadedSaveMessage(
  res: Record<string, unknown> | null | undefined,
  st: EngineState | null,
  sourceLabel?: string
): string {
  const opened = res?.opened && typeof res.opened === 'object' ? (res.opened as Record<string, unknown>) : null;
  const slotId =
    cleanSlotIdentifier(res?.loadedSlot) ||
    cleanSlotIdentifier(opened?.slot) ||
    cleanSlotIdentifier(st?.slots?.[0]?.inner) ||
    cleanSlotIdentifier(st?.slots?.[0]?.label);
  const title = cleanSlotIdentifier(res?.title) || cleanSlotIdentifier(opened?.title);
  const prefix = sourceLabel ? `${sourceLabel} save` : 'Save';

  if (slotId && title && !slotId.toLowerCase().includes(title.toLowerCase())) {
    return `Loaded ${prefix} ${slotId} (${title}) successfully.`;
  }
  if (slotId) {
    return `Loaded ${prefix} ${slotId} successfully.`;
  }
  return `${prefix} loaded successfully.`;
}

function sourceDisplayLabel(src: SaveSourceInfo | null | undefined): string {
  if (!src) return 'Select Save Source';
  return src.buildLabel ? `${src.runtimeLabel} (${src.buildLabel})` : src.runtimeLabel;
}

function toImportPlatform(p: SavePlatformId | undefined): 'pcport' | 'xbox' | 'ps5' | undefined {
  if (p === 'pcport' || p === 'xbox' || p === 'ps5') return p;
  return undefined;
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

  if (pending.world.news) {
    list.push({
      id: 'world:news',
      category: 'World',
      label: 'Phone news',
      from: 'Unread articles',
      to: 'Marked read',
      revert: (prev) => {
        const w = { ...prev.world };
        delete w.news;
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

  for (const who of ['lucia', 'jason'] as const) {
    for (const id of pending.outfits?.[who]?.add || []) {
      list.push({
        id: `outfit-add:${who}:${id}`,
        category: 'Wardrobe',
        label: `Add Saved Outfit (${who === 'lucia' ? 'Lucia' : 'Jason'} · ${id})`,
        from: 'Not saved',
        to: 'Added to outfit slot',
        revert: (prev) => ({
          ...prev,
          outfits: {
            ...prev.outfits,
            [who]: { ...prev.outfits[who], add: prev.outfits[who].add.filter((x) => x !== id) }
          }
        })
      });
    }
  }

  for (const [who, slots] of Object.entries(pending.barber || {})) {
    for (const [slotKey, val] of Object.entries(slots)) {
      list.push({
        id: `barber:${who}:${slotKey}`,
        category: 'Barber',
        label: `${who === 'lucia' ? 'Lucia' : 'Jason'} · ${slotKey}`,
        from: 'Current look',
        to: String(val),
        revert: (prev) => {
          const nextChar = { ...(prev.barber[who] || {}) };
          delete nextChar[slotKey];
          return { ...prev, barber: { ...prev.barber, [who]: nextChar } };
        }
      });
    }
  }

  for (const [idx, it] of (pending.itemsAdd || []).entries()) {
    list.push({
      id: `item-add:${idx}`,
      category: 'Wardrobe',
      label: `Add Item (${it.owner === 'lucia' ? 'Lucia' : 'Jason'} · 0x${it.item})`,
      from: 'Not owned',
      to: 'Owned',
      revert: (prev) => ({ ...prev, itemsAdd: prev.itemsAdd.filter((_, i) => i !== idx) })
    });
  }

  for (const [idx, tat] of (pending.tattoosAdd || []).entries()) {
    list.push({
      id: `tat-add:${idx}`,
      category: 'Tattoos',
      label: `Add Tattoo (${tat.owner === 'lucia' ? 'Lucia' : 'Jason'} · 0x${tat.item})`,
      from: 'Not applied',
      to: 'Applied',
      revert: (prev) => ({ ...prev, tattoosAdd: prev.tattoosAdd.filter((_, i) => i !== idx) })
    });
  }

  for (const [idx, tat] of (pending.tattoosRemove || []).entries()) {
    list.push({
      id: `tat-rem:${idx}`,
      category: 'Tattoos',
      label: `Remove Tattoo (${tat.owner === 'lucia' ? 'Lucia' : 'Jason'} · 0x${tat.item})`,
      from: 'Applied',
      to: 'Removed',
      revert: (prev) => ({ ...prev, tattoosRemove: prev.tattoosRemove.filter((_, i) => i !== idx) })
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
    return 'saves';
  });

  const [navSearch, setNavSearch] = useState('');
  const [consoleTab, setConsoleTab] = useState<ConsolePlatformTab>('xbox');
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

  // Multi-runtime & multi-platform save source discovery
  const [sources, setSources] = useState<SaveSourceInfo[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [loadedContext, setLoadedContext] = useState<LoadedSaveContext | null>(null);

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
  const [missions, setMissions] = useState<MissionsData | null>(null);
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

  const selectedSource = useMemo(
    () => sources.find((s) => s.id === selectedSourceId) || sources[0] || null,
    [sources, selectedSourceId]
  );

  const refreshBackups = useCallback(async () => {
    try {
      const res = await window.lightLauncher.listSaves();
      setPcBackupList(res?.backups || []);
    } catch {
      // non-fatal
    }
  }, []);

  const refreshSources = useCallback(async () => {
    setSourcesLoading(true);
    try {
      const res = (await window.lightLauncher.saveEditorDiscoverSources()) as {
        sources?: SaveSourceInfo[];
        selectedSourceId?: string;
        platformFilter?: PlatformFilter;
      };
      const found: SaveSourceInfo[] = res?.sources || [];
      setSources(found);
      if (res?.platformFilter) {
        setPlatformFilter(res.platformFilter);
      }
      setSelectedSourceId((prev) => {
        if (prev && found.some((s) => s.id === prev)) return prev;
        if (res?.selectedSourceId && found.some((s) => s.id === res.selectedSourceId)) return res.selectedSourceId;
        const anyWithSaves = found.find((s) => s.slots.some((sl) => sl.editable));
        if (anyWithSaves) return anyWithSaves.id;
        return found[0]?.id || '';
      });
      return found;
    } catch {
      return [] as SaveSourceInfo[];
    } finally {
      setSourcesLoading(false);
    }
  }, []);

  const clearSlotCaches = useCallback(() => {
    setDetail(null);
    setWorld(null);
    setGarage(null);
    setItems(null);
    setCompletion(null);
    setTrophies(null);
    setMissions(null);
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

  const handleSelectSourceId = useCallback((sourceId: string) => {
    setSelectedSourceId(sourceId);
    window.lightLauncher.updateSettings({ saveEditorSourceId: sourceId }).catch(() => {});
  }, []);

  const handleSelectPlatformFilter = useCallback((filter: PlatformFilter) => {
    setPlatformFilter(filter);
    window.lightLauncher.updateSettings({ saveEditorPlatformFilter: filter }).catch(() => {});
  }, []);

  const handleLoadDiscoveredSlot = useCallback(
    async (source: SaveSourceInfo, slot: DiscoveredSaveSlot) => {
      if (!slot.editable) {
        onNotify(slot.compatibilityNote || 'This save format is not supported for editing.', 'warning', 'Unsupported Format');
        return;
      }
      setSourceModalOpen(false);
      setMoreMenuOpen(false);
      handleSelectSourceId(source.id);
      const srcLabel = sourceDisplayLabel(source);
      const platLabel = formatPlatformLabel(slot.platform);
      setBusyMessage(`Loading ${slot.displayName} from ${srcLabel}...`);
      try {
        if (source.directApplySupported && slot.platform === 'pcport' && slot.slot.startsWith('SARC')) {
          const res = await window.lightLauncher.saveGarageLoadPc({
            slot: slot.slot,
            saveRoot: source.saveRoot,
            runtimeLabel: source.runtimeLabel
          });
          resetPending();
          const st = await refreshEngineState();
          await refreshBackups();
          setLoadedContext({
            sourceId: source.id,
            sourceLabel: srcLabel,
            runtimeLabel: source.runtimeLabel,
            buildLabel: source.buildLabel,
            saveRoot: source.saveRoot,
            platform: slot.platform,
            platformLabel: platLabel,
            compatibilityNote: slot.compatibilityNote,
            canDirectApply: true
          });
          setSection('overview');
          onNotify(formatLoadedSaveMessage(res, st, srcLabel), 'success', 'Save Loaded');
        } else {
          // Load file via Save Editor binary importer (Xbox, PS5, JSAV, ZIP, or custom file)
          const res = await window.lightLauncher.saveEditorImportFile(slot.filePath, toImportPlatform(slot.platform));
          if (!res || res.canceled) return;
          if (!res.ok) throw new Error(res.error || 'Import failed');
          resetPending();
          await refreshEngineState();
          setLoadedContext({
            sourceId: source.id,
            sourceLabel: srcLabel,
            runtimeLabel: source.runtimeLabel,
            buildLabel: source.buildLabel,
            saveRoot: source.saveRoot,
            platform: res.platform || slot.platform,
            platformLabel: res.platformLabel || platLabel,
            compatibilityNote: res.compatibilityNote || slot.compatibilityNote,
            canDirectApply: false
          });
          setSection('overview');
          onNotify(`Loaded ${slot.displayName} (${res.platformLabel || platLabel}).`, 'success', 'Save Loaded');
        }
      } catch (err) {
        onNotify(err instanceof Error ? err.message : String(err), 'error', 'Failed to Load Save');
      } finally {
        setBusyMessage(null);
      }
    },
    [handleSelectSourceId, onNotify, refreshBackups, refreshEngineState, resetPending]
  );

  // Boot headless Python save engine on first mount, discover all sources, and auto-load preferred PC save if present
  useEffect(() => {
    let alive = true;
    (async () => {
      setEngineStatus('booting');
      try {
        await window.lightLauncher.saveGarageStart();
        if (!alive) return;
        setEngineReady(true);
        setEngineStatus('ready');
        const [foundSources] = await Promise.all([refreshSources(), refreshBackups()]);
        if (!alive) return;

        const st = await saveEditorClient.getState();
        if (!alive) return;
        if (st.loaded && st.slots.length > 0) {
          setState(st);
          setActiveSlotFile(st.slots[0].file);
          await loadSlotCore(st.slots[0].file, st.slots[0]);
          const firstPc =
            foundSources.find((s) => s.directApplySupported && s.slots.some((sl) => sl.editable)) || foundSources[0];
          if (firstPc) {
            setLoadedContext({
              sourceId: firstPc.id,
              sourceLabel: sourceDisplayLabel(firstPc),
              runtimeLabel: firstPc.runtimeLabel,
              buildLabel: firstPc.buildLabel,
              saveRoot: firstPc.saveRoot,
              platform: 'pcport',
              platformLabel: 'PC Port (ASAV v2)',
              compatibilityNote: 'Direct apply supported with automatic backup',
              canDirectApply: firstPc.directApplySupported
            });
          }
        } else {
          // Auto-load the first editable PC save from the preferred/detected runtime if one exists
          const preferred = foundSources.find(
            (s) => s.directApplySupported && s.slots.some((sl) => sl.editable && sl.platform === 'pcport')
          );
          const firstSlot = preferred?.slots.find((sl) => sl.editable && sl.platform === 'pcport');
          if (alive && preferred && firstSlot) {
            const prefLabel = sourceDisplayLabel(preferred);
            setBusyMessage(`Loading detected save from ${prefLabel}...`);
            try {
              const loadRes = await window.lightLauncher.saveGarageLoadPc({
                slot: firstSlot.slot,
                saveRoot: preferred.saveRoot,
                runtimeLabel: preferred.runtimeLabel
              });
              if (!alive) return;
              const nextSt = await refreshEngineState();
              setSelectedSourceId(preferred.id);
              setLoadedContext({
                sourceId: preferred.id,
                sourceLabel: prefLabel,
                runtimeLabel: preferred.runtimeLabel,
                buildLabel: preferred.buildLabel,
                saveRoot: preferred.saveRoot,
                platform: firstSlot.platform,
                platformLabel: formatPlatformLabel(firstSlot.platform),
                compatibilityNote: firstSlot.compatibilityNote,
                canDirectApply: true
              });
              onNotify(formatLoadedSaveMessage(loadRes, nextSt, prefLabel), 'success', 'Save Loaded');
            } catch {
              // Stay cleanly on source browser if auto-load fails
            } finally {
              if (alive) setBusyMessage(null);
            }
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
        } else if (section === 'missions' && !missions) {
          const m = await saveEditorClient.getMissions(activeSlotFile);
          if (alive) setMissions(m);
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
  }, [engineReady, activeSlotFile, section, garage, items, completion, trophies, missions, rawSections.length, onNotify]);

  // Actions
  const handlePickCustomDir = async () => {
    setMoreMenuOpen(false);
    try {
      const res = await window.lightLauncher.saveEditorPickSaveDir();
      if (!res || res.canceled) return;
      const found = await refreshSources();
      const customSrc = found.find((s) => s.id === res.sourceId || s.runtime === 'custom');
      if (customSrc) {
        handleSelectSourceId(customSrc.id);
      }
      onRefreshLauncher?.();
      onNotify(`Save directory set to ${res.dir}`, 'success', 'Custom Save Directory');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleReloadActiveSource = async () => {
    setMoreMenuOpen(false);
    const targetSrc = sources.find((s) => s.id === loadedContext?.sourceId) || selectedSource;
    const firstEditable = targetSrc?.slots.find((s) => s.editable);
    if (targetSrc && firstEditable) {
      await handleLoadDiscoveredSlot(targetSrc, firstEditable);
      return;
    }
    setBusyMessage('Loading active PC save profile...');
    try {
      const res = await window.lightLauncher.saveGarageLoadPc({
        saveRoot: loadedContext?.saveRoot || selectedSource?.saveRoot,
        runtimeLabel: loadedContext?.runtimeLabel || selectedSource?.runtimeLabel
      });
      resetPending();
      const st = await refreshEngineState();
      await refreshBackups();
      onNotify(formatLoadedSaveMessage(res, st, loadedContext?.sourceLabel), 'success', 'Save Reloaded');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Reload Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportFile = async (filePath?: string, preferredPlatform?: SavePlatformId) => {
    setMoreMenuOpen(false);
    setSourceModalOpen(false);
    setBusyMessage('Analyzing & importing save file...');
    try {
      const res = await window.lightLauncher.saveEditorImportFile(filePath, toImportPlatform(preferredPlatform));
      if (!res || res.canceled) return;
      if (!res.ok) throw new Error(res.error || 'Import failed');
      resetPending();
      await refreshEngineState();
      const label = cleanSlotIdentifier(res.name) || cleanSlotIdentifier(res.slot) || 'Imported save';
      setLoadedContext({
        sourceId: 'manual-import',
        sourceLabel: label,
        runtimeLabel: 'Imported File',
        platform: res.platform || preferredPlatform || 'unknown',
        platformLabel: res.platformLabel || 'Imported Save',
        compatibilityNote: res.compatibilityNote || 'Edit and export to your target platform',
        canDirectApply: false
      });
      onNotify(
        `Imported ${label} (${res.platformLabel || 'Detected Format'}).`,
        'success',
        'Save Imported'
      );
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
      const res = await saveEditorClient.commitPatch(activeSlotFile, payload, state?.selectionId);
      resetPending();
      await refreshEngineState(activeSlotFile);
      const changedCount = res.changes?.length || pendingCount;
      onNotify(
        loadedContext?.canDirectApply
          ? `Committed ${changedCount} verified change(s) to ${activeSlot?.label || activeSlotFile}. Click "Apply Changes" to write to ${loadedContext.sourceLabel}.`
          : `Committed ${changedCount} verified change(s). Use "Export Save" to save the updated archive for your platform.`,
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

  const handleExportFormat = async (format: 'pcport' | 'xbox' | 'ps5-file' | 'ps5-container') => {
    setMoreMenuOpen(false);
    if (pendingCount > 0) {
      const ok = await handleCommitPending();
      if (!ok) return;
    }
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

  const handleApplyToPc = async () => {
    setMoreMenuOpen(false);
    if (loadedContext && !loadedContext.canDirectApply) {
      // External console save (Xbox/PS5/JSAV) -> export to matching format instead of overwriting PC runtime
      const targetFmt: 'pcport' | 'xbox' | 'ps5-file' =
        loadedContext.platform === 'xbox'
          ? 'xbox'
          : loadedContext.platform === 'ps5'
            ? 'ps5-file'
            : 'pcport';
      await handleExportFormat(targetFmt);
      return;
    }

    if (pendingCount > 0) {
      const ok = await handleCommitPending();
      if (!ok) return;
    }
    const targetRoot = loadedContext?.saveRoot || selectedSource?.saveRoot;
    const targetLabel = loadedContext?.sourceLabel || sourceDisplayLabel(selectedSource);
    setBusyMessage(`Creating automatic backup & writing edited save to ${targetLabel}...`);
    try {
      const res = await window.lightLauncher.saveGarageApplyPc({
        saveRoot: targetRoot,
        runtimeLabel: loadedContext?.runtimeLabel || selectedSource?.runtimeLabel
      });
      await refreshBackups();
      await refreshSources();
      const slotText = cleanSlotIdentifier(res.appliedSlot);
      onNotify(
        `Applied ${res.filesWritten} edited file(s) to ${targetLabel}${slotText ? ` (${slotText})` : ''}. Automatic backup saved as ${res.backupName}.`,
        'success',
        'Changes Applied'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Apply Failed');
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
          await saveEditorClient.restoreOriginal(activeSlotFile, state?.selectionId);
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
          await window.lightLauncher.saveGarageLoadPc({
            saveRoot: loadedContext?.saveRoot,
            runtimeLabel: loadedContext?.runtimeLabel
          });
          resetPending();
          await refreshEngineState();
          await refreshBackups();
          onNotify(`Restored backup "${backup.name}" and reloaded saves.`, 'success', 'Backup Restored');
        } catch (err) {
          onNotify(err instanceof Error ? err.message : String(err), 'error', 'Backup Restore Failed');
        } finally {
          setBusyMessage(null);
        }
      }
    });
  };

  const handleDuplicateSlot = async (source: SaveSourceInfo, slot: DiscoveredSaveSlot) => {
    if (!slot.filePath) return;
    setBusyMessage('Duplicating save...');
    try {
      const res = await window.lightLauncher.saveEditorDuplicateSlot({
        slotPath: slot.filePath,
        containerDir: slot.containerDir
      });
      await refreshSources();
      onNotify(
        `Created copy in ${res.newSlot} (${slot.missionName || slot.displayName})`,
        'success',
        'Save Duplicated'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Duplicate Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDeleteSlot = async (source: SaveSourceInfo, slot: DiscoveredSaveSlot) => {
    if (!slot.filePath) return;
    setBusyMessage('Backing up & deleting save...');
    try {
      await window.lightLauncher.saveEditorDeleteSlot({
        slotPath: slot.filePath,
        containerDir: slot.containerDir,
        slotLabel: `${source.runtimeLabel} - ${slot.displayName}`
      });
      await refreshSources();
      window.lightLauncher
        .listSaves()
        .then((res) => setPcBackupList(res.backups || []))
        .catch(() => {});
      onNotify(
        `Deleted "${slot.displayName}". An automatic backup was saved in Backups & Recovery.`,
        'success',
        'Save Deleted'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err), 'error', 'Delete Failed');
    } finally {
      setBusyMessage(null);
    }
  };

  const slotOptions = useMemo(
    () =>
      (state?.slots || []).map((s) => {
        const rawMission = String(s.mission || 'Free Roam').replace(/^\(autosave\)\s*/i, '').trim() || 'Free Roam';
        const pctPart = s.pct !== undefined && s.pct !== null && String(s.pct) !== '' ? ` (${s.pct}%)` : '';
        const readable = `${rawMission}${pctPart}`;
        return {
          value: s.file,
          label: readable,
          description: s.autosave ? `Autosave · ${s.inner || s.file}` : s.inner || s.file,
          badge: s.changes.length > 0 ? `${s.changes.length} edited` : s.autosave ? 'Auto' : undefined
        };
      }),
    [state?.slots]
  );

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
    if (f?.path) handleImportFile(f.path);
  };

  const activeDirToOpen = loadedContext?.saveRoot || selectedSource?.saveRoot || '';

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
              <p>Supports PC Port ASAV/ZIP, Xbox Series container, PlayStation 5 chives.dat/Slayer, or decrypted JSAV</p>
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
              <span className="se-rail-sub">Light Launcher</span>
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

        {!sidebarCollapsed && (
          <div className="se-rail-search">
            <Search size={13} className="se-rail-search-ico" />
            <input
              type="text"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Filter sections..."
              aria-label="Filter Save Editor sections"
            />
            {navSearch && (
              <button type="button" className="se-rail-search-clear" onClick={() => setNavSearch('')} aria-label="Clear filter">
                <X size={11} />
              </button>
            )}
          </div>
        )}

        <nav className="se-rail-nav" aria-label="Save Editor Sections">
          {STUDIO_NAV.filter((item) => {
            const q = navSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              item.label.toLowerCase().includes(q) ||
              item.short.toLowerCase().includes(q) ||
              item.keywords.includes(q)
            );
          }).map((item) => {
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
            {/* Platform switcher stays available outside My Saves, where the browser already filters platforms. */}
            {section !== 'saves' && (
            <div className="se-plat-switcher" role="group" aria-label="Save Editor Platform">
              {(
                [
                  { id: 'pc', label: 'PC', icon: Monitor, filter: 'pcport' as PlatformFilter },
                  { id: 'xbox', label: 'Xbox', icon: Gamepad2, filter: 'xbox' as PlatformFilter },
                  { id: 'ps5', label: 'PS5', icon: Gamepad2, filter: 'ps5' as PlatformFilter }
                ] as const
              ).map((p) => {
                const PIcon = p.icon;
                const activePlat = loadedContext?.platform;
                const isActive =
                  section === 'console'
                    ? p.id === consoleTab
                    : p.id === 'pc'
                      ? !activePlat || activePlat === 'pcport' || activePlat === 'jsav'
                      : activePlat === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`se-plat-tab ${isActive ? 'active' : ''}`}
                    disabled={!engineReady || !!busyMessage}
                    onClick={() => {
                      if (p.id === 'xbox' || p.id === 'ps5') {
                        setConsoleTab(p.id);
                        setSection('console');
                        saveEditorClient.getState().then(setState).catch(() => {});
                      } else {
                        handleSelectPlatformFilter('pcport');
                        refreshSources();
                        setSection('saves');
                      }
                    }}
                    title={
                      p.id === 'pc'
                        ? 'Browse PC Port (LarpCity & Darner) saves'
                        : `Sign in, pull saves from ${p.label}, and send edited saves back`
                    }
                  >
                    <PIcon size={12} />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
            )}

            <button
              type="button"
              className="se-source-pill-btn"
              disabled={!engineReady || !!busyMessage}
              onClick={() => {
                refreshSources();
                setSourceModalOpen(true);
              }}
              title={
                loadedContext
                  ? `${loadedContext.sourceLabel} · ${loadedContext.platformLabel}${loadedContext.saveRoot ? `\n${loadedContext.saveRoot}` : ''}`
                  : 'Browse all detected LarpCity, Darner, PC, Xbox, PS5 & custom save sources'
              }
            >
              <HardDrive size={13} />
              <span className="se-source-pill-name">
                {loadedContext ? loadedContext.sourceLabel : sourceDisplayLabel(selectedSource)}
              </span>
              {loadedContext && section !== 'saves' && <span className="se-source-pill-plat">{loadedContext.platformLabel}</span>}
            </button>

            {section !== 'saves' && state?.loaded && slotOptions.length > 0 ? (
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
                style={{ width: 224 }}
              />
            ) : section !== 'saves' ? (
              <div className="se-command-empty-slot">
                <Sparkles size={14} style={{ color: 'var(--se-accent-light)' }} />
                <span>Select a save source below</span>
              </div>
            ) : null}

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
                  onClick={async () => {
                    if (state?.xboxCloudSession) {
                      if (pendingCount > 0) await handleCommitPending();
                      setConsoleTab('xbox');
                      setSection('console');
                      return;
                    }
                    if (state?.console && !state?.localEdit && state?.hasSession) {
                      if (pendingCount > 0) await handleCommitPending();
                      setConsoleTab('ps5');
                      setSection('console');
                      return;
                    }
                    handleApplyToPc();
                  }}
                  title={
                    state?.xboxCloudSession
                      ? 'Commit edits and send back to Xbox Live Cloud'
                      : state?.console && !state?.localEdit && state?.hasSession
                        ? 'Commit edits and send back to PlayStation 5'
                        : loadedContext?.canDirectApply
                          ? `Back up and write edited save directly to ${loadedContext.sourceLabel}`
                          : 'Export edited save archive for your selected platform'
                  }
                >
                  {state?.xboxCloudSession ? (
                    <>
                      <Upload size={14} /> Send to Xbox
                    </>
                  ) : state?.console && !state?.localEdit && state?.hasSession ? (
                    <>
                      <Upload size={14} /> Send to PS5
                    </>
                  ) : loadedContext && !loadedContext.canDirectApply ? (
                    <>
                      <Download size={14} /> Export Save
                    </>
                  ) : (
                    <>
                      <Save size={14} /> Apply Changes
                    </>
                  )}
                </button>
              </>
            )}

            {/* Compact More Actions Dropdown */}
            <div className="se-more-wrap" ref={moreMenuRef}>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => setMoreMenuOpen((o) => !o)}
                aria-label="More save actions"
                title="Sources, Import, Export & Save Actions"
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
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        refreshSources();
                        setSourceModalOpen(true);
                      }}
                    >
                      <HardDrive size={14} /> Browse Save Sources &amp; Platforms...
                    </button>
                    <button type="button" onClick={handleReloadActiveSource} disabled={!engineReady || !!busyMessage}>
                      <RefreshCw size={14} /> Reload Active Source
                    </button>
                    <button type="button" onClick={() => handleImportFile()} disabled={!engineReady || !!busyMessage}>
                      <Upload size={14} /> Import Save File (PC / Xbox / PS5)...
                    </button>
                    <button type="button" onClick={handlePickCustomDir} disabled={!!busyMessage}>
                      <FolderSearch size={14} /> Change Save Directory...
                    </button>
                    {activeDirToOpen && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          window.lightLauncher.openPath(activeDirToOpen).catch((e) => onNotify(String(e), 'error'));
                        }}
                      >
                        <FolderOpen size={14} /> Open Active Save Directory
                      </button>
                    )}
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
                          <Download size={14} /> Export PS5 File (.zip)
                        </button>
                        <button type="button" onClick={() => handleExportFormat('ps5-container')}>
                          <Download size={14} /> Export PS5 Container (.zip)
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
          {engineStatus === 'error' ? (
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
          ) : section === 'console' ? (
            <div className="se-page-inner">
              <ConsoleTransferPanel
                engineState={state}
                activeTab={consoleTab}
                onChangeTab={setConsoleTab}
                onRefreshState={async () => {
                  try {
                    const next = await saveEditorClient.getState();
                    setState(next);
                    return next;
                  } catch {
                    return null;
                  }
                }}
                onOpenEditorAfterLoad={async (plat, preferredSlot) => {
                  const next = await saveEditorClient.getState();
                  setState(next);
                  const chosen =
                    (preferredSlot
                      ? next.slots.find(
                          (sl) =>
                            sl.inner === preferredSlot ||
                            sl.file === preferredSlot ||
                            sl.file.includes(preferredSlot) ||
                            (sl as unknown as { xboxContainer?: string }).xboxContainer === preferredSlot
                        )
                      : undefined) || next.slots[0];
                  setLoadedContext({
                    sourceId: plat === 'xbox' ? 'xbox-cloud' : 'ps5-console',
                    sourceLabel: plat === 'xbox' ? 'Xbox Live Cloud' : `PS5 (${next.console?.name || next.console?.host || 'Console'})`,
                    runtimeLabel: plat === 'xbox' ? 'Xbox Series X|S' : 'PlayStation 5',
                    platform: plat,
                    platformLabel: plat === 'xbox' ? 'Xbox Cloud' : 'PS5 Data Transfer',
                    compatibilityNote:
                      plat === 'xbox'
                        ? 'Synced with Xbox Live Connected Storage — edits push back to Xbox Cloud.'
                        : 'Synced with PlayStation 5 Data Transfer — edits push back to your PS5.',
                    canDirectApply: false
                  });
                  if (chosen) {
                    setActiveSlotFile(chosen.file);
                    await loadSlotCore(chosen.file, chosen);
                    setSection('overview');
                  }
                }}
                onImportLocalFile={(plat) => handleImportFile(undefined, plat)}
                onNotify={onNotify}
              />
            </div>
          ) : section === 'backups' ? (
            <div className="se-page-inner">
              <BackupsToolsPanel
                backups={pcBackupList}
                activeSaveDir={activeDirToOpen}
                onRestoreBackup={handleRestoreBackup}
                onRefreshBackups={() => {
                  window.lightLauncher
                    .listSaves()
                    .then((res) => setPcBackupList(res.backups || []))
                    .catch(() => {});
                }}
                onNotify={onNotify}
              />
            </div>
          ) : section === 'saves' || !state?.loaded ? (
            <div className="se-page-inner se-welcome-browser">
              <SaveSourceBrowser
                sources={sources}
                selectedSourceId={selectedSourceId}
                platformFilter={platformFilter}
                loading={sourcesLoading}
                busy={!!busyMessage}
                onSelectSource={handleSelectSourceId}
                onSelectPlatformFilter={handleSelectPlatformFilter}
                onLoadDiscoveredSlot={handleLoadDiscoveredSlot}
                onDuplicateSlot={handleDuplicateSlot}
                onDeleteSlot={handleDeleteSlot}
                onImportExternal={(plat) => handleImportFile(undefined, plat)}
                onPickCustomDir={handlePickCustomDir}
                onRefreshSources={refreshSources}
                onOpenActiveDir={(dir) => window.lightLauncher.openPath(dir).catch((e) => onNotify(String(e), 'error'))}
                onOpenConsoleSync={(tab) => {
                  setConsoleTab(tab);
                  setSection('console');
                }}
              />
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
                {section === 'missions' && <MissionsPanel missions={missions} />}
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
          {pendingCount > 0 && (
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
                      {activeSlot?.label || activeSlotFile}
                      {loadedContext ? ` · ${loadedContext.sourceLabel}` : ''} · Ready to commit &amp; sign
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

      {/* Save Source & Platform Browser Modal (Portal-rendered above all panels) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {sourceModalOpen && (
              <motion.div
                className="se-modal-backdrop"
                style={{ zIndex: 9550 }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSourceModalOpen(false)}
              >
                <motion.div
                  className="se-modal se-modal-xl"
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="se-modal-head">
                    <div>
                      <h3>Save Sources &amp; Platforms</h3>
                      <span className="se-muted">
                        Select any detected LarpCity, Darner, or custom save directory, or import a PC Port, Xbox Series,
                        PlayStation 5, or JSAV save file.
                      </span>
                    </div>
                    <button type="button" className="se-icon-btn" onClick={() => setSourceModalOpen(false)}>
                      <X size={16} />
                    </button>
                  </div>
                  <div style={{ padding: '16px 20px', overflowY: 'auto', maxHeight: '72vh' }}>
                    <SaveSourceBrowser
                      sources={sources}
                      selectedSourceId={selectedSourceId}
                      platformFilter={platformFilter}
                      loading={sourcesLoading}
                      busy={!!busyMessage}
                      onSelectSource={handleSelectSourceId}
                      onSelectPlatformFilter={handleSelectPlatformFilter}
                      onLoadDiscoveredSlot={handleLoadDiscoveredSlot}
                      onDuplicateSlot={handleDuplicateSlot}
                      onDeleteSlot={handleDeleteSlot}
                      onImportExternal={(plat) => handleImportFile(undefined, plat)}
                      onPickCustomDir={handlePickCustomDir}
                      onRefreshSources={refreshSources}
                      onOpenActiveDir={(dir) => window.lightLauncher.openPath(dir).catch((e) => onNotify(String(e), 'error'))}
                      onOpenConsoleSync={(tab) => {
                        setSourceModalOpen(false);
                        setConsoleTab(tab);
                        setSection('console');
                      }}
                    />
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Review Pending Changes Diff Modal (Portal-rendered above all panels) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {reviewOpen && (
              <motion.div
                className="se-modal-backdrop"
                style={{ zIndex: 9560 }}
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
                      <Save size={14} /> {loadedContext?.canDirectApply ? 'Commit & Apply' : 'Commit & Export'}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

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
