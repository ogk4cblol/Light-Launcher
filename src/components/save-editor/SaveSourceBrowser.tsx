import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  HardDrive,
  Laptop,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react';
import {
  DiscoveredSaveSlot,
  SavePlatformId,
  SaveSourceInfo
} from '../../../electron/services/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export type PlatformFilter = 'all' | 'pcport' | 'xbox' | 'ps5';
type SortMode = 'date' | 'completion' | 'name' | 'slot';

interface SaveSourceBrowserProps {
  sources: SaveSourceInfo[];
  selectedSourceId: string;
  platformFilter: PlatformFilter;
  loading: boolean;
  busy: boolean;
  onSelectSource: (sourceId: string) => void;
  onSelectPlatformFilter: (filter: PlatformFilter) => void;
  onLoadDiscoveredSlot: (source: SaveSourceInfo, slot: DiscoveredSaveSlot) => void;
  onImportExternal: (preferredPlatform?: 'pcport' | 'xbox' | 'ps5') => void;
  onPickCustomDir: () => void;
  onRefreshSources: () => void;
  onOpenActiveDir: (dirPath: string) => void;
  onOpenConsoleSync?: (tab: 'xbox' | 'ps5') => void;
  onDuplicateSlot?: (source: SaveSourceInfo, slot: DiscoveredSaveSlot) => Promise<void>;
  onDeleteSlot?: (source: SaveSourceInfo, slot: DiscoveredSaveSlot) => Promise<void>;
}

const PLATFORM_TABS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pcport', label: 'PC Port' },
  { id: 'xbox', label: 'Xbox Series' },
  { id: 'ps5', label: 'PlayStation 5' }
];

export function formatPlatformLabel(platform: SavePlatformId): string {
  switch (platform) {
    case 'pcport':
      return 'PC Port';
    case 'xbox':
      return 'Xbox Series X|S';
    case 'ps5':
      return 'PlayStation 5';
    case 'jsav':
      return 'Decrypted JSAV';
    default:
      return 'Unknown';
  }
}

function formatInGameTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd}/${yy}  ${hh}:${mi}`;
}

function formatCompletion(pct?: number | null): string | null {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return null;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function formatBytesShort(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

function getReadableMissionTitle(slot: DiscoveredSaveSlot): string {
  if (slot.missionName && slot.missionName.trim()) {
    return slot.isAutosave && !/^\(autosave\)/i.test(slot.missionName)
      ? `(Autosave) ${slot.missionName}`
      : slot.missionName;
  }
  return slot.displayName;
}

export const SaveSourceBrowser: React.FC<SaveSourceBrowserProps> = ({
  sources,
  selectedSourceId,
  platformFilter,
  loading,
  busy,
  onSelectSource,
  onSelectPlatformFilter,
  onLoadDiscoveredSlot,
  onImportExternal,
  onPickCustomDir,
  onRefreshSources,
  onOpenActiveDir,
  onOpenConsoleSync,
  onDuplicateSlot,
  onDeleteSlot
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('date');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ source: SaveSourceInfo; slot: DiscoveredSaveSlot } | null>(null);

  // Strict platform isolation so PC Port saves never show under Xbox or PS5 tabs
  const visibleSources = useMemo(
    () =>
      sources.filter((src) => {
        if (platformFilter === 'all') return true;
        if (src.platform === platformFilter) return true;
        return src.slots.some((slot) => slot.platform === platformFilter);
      }),
    [sources, platformFilter]
  );

  const activeSource = useMemo(
    () => visibleSources.find((s) => s.id === selectedSourceId) || visibleSources[0] || null,
    [visibleSources, selectedSourceId]
  );

  // Filter + search + sort slots for the active build/profile
  const displayedSlots = useMemo(() => {
    const raw = (activeSource?.slots || []).filter((slot) =>
      platformFilter === 'all' ? true : slot.platform === platformFilter
    );
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? raw.filter((s) => {
          const title = getReadableMissionTitle(s).toLowerCase();
          return title.includes(q) || s.slot.toLowerCase().includes(q);
        })
      : raw;

    return [...matched].sort((a, b) => {
      if (sortMode === 'completion') {
        const pa = a.completionPercent ?? -1;
        const pb = b.completionPercent ?? -1;
        if (pb !== pa) return pb - pa;
      } else if (sortMode === 'name') {
        return getReadableMissionTitle(a).localeCompare(getReadableMissionTitle(b));
      } else if (sortMode === 'slot') {
        if (Boolean(a.isAutosave) !== Boolean(b.isAutosave)) return a.isAutosave ? -1 : 1;
        return (a.slotIndex ?? 99) - (b.slotIndex ?? 99);
      }
      return Date.parse(b.savedAt || b.lastModified) - Date.parse(a.savedAt || a.lastModified);
    });
  }, [activeSource, platformFilter, searchQuery, sortMode]);

  const selectedSlot = useMemo(
    () => displayedSlots.find((s) => s.id === selectedSlotId) || displayedSlots[0] || null,
    [displayedSlots, selectedSlotId]
  );

  return (
    <div className="se-browser-v2">
      {/* Compact Top Control Bar */}
      <div className="se-b2-toolbar">
        <div className="se-b2-tabs" role="tablist" aria-label="Platform">
          {PLATFORM_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={platformFilter === tab.id}
              className={`se-b2-tab ${platformFilter === tab.id ? 'active' : ''}`}
              onClick={() => onSelectPlatformFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="se-b2-controls">
          {visibleSources.length > 0 && (
            <select
              className="se-b2-select"
              value={activeSource?.id || ''}
              onChange={(e) => onSelectSource(e.target.value)}
              aria-label="Game build and profile"
            >
              {visibleSources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.runtimeLabel} ({src.slots.length} {src.slots.length === 1 ? 'save' : 'saves'})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="se-btn se-btn-ghost se-btn-sm"
            disabled={busy}
            onClick={onPickCustomDir}
            title="Add or switch to a custom save folder"
          >
            <FolderPlus size={13} /> Add Folder
          </button>

          <button
            type="button"
            className="se-btn se-btn-ghost se-btn-sm"
            disabled={loading || busy}
            onClick={onRefreshSources}
            title="Rescan installed game builds and save folders"
          >
            <RefreshCw size={13} className={loading ? 'se-spin' : ''} /> Refresh
          </button>

          <button
            type="button"
            className="se-btn se-btn-primary se-btn-sm"
            disabled={busy}
            onClick={() => onImportExternal(platformFilter === 'all' ? undefined : platformFilter)}
          >
            <Upload size={13} /> Import Save
          </button>
        </div>
      </div>

      {/* Console Sync Shortcut Strip (only shown on Xbox or PS5 tabs) */}
      {(platformFilter === 'xbox' || platformFilter === 'ps5') && onOpenConsoleSync && (
        <div className="se-b2-console-strip">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Gamepad2 size={15} style={{ color: '#c4b5fd', flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {platformFilter === 'xbox'
                ? 'Pull your latest story saves directly from Xbox Live Connected Storage and push edits back.'
                : 'Sign in with GarlicSaves or connect your PlayStation 5 over LAN Data Transfer to pull and send saves.'}
            </span>
          </div>
          <button
            type="button"
            className="se-btn se-btn-primary se-btn-sm"
            onClick={() => onOpenConsoleSync(platformFilter)}
          >
            {platformFilter === 'xbox' ? 'Open Xbox Cloud Sync' : 'Open PS5 Data Transfer'}
          </button>
        </div>
      )}

      {/* Search + Sort Bar */}
      {activeSource && (
        <div className="se-b2-filter-row">
          <div className="se-b2-search">
            <Search size={13} />
            <input
              type="text"
              placeholder="Search saves by mission name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select
              className="se-b2-select se-b2-select-sm"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort saves"
            >
              <option value="date">Sort: Newest</option>
              <option value="completion">Sort: Completion %</option>
              <option value="name">Sort: Mission Name</option>
              <option value="slot">Sort: Save Slot</option>
            </select>
            <button
              type="button"
              className="se-btn se-btn-ghost se-btn-sm"
              onClick={() => onOpenActiveDir(activeSource.saveRoot)}
              title="Open save folder in Windows Explorer"
            >
              <FolderOpen size={13} /> Open Location
            </button>
          </div>
        </div>
      )}

      {/* Main Split: In-Game Style Save List (Left) + Selected Save Inspector (Right) */}
      {visibleSources.length === 0 ? (
        <div className="se-b2-empty-state">
          <HardDrive size={28} style={{ opacity: 0.45 }} />
          <h3>
            {platformFilter === 'xbox'
              ? 'No Local Xbox Saves Yet'
              : platformFilter === 'ps5'
                ? 'No Local PlayStation 5 Saves Yet'
                : 'No Save Folders Detected'}
          </h3>
          <p>
            {platformFilter === 'xbox'
              ? 'Sign in to Xbox Live Cloud to pull your console saves automatically, or import an Xbox save file.'
              : platformFilter === 'ps5'
                ? 'Connect your PS5 via Data Transfer / GarlicSaves, or import a PlayStation 5 save file.'
                : 'Select a custom save directory or import a GTA VI save file to begin editing.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {(platformFilter === 'xbox' || platformFilter === 'ps5') && onOpenConsoleSync && (
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                onClick={() => onOpenConsoleSync(platformFilter)}
              >
                <Gamepad2 size={13} />
                {platformFilter === 'xbox' ? 'Sign In to Xbox Cloud' : 'Connect PlayStation 5'}
              </button>
            )}
            <button
              type="button"
              className="se-btn se-btn-ghost se-btn-sm"
              onClick={() => onImportExternal(platformFilter === 'all' ? undefined : platformFilter)}
            >
              <Upload size={13} /> Import Save File
            </button>
            <button type="button" className="se-btn se-btn-ghost se-btn-sm" onClick={onPickCustomDir}>
              <FolderPlus size={13} /> Browse Folder
            </button>
          </div>
        </div>
      ) : (
        <div className="se-b2-split">
          {/* Left: In-Game Style Load List */}
          <div className="se-b2-list-pane">
            {displayedSlots.length === 0 ? (
              <div className="se-b2-list-empty">
                <p>
                  {searchQuery
                    ? `No saves matching "${searchQuery}".`
                    : `No story saves found in ${activeSource?.runtimeLabel}.`}
                </p>
                {searchQuery && (
                  <button type="button" className="se-btn se-btn-ghost se-btn-sm" onClick={() => setSearchQuery('')}>
                    Clear Search
                  </button>
                )}
              </div>
            ) : (
              <div className="se-b2-list" role="listbox" aria-label="Detected saves">
                {displayedSlots.map((slot) => {
                  const active = selectedSlot?.id === slot.id;
                  const pctText = formatCompletion(slot.completionPercent);
                  const title = getReadableMissionTitle(slot);
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`se-b2-row ${active ? 'selected' : ''}`}
                      onClick={() => setSelectedSlotId(slot.id)}
                      onDoubleClick={() => {
                        if (activeSource && slot.editable && !busy) {
                          onLoadDiscoveredSlot(activeSource, slot);
                        }
                      }}
                    >
                      <div className="se-b2-row-main">
                        <span className="se-b2-row-title">{title}</span>
                        {pctText && <span className="se-b2-row-pct">({pctText})</span>}
                      </div>
                      <div className="se-b2-row-right">
                        <span className={`se-b2-slot-pill ${slot.isAutosave ? 'auto' : ''}`}>
                          {slot.isAutosave
                            ? 'Autosave'
                            : typeof slot.slotIndex === 'number'
                              ? `Slot ${slot.slotIndex + 1}`
                              : 'Manual'}
                        </span>
                        <span className="se-b2-row-date">{formatInGameTimestamp(slot.savedAt || slot.lastModified)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Clean Selected Save Inspector */}
          <div className="se-b2-detail-pane">
            {selectedSlot && activeSource ? (
              <>
                <div className="se-b2-detail-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                    <span className={`se-b2-slot-pill ${selectedSlot.isAutosave ? 'auto' : ''}`}>
                      {selectedSlot.isAutosave
                        ? 'Autosave'
                        : typeof selectedSlot.slotIndex === 'number'
                          ? `Manual Save · Slot ${selectedSlot.slotIndex + 1}`
                          : 'Manual Save'}
                    </span>
                    <span className="se-b2-meta-pill">
                      <Laptop size={11} /> {activeSource.runtimeLabel}
                    </span>
                    <span className="se-b2-meta-pill">{formatPlatformLabel(selectedSlot.platform)}</span>
                  </div>
                  <h2 className="se-b2-detail-title">
                    {selectedSlot.missionName || selectedSlot.displayName}
                  </h2>
                </div>

                {/* Story Completion Progress Bar */}
                {typeof selectedSlot.completionPercent === 'number' && (
                  <div className="se-b2-progress-box">
                    <div className="se-b2-progress-top">
                      <span>Story Completion</span>
                      <strong>{formatCompletion(selectedSlot.completionPercent)}</strong>
                    </div>
                    <div className="se-b2-progress-track">
                      <div
                        className="se-b2-progress-fill"
                        style={{ width: `${Math.min(100, Math.max(0, selectedSlot.completionPercent))}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Compact Human-Readable Summary Grid */}
                <div className="se-b2-kv-grid">
                  <div>
                    <span className="se-b2-kv-k">
                      <Calendar size={11} /> Last Saved
                    </span>
                    <span className="se-b2-kv-v">
                      {new Date(selectedSlot.savedAt || selectedSlot.lastModified).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="se-b2-kv-k">Editing Support</span>
                    <span className="se-b2-kv-v" style={{ color: selectedSlot.editable ? '#86efac' : '#fca5a5' }}>
                      {selectedSlot.editable
                        ? activeSource.directApplySupported
                          ? 'Full Edit & Direct Apply'
                          : 'Full Edit & Export'
                        : 'Unsupported Format'}
                    </span>
                  </div>
                </div>

                {/* Primary + Secondary Save Actions */}
                <div className="se-b2-detail-actions">
                  <button
                    type="button"
                    className="se-btn se-btn-primary"
                    style={{ width: '100%', justifyContent: 'center', height: 40, fontSize: 13.5 }}
                    disabled={!selectedSlot.editable || busy}
                    onClick={() => onLoadDiscoveredSlot(activeSource, selectedSlot)}
                  >
                    <Pencil size={14} /> Edit Save
                  </button>

                  <div className="se-b2-sub-actions">
                    {onDuplicateSlot && activeSource.platform === 'pcport' && (
                      <button
                        type="button"
                        className="se-btn se-btn-ghost se-btn-sm"
                        disabled={busy}
                        onClick={() => onDuplicateSlot(activeSource, selectedSlot)}
                      >
                        <Copy size={13} /> Duplicate
                      </button>
                    )}
                    <button
                      type="button"
                      className="se-btn se-btn-ghost se-btn-sm"
                      onClick={() => onOpenActiveDir(selectedSlot.containerDir || activeSource.saveRoot)}
                    >
                      <FolderOpen size={13} /> Open Folder
                    </button>
                    {onDeleteSlot && (
                      <button
                        type="button"
                        className="se-btn se-btn-danger se-btn-sm"
                        disabled={busy}
                        onClick={() => setPendingDelete({ source: activeSource, slot: selectedSlot })}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Collapsible Advanced Technical Details */}
                <div className="se-b2-adv">
                  <button
                    type="button"
                    className="se-b2-adv-toggle"
                    onClick={() => setShowAdvanced((v) => !v)}
                  >
                    {showAdvanced ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <span>Advanced Technical Details</span>
                    {selectedSlot.checksumOk && (
                      <span className="se-b2-verified">
                        <ShieldCheck size={12} /> Header Verified
                      </span>
                    )}
                  </button>
                  {showAdvanced && (
                    <div className="se-b2-adv-body">
                      <div>
                        <span>Internal Slot:</span> <code>{selectedSlot.slot}</code>
                      </div>
                      {selectedSlot.versionFolder && (
                        <div>
                          <span>Container Revision:</span> <code>{selectedSlot.versionFolder}</code>
                        </div>
                      )}
                      {selectedSlot.asavVersion && (
                        <div>
                          <span>Format:</span> <code>ASAV v{selectedSlot.asavVersion}</code>
                        </div>
                      )}
                      <div>
                        <span>Size:</span> <code>{formatBytesShort(selectedSlot.sizeBytes)}</code>
                      </div>
                      <div style={{ wordBreak: 'break-all' }}>
                        <span>Path:</span> <code>{selectedSlot.filePath}</code>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="se-b2-detail-empty">
                <CheckCircle2 size={24} style={{ opacity: 0.35 }} />
                <span>Select a save on the left to inspect or edit it.</span>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Save Slot?"
        message={
          pendingDelete
            ? `Delete "${getReadableMissionTitle(pendingDelete.slot)}"? An automatic ZIP backup will be created in your Backups folder first so you can always restore it.`
            : ''
        }
        confirmLabel="Backup & Delete"
        danger={true}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target && onDeleteSlot) {
            await onDeleteSlot(target.source, target.slot);
          }
        }}
      />
    </div>
  );
};
