import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  FolderSearch,
  Gamepad2,
  HardDrive,
  Laptop,
  RefreshCw,
  Upload
} from 'lucide-react';
import {
  DiscoveredSaveSlot,
  SavePlatformId,
  SaveSourceInfo
} from '../../../electron/services/types';

export type PlatformFilter = 'all' | 'pcport' | 'xbox' | 'ps5';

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
}

const PLATFORM_TABS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'All Platforms' },
  { id: 'pcport', label: 'PC Port' },
  { id: 'xbox', label: 'Xbox Series' },
  { id: 'ps5', label: 'PlayStation 5' }
];

export function formatPlatformLabel(platform: SavePlatformId): string {
  switch (platform) {
    case 'pcport':
      return 'PC Port (ASAV v2)';
    case 'xbox':
      return 'Xbox Series (ASAV v2)';
    case 'ps5':
      return 'PlayStation 5';
    case 'jsav':
      return 'Decrypted JSAV';
    default:
      return 'Unknown Format';
  }
}

function platformBadgeTone(platform: SavePlatformId): string {
  switch (platform) {
    case 'pcport':
      return 'se-plat-pc';
    case 'xbox':
      return 'se-plat-xbox';
    case 'ps5':
      return 'se-plat-ps5';
    case 'jsav':
      return 'se-plat-jsav';
    default:
      return 'se-plat-unknown';
  }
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
  onOpenConsoleSync
}) => {
  const visibleSources = sources.filter((src) => {
    if (platformFilter === 'all') return true;
    if (src.platform === platformFilter) return true;
    return src.slots.some((slot) => slot.platform === platformFilter);
  });
  const activeSource = visibleSources.find((s) => s.id === selectedSourceId) || visibleSources[0] || null;
  const filteredSlots = (activeSource?.slots || []).filter((slot) =>
    platformFilter === 'all' ? true : slot.platform === platformFilter
  );

  return (
    <div className="se-source-browser">
      {/* Toolbar */}
      <div className="se-sb-head">
        <div className="se-sb-platforms" role="tablist" aria-label="Filter saves by platform">
          {PLATFORM_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={platformFilter === tab.id}
              className={`se-sb-plat-btn ${platformFilter === tab.id ? 'active' : ''}`}
              onClick={() => onSelectPlatformFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="se-sb-actions">
          <button
            type="button"
            className="se-btn se-btn-ghost se-btn-sm"
            disabled={loading || busy}
            onClick={onRefreshSources}
            title="Rescan all runtimes, builds and save directories"
          >
            <RefreshCw size={13} className={loading ? 'se-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            className="se-btn se-btn-ghost se-btn-sm"
            disabled={busy}
            onClick={onPickCustomDir}
            title="Select a custom directory containing PC, Xbox, PS5, or JSAV save files"
          >
            <FolderSearch size={13} /> Change Save Folder
          </button>
          <button
            type="button"
            className="se-btn se-btn-primary se-btn-sm"
            disabled={busy}
            onClick={() => onImportExternal(platformFilter === 'all' ? undefined : platformFilter)}
            title="Import an external PC Port, Xbox Series, PlayStation 5, or JSAV save file"
          >
            <Upload size={13} /> Import External Save
          </button>
        </div>
      </div>

      {/* Console / External Import Quick Strip */}
      <div className="se-sb-import-strip">
        <span className="se-sb-strip-label">
          <Gamepad2 size={13} />{' '}
          {platformFilter === 'xbox'
            ? 'Xbox Series actions:'
            : platformFilter === 'ps5'
              ? 'PlayStation 5 actions:'
              : platformFilter === 'pcport'
                ? 'PC Port import:'
                : 'Import external console or archive save:'}
        </span>
        {(platformFilter === 'all' || platformFilter === 'pcport') && (
          <button type="button" className="se-sb-chip" disabled={busy} onClick={() => onImportExternal('pcport')}>
            PC Port (.zip / ASAV)
          </button>
        )}
        {(platformFilter === 'all' || platformFilter === 'xbox') && (
          <>
            <button type="button" className="se-sb-chip" disabled={busy} onClick={() => onImportExternal('xbox')}>
              Xbox Series (ASAV / Container)
            </button>
            {onOpenConsoleSync && (
              <button
                type="button"
                className="se-sb-chip"
                style={{ borderColor: 'rgba(167, 139, 250, 0.45)', color: '#e9d5ff' }}
                disabled={busy}
                onClick={() => onOpenConsoleSync('xbox')}
              >
                Xbox Live Cloud Sync →
              </button>
            )}
          </>
        )}
        {(platformFilter === 'all' || platformFilter === 'ps5') && (
          <>
            <button type="button" className="se-sb-chip" disabled={busy} onClick={() => onImportExternal('ps5')}>
              PlayStation 5 (chives.dat / Slayer)
            </button>
            {onOpenConsoleSync && (
              <button
                type="button"
                className="se-sb-chip"
                style={{ borderColor: 'rgba(167, 139, 250, 0.45)', color: '#e9d5ff' }}
                disabled={busy}
                onClick={() => onOpenConsoleSync('ps5')}
              >
                PS5 Data Transfer / GarlicSaves →
              </button>
            )}
          </>
        )}
        {(platformFilter === 'all' || platformFilter === 'pcport') && (
          <button type="button" className="se-sb-chip" disabled={busy} onClick={() => onImportExternal(undefined)}>
            Decrypted JSAV / Any
          </button>
        )}
      </div>

      {/* Main Split: Detected Runtimes & Builds (Left) + Detected Save Slots (Right) */}
      <div className="se-sb-grid">
        <div className="se-sb-sources">
          <div className="se-sb-col-title">
            <span>
              {platformFilter === 'xbox'
                ? `Xbox Series Directories (${visibleSources.length})`
                : platformFilter === 'ps5'
                  ? `PlayStation 5 Directories (${visibleSources.length})`
                  : platformFilter === 'pcport'
                    ? `PC Port Runtimes & Directories (${visibleSources.length})`
                    : `Detected Runtimes & Directories (${visibleSources.length})`}
            </span>
          </div>
          {visibleSources.length === 0 ? (
            <div className="se-sb-empty">
              <p>
                {platformFilter === 'xbox'
                  ? 'No local Xbox Series save folders detected yet. Pull saves directly from Xbox Live Cloud or import an Xbox save file.'
                  : platformFilter === 'ps5'
                    ? 'No local PlayStation 5 save folders detected yet. Pull saves via PS5 Data Transfer / GarlicSaves or import a PS5 save file.'
                    : 'No local runtime save directories detected yet.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {platformFilter === 'xbox' && onOpenConsoleSync && (
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    onClick={() => onOpenConsoleSync('xbox')}
                  >
                    <Gamepad2 size={13} /> Open Xbox Live Cloud Sync
                  </button>
                )}
                {platformFilter === 'ps5' && onOpenConsoleSync && (
                  <button
                    type="button"
                    className="se-btn se-btn-primary se-btn-sm"
                    onClick={() => onOpenConsoleSync('ps5')}
                  >
                    <Gamepad2 size={13} /> Open PS5 Data Transfer
                  </button>
                )}
                <button type="button" className="se-btn se-btn-ghost se-btn-sm" onClick={onPickCustomDir}>
                  <FolderSearch size={13} /> Browse for Save Directory
                </button>
              </div>
            </div>
          ) : (
            <div className="se-sb-source-list">
              {visibleSources.map((src) => {
                const selected = activeSource?.id === src.id;
                const editableCount = src.slots.filter((s) => s.editable).length;
                const title = src.buildLabel ? `${src.runtimeLabel} — ${src.buildLabel}` : src.runtimeLabel;
                return (
                  <button
                    key={src.id}
                    type="button"
                    className={`se-sb-source-card ${selected ? 'active' : ''}`}
                    onClick={() => onSelectSource(src.id)}
                  >
                    <div className="se-sb-source-top">
                      <span className="se-sb-source-name">
                        {src.runtime === 'custom' || src.runtime === 'manual' ? (
                          <FolderOpen size={13} />
                        ) : (
                          <Laptop size={13} />
                        )}
                        <strong>{title}</strong>
                      </span>
                      <span className={`se-sb-count ${editableCount > 0 ? 'has' : ''}`}>
                        {src.slots.length} slot{src.slots.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="se-sb-source-meta">
                      <span className="se-sb-tag">{src.runtimeLabel}</span>
                      <span className="se-sb-tag muted">{src.platformLabel}</span>
                      {src.directApplySupported && <span className="se-sb-tag ok">Direct Apply</span>}
                    </div>
                    <div className="se-sb-source-path" title={src.saveRoot}>
                      {src.saveRoot}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="se-sb-slots">
          <div className="se-sb-col-title">
            <span>
              {activeSource
                ? `${activeSource.runtimeLabel}${activeSource.buildLabel ? ` (${activeSource.buildLabel})` : ''} — Detected Saves (${filteredSlots.length})`
                : 'Detected Save Slots'}
            </span>
            {activeSource && (
              <button
                type="button"
                className="se-link-btn"
                onClick={() => onOpenActiveDir(activeSource.saveRoot)}
                title={activeSource.saveRoot}
              >
                <FolderOpen size={12} /> Open Folder
              </button>
            )}
          </div>

          {activeSource && (
            <div className="se-sb-active-meta">
              <span>
                <strong>Runtime:</strong> {activeSource.runtimeLabel}
              </span>
              {activeSource.buildLabel && (
                <span>
                  <strong>Build:</strong> {activeSource.buildLabel}
                </span>
              )}
              <span>
                <strong>Compatibility:</strong> {activeSource.compatibilityNote}
              </span>
              <span>
                <strong>Direct Apply:</strong>{' '}
                {activeSource.directApplySupported ? 'Supported (with auto-backup)' : 'Export only'}
              </span>
            </div>
          )}

          {filteredSlots.length === 0 ? (
            <div className="se-sb-empty">
              <HardDrive size={26} style={{ opacity: 0.45 }} />
              <p>
                {activeSource && activeSource.slots.length > 0
                  ? `No ${platformFilter.toUpperCase()} saves matched the active filter in this directory.`
                  : 'No GTA VI save files detected in this directory.'}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                {platformFilter !== 'all' && (
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => onSelectPlatformFilter('all')}
                  >
                    Show All Platforms
                  </button>
                )}
                <button type="button" className="se-btn se-btn-ghost se-btn-sm" onClick={onPickCustomDir}>
                  <FolderSearch size={13} /> Pick Another Directory
                </button>
                <button
                  type="button"
                  className="se-btn se-btn-primary se-btn-sm"
                  onClick={() => onImportExternal()}
                >
                  <Upload size={13} /> Import Save File
                </button>
              </div>
            </div>
          ) : (
            <div className="se-sb-slot-list">
              {filteredSlots.map((slot) => (
                <div
                  key={`${slot.id}:${slot.filePath}`}
                  className={`se-sb-slot-card ${slot.editable ? '' : 'unsupported'}`}
                >
                  <div className="se-sb-slot-info">
                    <div className="se-sb-slot-top">
                      <strong>{slot.displayName}</strong>
                      <span className={`se-plat-pill ${platformBadgeTone(slot.platform)}`}>
                        {formatPlatformLabel(slot.platform)}
                      </span>
                      {slot.versionFolder && <span className="se-sb-tag muted">{slot.versionFolder}</span>}
                    </div>
                    <div className="se-sb-slot-path" title={slot.filePath}>
                      {slot.filePath}
                    </div>
                    <div className="se-sb-slot-compat">
                      {slot.editable ? (
                        <span className="se-compat-ok">
                          <CheckCircle2 size={12} /> {slot.compatibilityNote}
                        </span>
                      ) : (
                        <span className="se-compat-warn">
                          <AlertCircle size={12} /> {slot.compatibilityNote}
                        </span>
                      )}
                      {slot.lastModified && (
                        <span className="se-sb-slot-time">
                          {new Date(slot.lastModified).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="se-sb-slot-action">
                    <button
                      type="button"
                      className={`se-btn se-btn-sm ${slot.editable ? 'se-btn-primary' : 'se-btn-ghost'}`}
                      disabled={!slot.editable || busy}
                      onClick={() => activeSource && onLoadDiscoveredSlot(activeSource, slot)}
                      title={
                        slot.editable
                          ? `Load ${slot.displayName} into Save Editor`
                          : 'This file format is not supported for editing'
                      }
                    >
                      {slot.editable ? 'Load Save' : 'Unsupported'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
