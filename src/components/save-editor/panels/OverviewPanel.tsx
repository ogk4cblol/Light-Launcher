import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Archive,
  Car,
  Check,
  CheckCircle2,
  Coins,
  Compass,
  Crosshair,
  Download,
  Heart,
  Radio,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Upload
} from 'lucide-react';
import { SaveBackupEntry } from '../../../../electron/services/types';
import { PillBadge } from '../../ui/StudioPrimitives';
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

const AnimatedNumber: React.FC<{ value: number; format?: (n: number) => string }> = ({
  value,
  format = (n) => Math.round(n).toLocaleString()
}) => {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    const startVal = fromRef.current;
    const endVal = value;
    if (startVal === endVal) {
      setDisplay(endVal);
      return;
    }
    const duration = 420;
    const startTime = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = startVal + (endVal - startVal) * eased;
      setDisplay(cur);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = endVal;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{format(display)}</>;
};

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
  const [hoveredPreset, setHoveredPreset] = useState<string | null>(null);

  const getEffectiveAmount = (inv: number, kind: string) => {
    const item = slot.items.find((i) => i.inv === inv && i.kind === kind);
    if (!item) return null;
    const staged = pending.money[`${item.inv}:${item.idx}`];
    return {
      item,
      value: staged ? staged.newValue : item.value,
      isStaged: Boolean(staged),
      aboveSoftCap: (staged ? staged.newValue : item.value) > item.max
    };
  };

  const luciaCash = getEffectiveAmount(0, 'cash');
  const luciaBank = getEffectiveAmount(0, 'bank');
  const jasonCash = getEffectiveAmount(1, 'cash');
  const jasonBank = getEffectiveAmount(1, 'bank');

  const completionPct = trophies?.overall?.stored ?? null;
  const saveKB = garage?.size ? `${(garage.size / 1024).toFixed(0)} KB` : null;
  const healthVal =
    typeof pending.world.health === 'number' ? pending.world.health : (world?.health ?? null);
  const healthMax = world?.healthMax || 250;
  const armourVal = pending.world.armour === 'full' ? 100 : (world?.armour ?? null);
  const mapRegions = pending.world.fog === 'known' ? (world?.fog?.known ?? 0) : (world?.fog?.regions ?? null);
  const mapKnown = world?.fog?.known ?? null;
  const ownedVehicles = garage ? garage.vehicles.length : null;
  const latestBackupDate = backups[0]?.createdAt ? new Date(backups[0].createdAt).toLocaleString() : null;

  const isFinancesStaged = Object.keys(pending.money).length > 0;
  const isAmmoStaged =
    Object.keys(pending.ammo).length > 0 || Boolean(pending.missingAmmo.lucia) || Boolean(pending.consumables.lucia);
  const isVitalsStaged = pending.world.health !== undefined || pending.world.armour !== undefined;
  const isMapStaged = pending.world.fog === 'known';
  const radioPending = pending.world.radio as { unlock?: string } | undefined;
  const isRadioStaged = radioPending?.unlock === 'all';

  const stageMaxSafeCash = () => {
    const cashItems = slot.items.filter((i) => i.kind === 'cash' || i.kind === 'bank' || i.kind === 'savings');
    if (cashItems.length === 0) {
      onNotify('No editable currency slots found in this save.', 'warning');
      return;
    }
    onUpdatePending((prev) => {
      const nextMoney = { ...prev.money };
      let stagedCount = 0;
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
          stagedCount++;
        }
      }
      if (stagedCount === 0) {
        onNotify('All accounts are already at or above standard safe game caps.', 'info');
      } else {
        onNotify(`Staged maximum safe currency across ${stagedCount} account(s).`, 'success');
      }
      return { ...prev, money: nextMoney };
    });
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
        health: healthMax,
        armour: 'full'
      }
    }));
    onNotify(`Staged full health (${healthMax} HP) and maximum armor.`, 'success');
  };

  const stageRevealMap = () => {
    onUpdatePending((prev) => ({
      ...prev,
      world: { ...prev.world, fog: 'known' }
    }));
    onNotify('Staged full Leonida / Vice City map exploration.', 'success');
  };

  const stageUnlockRadio = () => {
    onUpdatePending((prev) => ({
      ...prev,
      world: { ...prev.world, radio: { unlock: 'all' } }
    }));
    onNotify('Staged unlock for all radio stations.', 'success');
  };

  const presets = [
    {
      id: 'finances',
      name: 'Max Safe Finances',
      desc: 'Fill Cash, Bank & Savings to safe caps',
      preview: 'Raises Cash, BuckMe Bank (extended stacks) & Savings below cap without lowering higher edited balances.',
      icon: Coins,
      staged: isFinancesStaged,
      onClick: stageMaxSafeCash
    },
    {
      id: 'ammo',
      name: 'Refill Arsenal',
      desc: 'Max ammo pools & consumables',
      preview: `Refills ${detail?.ammo?.length || 'all'} ammo slots, grants missing ammo types, and maxes consumables for Lucia & Jason.`,
      icon: Crosshair,
      staged: isAmmoStaged,
      onClick: stageMaxAllAmmo
    },
    {
      id: 'vitals',
      name: 'Full Health & Armor',
      desc: `Restore ${healthMax} HP & full vest`,
      preview: `Sets character health to ${healthMax} HP and armor vest to 100%.`,
      icon: Heart,
      staged: isVitalsStaged,
      onClick: stageFullVitals
    },
    {
      id: 'map',
      name: 'Reveal Entire Map',
      desc: 'Clear all Leonida fog of war',
      preview: mapKnown
        ? `Unlocks all ${mapKnown} known Leonida map regions (currently ${mapRegions ?? 0}/${mapKnown}).`
        : 'Reveals every known map region across Leonida.',
      icon: Compass,
      staged: isMapStaged,
      onClick: stageRevealMap
    },
    {
      id: 'radio',
      name: 'Unlock Radio Stations',
      desc: 'Unlock every dial station',
      preview: 'Unlocks all story-locked music and talk radio stations across the vehicle dial.',
      icon: Radio,
      staged: isRadioStaged,
      onClick: stageUnlockRadio
    }
  ];

  const activePresetInfo = presets.find((p) => p.id === hoveredPreset);

  const characters = [
    {
      id: 'lucia',
      name: 'Lucia Caminos',
      role: 'Protagonist · Slot 0',
      accent: '#a855f7',
      monogram: 'LC',
      cash: luciaCash,
      bank: luciaBank
    },
    {
      id: 'jason',
      name: 'Jason Duval',
      role: 'Protagonist · Slot 1',
      accent: '#38bdf8',
      monogram: 'JD',
      cash: jasonCash,
      bank: jasonBank
    }
  ];

  return (
    <motion.div
      className="se-panel-flow se-dashboard-v2"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      {/* Compact Immersive Save Overview Strip */}
      <section className="se-dash-hero">
        <div className="se-dash-hero-main">
          <div className="se-dash-eyebrow">
            <span className="se-slot-chip">{slot.inner}</span>
            <PillBadge tone={slot.modified ? 'green' : 'neutral'}>
              {slot.modified ? 'Edited Buffer' : 'Original Snapshot'}
            </PillBadge>
            <PillBadge tone="neutral">ASAV v2</PillBadge>
            {saveKB && <span className="se-dash-meta-dot">{saveKB}</span>}
            {latestBackupDate && <span className="se-dash-meta-dot">Last backup {latestBackupDate}</span>}
          </div>
          <h2 className="se-dash-mission">{slot.subtitle || slot.inner}</h2>
        </div>

        <div className="se-dash-completion">
          <div className="se-dash-completion-head">
            <span>Story Completion</span>
            <strong>
              {completionPct !== null ? (
                <AnimatedNumber value={completionPct} format={(n) => `${n.toFixed(1)}%`} />
              ) : (
                '—'
              )}
            </strong>
          </div>
          <div className="se-progress-bar-slim">
            <div
              className="se-progress-bar-fill"
              style={{ width: `${Math.max(0, Math.min(100, completionPct ?? 0))}%` }}
            />
          </div>
        </div>
      </section>

      {/* Character-Focused Panels (Lucia & Jason) + World Telemetry */}
      <div className="se-char-grid">
        {characters.map((ch, idx) => (
          <motion.section
            key={ch.id}
            className="se-char-panel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: idx * 0.05 }}
          >
            <div className="se-char-head">
              <div
                className="se-char-avatar"
                style={{
                  borderColor: `${ch.accent}55`,
                  background: `radial-gradient(circle at 30% 25%, ${ch.accent}35, rgba(16,18,28,0.92))`
                }}
              >
                <span>{ch.monogram}</span>
              </div>
              <div>
                <h3>{ch.name}</h3>
                <span className="se-char-role">{ch.role}</span>
              </div>
            </div>

            <div className="se-char-stats">
              <div className="se-char-stat">
                <span className="se-char-stat-lbl">Wallet</span>
                <span className={`se-char-stat-val ${ch.cash?.isStaged ? 'staged' : ''}`}>
                  {ch.cash ? <AnimatedNumber value={ch.cash.value} format={fmtMoney} /> : '—'}
                </span>
                {ch.cash && (
                  <span className={`se-char-stat-sub ${ch.cash.aboveSoftCap ? 'warn' : ''}`}>
                    {ch.cash.aboveSoftCap
                      ? `Edited above ${fmtMoney(ch.cash.item.max)} soft cap`
                      : `Soft cap ${fmtMoney(ch.cash.item.max)}`}
                  </span>
                )}
              </div>

              <div className="se-char-stat">
                <span className="se-char-stat-lbl">Bank</span>
                <span className={`se-char-stat-val ${ch.bank?.isStaged ? 'staged' : ''}`}>
                  {ch.bank ? <AnimatedNumber value={ch.bank.value} format={fmtMoney} /> : '—'}
                </span>
                {ch.bank && (
                  <span className="se-char-stat-sub">
                    {ch.bank.item.maxStacks
                      ? `Extended cap ${fmtMoney(ch.bank.item.maxStacks)}`
                      : `Cap ${fmtMoney(ch.bank.item.max)}`}
                  </span>
                )}
              </div>
            </div>
          </motion.section>
        ))}
      </div>

      {/* Compact World & Vitals Telemetry Strip */}
      <div className="se-telemetry-strip">
        <div className="se-telemetry-item">
          <Heart size={14} className="se-tel-ico health" />
          <div>
            <span>Health</span>
            <strong>{healthVal !== null ? `${Math.round(healthVal)} / ${healthMax}` : '—'}</strong>
          </div>
        </div>
        <div className="se-telemetry-item">
          <Shield size={14} className="se-tel-ico armor" />
          <div>
            <span>Armor</span>
            <strong>{armourVal !== null ? `${Math.round(armourVal)}%` : '—'}</strong>
          </div>
        </div>
        <div className="se-telemetry-item">
          <Car size={14} className="se-tel-ico" />
          <div>
            <span>Owned Vehicles</span>
            <strong>
              {ownedVehicles !== null ? <AnimatedNumber value={ownedVehicles} /> : '—'}
              {garage?.freeSpots !== undefined && <small> ({garage.freeSpots} free)</small>}
            </strong>
          </div>
        </div>
        <div className="se-telemetry-item">
          <Compass size={14} className="se-tel-ico map" />
          <div>
            <span>Map Explored</span>
            <strong>{mapRegions !== null && mapKnown ? `${mapRegions} / ${mapKnown}` : '—'}</strong>
          </div>
        </div>
      </div>

      {/* Compact One-Click Presets with Change Preview */}
      <section className="se-flat-section">
        <div className="se-flat-head">
          <div>
            <h3>Quick Presets</h3>
            <p>
              {activePresetInfo
                ? activePresetInfo.preview
                : 'Hover a preset to preview exact changes. All presets stage non-destructively with full Undo support.'}
            </p>
          </div>
        </div>

        <div className="se-preset-rail">
          {presets.map((p) => {
            const Icon = p.icon;
            return (
              <motion.button
                key={p.id}
                type="button"
                className={`se-preset-pill ${p.staged ? 'is-staged' : ''}`}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                onMouseEnter={() => setHoveredPreset(p.id)}
                onMouseLeave={() => setHoveredPreset(null)}
                onClick={p.onClick}
              >
                <span className="se-preset-ico">
                  {p.staged ? <Check size={14} /> : <Icon size={14} />}
                </span>
                <div className="se-preset-text">
                  <span className="se-preset-name">{p.name}</span>
                  <span className="se-preset-desc">{p.desc}</span>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Clean Split: Export Formats + Automatic Backups */}
      <div className="se-split-flat">
        <section className="se-flat-section">
          <div className="se-flat-head">
            <div>
              <h3>Import &amp; Export</h3>
              <p>Cross-platform containers with automatic checksum signing.</p>
            </div>
          </div>
          <div className="se-compact-actions">
            <button type="button" className="se-compact-row" onClick={onImportFile}>
              <Upload size={14} />
              <span>Import Save / ZIP Archive</span>
            </button>
            <button type="button" className="se-compact-row" onClick={() => onExportTarget('pcport')}>
              <Download size={14} />
              <span>Export PC Port (.zip · ASAV v2)</span>
            </button>
            <button type="button" className="se-compact-row" onClick={() => onExportTarget('xbox')}>
              <Download size={14} />
              <span>Export Xbox Series (.zip)</span>
            </button>
            <button type="button" className="se-compact-row" onClick={() => onExportTarget('ps5-file')}>
              <Download size={14} />
              <span>Export PS5 Save (.zip)</span>
            </button>
          </div>
        </section>

        <section className="se-flat-section">
          <div className="se-flat-head">
            <div>
              <h3>Safety Backups</h3>
              <p>Created automatically before every PC write.</p>
            </div>
            <PillBadge tone="green">
              <ShieldCheck size={11} /> {backups.length}
            </PillBadge>
          </div>
          {backups.length === 0 ? (
            <div className="se-empty-inline">
              <Archive size={16} />
              <span>No backups yet — applying edits snapshots your save automatically.</span>
            </div>
          ) : (
            <div className="se-backup-list">
              {backups.slice(0, 4).map((b) => (
                <div key={b.id} className="se-backup-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="se-backup-name" title={b.name}>{b.name}</div>
                    <div className="se-backup-meta">
                      {new Date(b.createdAt).toLocaleString()} · {(b.sizeBytes / 1024).toFixed(0)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    className="se-btn se-btn-ghost se-btn-xs"
                    onClick={() => onRestoreBackup(b)}
                  >
                    <RotateCcw size={12} /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Committed Changes Summary */}
      {slot.changes && slot.changes.length > 0 && (
        <section className="se-flat-section">
          <div className="se-flat-head">
            <div>
              <h3>Committed Buffer Modifications</h3>
              <p>Written into active editing buffer — click Apply to PC in the toolbar to install.</p>
            </div>
            <PillBadge tone="green">
              <CheckCircle2 size={11} /> {slot.changes.length}
            </PillBadge>
          </div>
          <div className="se-changelog-list">
            {slot.changes.map((c, idx) => (
              <div key={idx} className="se-changelog-item">
                <Sparkles size={12} style={{ color: 'var(--se-accent-light)', flexShrink: 0 }} />
                <span className="se-changelog-label">{c.label || c.kind || 'Modification'}</span>
                {c.from !== undefined && c.from !== '' && (
                  <span className="se-changelog-val">
                    {String(c.from)} → {String(c.to ?? 'done')}
                  </span>
                )}
                {c.count && c.count > 1 && <PillBadge tone="purple">×{c.count}</PillBadge>}
              </div>
            ))}
          </div>
        </section>
      )}
    </motion.div>
  );
};
