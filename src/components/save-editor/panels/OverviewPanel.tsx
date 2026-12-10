import React from 'react';
import {
  Archive,
  CheckCircle2,
  Compass,
  Coins,
  Crosshair,
  Download,
  Heart,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload
} from 'lucide-react';
import { SaveBackupEntry } from '../../../../electron/services/types';
import { MetricTile, PillBadge, StudioCard } from '../../ui/StudioPrimitives';
import { EngineSlotSummary, GarageData, PendingPatch, SlotDetailData, TrophiesData, WorldData } from '../types';

interface OverviewPanelProps {
  slot: EngineSlotSummary;
  detail: SlotDetailData | null;
  world: WorldData | null;
  garage: GarageData | null;
  trophies: TrophiesData | null;
  backups: SaveBackupEntry[];
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onImportFile: () => void;
  onExportTarget: (target: 'pcport' | 'xbox' | 'ps5-file') => void;
  onRestoreBackup: (backup: SaveBackupEntry) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

function fmtMoney(n: number): string {
  return '$' + Math.round(n).toLocaleString();
}

export const OverviewPanel: React.FC<OverviewPanelProps> = ({
  slot,
  detail,
  world,
  garage,
  trophies,
  backups,
  pending,
  onUpdatePending,
  onImportFile,
  onExportTarget,
  onRestoreBackup,
  onNotify
}) => {
  const luciaCash = slot.items.find((i) => i.inv === 0 && i.kind === 'cash');
  const jasonCash = slot.items.find((i) => i.inv === 1 && i.kind === 'cash');
  const completionPct = trophies?.overall?.stored ?? null;
  const saveKB = garage?.size ? `${(garage.size / 1024).toFixed(0)} KB` : 'Active';

  const stageMaxSafeCash = () => {
    const cashItems = slot.items.filter((i) => i.kind === 'cash' || i.kind === 'bank' || i.kind === 'savings');
    if (cashItems.length === 0) {
      onNotify('No editable currency slots found in this save.', 'warning');
      return;
    }
    onUpdatePending((prev) => {
      const nextMoney = { ...prev.money };
      for (const item of cashItems) {
        const key = `${item.inv}:${item.idx}`;
        const target = item.kind === 'bank' && item.maxStacks ? item.maxStacks : item.max;
        if (target > item.value) {
          nextMoney[key] = {
            inv: item.inv,
            idx: item.idx,
            value: item.value,
            newValue: target,
            ...(item.kind === 'bank' && item.maxStacks ? { stacks: true } : {})
          };
        }
      }
      return { ...prev, money: nextMoney };
    });
    onNotify('Staged maximum safe currency across Cash, Bank, and Savings.', 'success');
  };

  const stageMaxAllAmmo = () => {
    const ammoList = detail?.ammo || [];
    onUpdatePending((prev) => {
      const nextAmmo = { ...prev.ammo };
      for (const a of ammoList) {
        if (a.value < a.max) {
          nextAmmo[`${a.inv}:${a.idx}`] = { inv: a.inv, idx: a.idx, value: a.value, newValue: a.max };
        }
      }
      return {
        ...prev,
        ammo: nextAmmo,
        missingAmmo: { lucia: 'all', jason: 'all' },
        consumables: { lucia: 'all', jason: 'all' }
      };
    });
    onNotify('Staged full ammo refill, missing ammo types, and max consumables.', 'success');
  };

  const stageFullVitals = () => {
    onUpdatePending((prev) => ({
      ...prev,
      world: {
        ...prev.world,
        health: world?.healthMax || 250,
        armour: 'full'
      }
    }));
    onNotify('Staged maximum health and full armor.', 'success');
  };

  const stageRevealMap = () => {
    onUpdatePending((prev) => ({
      ...prev,
      world: { ...prev.world, fog: 'known' }
    }));
    onNotify('Staged full Vice City / Leonida map fog reveal.', 'success');
  };

  const stageUnlockRadio = () => {
    onUpdatePending((prev) => ({
      ...prev,
      world: { ...prev.world, radio: { unlock: 'all' } }
    }));
    onNotify('Staged unlock for all radio stations.', 'success');
  };

  return (
    <div className="se-panel-flow">
      {/* Hero Save Banner */}
      <div className="se-hero-banner">
        <div className="se-hero-left">
          <div className="se-hero-eyebrow">
            <PillBadge tone="purple">{slot.inner}</PillBadge>
            <PillBadge tone={slot.modified ? 'green' : 'neutral'}>
              {slot.modified ? 'Modified · Ready to Apply' : 'Unmodified Snapshot'}
            </PillBadge>
            <PillBadge tone="neutral">ASAV v2 Verified</PillBadge>
          </div>
          <h2 className="se-hero-title">{slot.subtitle || slot.inner}</h2>
          <p className="se-hero-sub">
            Native binary-preserving editor. Every modification is verified against the original save before signing.
          </p>
        </div>
        <div className="se-hero-right">
          <div className="se-hero-progress">
            <span className="se-hero-progress-label">Overall Progress</span>
            <span className="se-hero-progress-val">
              {completionPct !== null ? `${completionPct.toFixed(1)}%` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="se-metric-grid">
        <MetricTile
          label="Lucia Wallet"
          value={luciaCash ? fmtMoney(luciaCash.value) : '—'}
          hint={luciaCash ? `Cap ${fmtMoney(luciaCash.max)}` : 'Not unlocked yet'}
          tone="purple"
          icon={<Coins size={16} />}
        />
        <MetricTile
          label="Jason Wallet"
          value={jasonCash ? fmtMoney(jasonCash.value) : '—'}
          hint={jasonCash ? `Cap ${fmtMoney(jasonCash.max)}` : 'Not unlocked yet'}
          tone="default"
          icon={<Coins size={16} />}
        />
        <MetricTile
          label="Owned Vehicles"
          value={garage ? garage.vehicles.length : '—'}
          hint={garage ? `${garage.freeSpots ?? 0} free garage spots` : 'Loading garage...'}
          tone="default"
        />
        <MetricTile
          label="Map Explored"
          value={world?.fog ? `${world.fog.regions} / ${world.fog.known}` : '—'}
          hint={`Save size · ${saveKB}`}
          tone="green"
          icon={<Compass size={16} />}
        />
      </div>

      {/* Quick Boosts Studio */}
      <StudioCard
        title="One-Click Boost Presets"
        subtitle="Stage safe, high-impact edits immediately—then review and commit from the bottom bar."
        badge={<PillBadge tone="purple">Non-Destructive</PillBadge>}
      >
        <div className="se-boost-grid">
          <button type="button" className="se-boost-tile" onClick={stageMaxSafeCash}>
            <span className="se-boost-ico"><Coins size={18} /></span>
            <div>
              <div className="se-boost-name">Max Safe Finances</div>
              <div className="se-boost-desc">Fill Cash, Bank (with BuckMe stacks), and Savings</div>
            </div>
          </button>
          <button type="button" className="se-boost-tile" onClick={stageMaxAllAmmo}>
            <span className="se-boost-ico"><Crosshair size={18} /></span>
            <div>
              <div className="se-boost-name">Refill Arsenal &amp; Consumables</div>
              <div className="se-boost-desc">Max all ammo pools, add missing ammo &amp; items</div>
            </div>
          </button>
          <button type="button" className="se-boost-tile" onClick={stageFullVitals}>
            <span className="se-boost-ico"><Heart size={18} /></span>
            <div>
              <div className="se-boost-name">Full Health &amp; Armor</div>
              <div className="se-boost-desc">Restore vitals to {world?.healthMax || 250} HP &amp; max vest</div>
            </div>
          </button>
          <button type="button" className="se-boost-tile" onClick={stageRevealMap}>
            <span className="se-boost-ico"><Compass size={18} /></span>
            <div>
              <div className="se-boost-name">Reveal Entire Map</div>
              <div className="se-boost-desc">Clear fog of war across all known Leonida regions</div>
            </div>
          </button>
          <button type="button" className="se-boost-tile" onClick={stageUnlockRadio}>
            <span className="se-boost-ico"><Radio size={18} /></span>
            <div>
              <div className="se-boost-name">Unlock All Radio Stations</div>
              <div className="se-boost-desc">Unlock every music &amp; talk station across the dial</div>
            </div>
          </button>
        </div>
      </StudioCard>

      {/* Two-column: Import/Export + Backups */}
      <div className="se-two-col">
        <StudioCard
          title="Import & Export Formats"
          subtitle="Load external containers or export your edited save for PC Port, Xbox, or PS5."
        >
          <div className="se-action-list">
            <button type="button" className="se-row-btn" onClick={onImportFile}>
              <Upload size={16} />
              <div style={{ flex: 1, textAlign: 'left' }}>
                <div className="se-row-btn-title">Import External Save / ZIP</div>
                <div className="se-row-btn-sub">PC Port archive, Xbox container, or decrypted JSAV</div>
              </div>
            </button>
            <button type="button" className="se-row-btn" onClick={() => onExportTarget('pcport')}>
              <Download size={16} />
              <div style={{ flex: 1, textAlign: 'left' }}>
                <div className="se-row-btn-title">Export PC Port Archive (.zip)</div>
                <div className="se-row-btn-sub">Signed ASAV v2 ready for LarpCity</div>
              </div>
            </button>
            <button type="button" className="se-row-btn" onClick={() => onExportTarget('xbox')}>
              <Download size={16} />
              <div style={{ flex: 1, textAlign: 'left' }}>
                <div className="se-row-btn-title">Export Xbox Series Archive (.zip)</div>
                <div className="se-row-btn-sub">Standard Xbox container format</div>
              </div>
            </button>
            <button type="button" className="se-row-btn" onClick={() => onExportTarget('ps5-file')}>
              <Download size={16} />
              <div style={{ flex: 1, textAlign: 'left' }}>
                <div className="se-row-btn-title">Export PlayStation 5 Save File (.zip)</div>
                <div className="se-row-btn-sub">Decrypted/repacked PS5 save output</div>
              </div>
            </button>
          </div>
        </StudioCard>

        <StudioCard
          title="Automatic Safety Backups"
          subtitle="Created automatically before every PC apply so you can roll back anytime."
          badge={<PillBadge tone="green"><ShieldCheck size={12} /> {backups.length} stored</PillBadge>}
        >
          {backups.length === 0 ? (
            <div className="se-empty-inline">
              <Archive size={20} />
              <span>No backups created yet. Applying edits will automatically snapshot your current saves.</span>
            </div>
          ) : (
            <div className="se-backup-list">
              {backups.slice(0, 5).map((b) => (
                <div key={b.id} className="se-backup-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="se-backup-name" title={b.name}>{b.name}</div>
                    <div className="se-backup-meta">
                      {new Date(b.createdAt).toLocaleString()} · {(b.sizeBytes / 1024).toFixed(0)} KB · {b.reason}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-sm"
                    onClick={() => onRestoreBackup(b)}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </StudioCard>
      </div>

      {/* Committed Changes Log (if slot was edited) */}
      {slot.changes && slot.changes.length > 0 && (
        <StudioCard
          title="Committed Modifications on Active Save"
          subtitle="Changes currently written into the active editing buffer."
          badge={<PillBadge tone="green"><CheckCircle2 size={12} /> {slot.changes.length} applied</PillBadge>}
        >
          <div className="se-changelog-list">
            {slot.changes.map((c, idx) => (
              <div key={idx} className="se-changelog-item">
                <Sparkles size={13} style={{ color: 'var(--se-accent-light)', flexShrink: 0 }} />
                <span className="se-changelog-label">{c.label || c.kind || 'Modification'}</span>
                {c.from !== undefined && c.from !== '' && (
                  <span className="se-changelog-val">{String(c.from)} → {String(c.to ?? 'done')}</span>
                )}
                {c.count && c.count > 1 && <PillBadge tone="purple">×{c.count}</PillBadge>}
              </div>
            ))}
          </div>
        </StudioCard>
      )}
    </div>
  );
};
