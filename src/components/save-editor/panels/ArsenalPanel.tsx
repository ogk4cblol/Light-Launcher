import React, { useMemo, useState } from 'react';
import { Check, Crosshair, PackagePlus, Plus, Shield, Sparkles } from 'lucide-react';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';
import { PendingPatch, SlotDetailData } from '../types';

interface ArsenalPanelProps {
  detail: SlotDetailData | null;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ArsenalPanel: React.FC<ArsenalPanelProps> = ({ detail, pending, onUpdatePending, onNotify }) => {
  const [charKey, setCharKey] = useState<'lucia' | 'jason'>('lucia');
  const [query, setQuery] = useState('');

  const invIndex = charKey === 'lucia' ? 0 : 1;
  const charWeapons = useMemo(
    () => (detail?.weapons || []).filter((w) => w.inv === invIndex),
    [detail?.weapons, invIndex]
  );
  const ownedIds = useMemo(() => new Set(charWeapons.map((w) => w.id)), [charWeapons]);
  const charAmmo = useMemo(
    () => (detail?.ammo || []).filter((a) => a.inv === invIndex),
    [detail?.ammo, invIndex]
  );

  const gunChar = detail?.guns?.characters?.find((c) => c.key === charKey);
  const offeredGuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = gunChar?.offered || [];
    if (!q) return list;
    return list.filter(
      (g) =>
        String(g.label ?? '').toLowerCase().includes(q) ||
        String(g.name ?? '').toLowerCase().includes(q) ||
        (g.kind && String(g.kind).toLowerCase().includes(q))
    );
  }, [gunChar?.offered, query]);

  const missingChar = detail?.missingAmmo?.characters?.find((c) => c.key === charKey);
  const consChar = detail?.consumables?.characters?.find((c) => c.key === charKey);

  const stagedGuns = new Set(pending.guns[charKey]);

  const toggleAddGun = (id: string) => {
    onUpdatePending((prev) => {
      const cur = new Set(prev.guns[charKey]);
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
      return { ...prev, guns: { ...prev.guns, [charKey]: Array.from(cur) } };
    });
  };

  const addAllStandardGuns = () => {
    const toAdd = (gunChar?.offered || []).filter((g) => !ownedIds.has(g.id)).map((g) => g.id);
    if (toAdd.length === 0) {
      onNotify(`${charKey === 'lucia' ? 'Lucia' : 'Jason'} already owns all standard weapons.`, 'info');
      return;
    }
    onUpdatePending((prev) => ({
      ...prev,
      guns: { ...prev.guns, [charKey]: Array.from(new Set([...prev.guns[charKey], ...toAdd])) }
    }));
    onNotify(`Staged ${toAdd.length} weapons for ${charKey === 'lucia' ? 'Lucia' : 'Jason'}.`, 'success');
  };

  const setAmmoValue = (inv: number, idx: number, orig: number, next: number) => {
    const key = `${inv}:${idx}`;
    onUpdatePending((prev) => {
      const nextAmmo = { ...prev.ammo };
      if (next === orig) delete nextAmmo[key];
      else nextAmmo[key] = { inv, idx, value: orig, newValue: next };
      return { ...prev, ammo: nextAmmo };
    });
  };

  const maxAllCharAmmo = () => {
    onUpdatePending((prev) => {
      const nextAmmo = { ...prev.ammo };
      for (const a of charAmmo) {
        if (a.value < a.max) nextAmmo[`${a.inv}:${a.idx}`] = { inv: a.inv, idx: a.idx, value: a.value, newValue: a.max };
      }
      return {
        ...prev,
        ammo: nextAmmo,
        missingAmmo: { ...prev.missingAmmo, [charKey]: 'all' },
        consumables: { ...prev.consumables, [charKey]: 'all' }
      };
    });
    onNotify(`Staged full ammo, missing ammo types, and max consumables for ${charKey === 'lucia' ? 'Lucia' : 'Jason'}.`, 'success');
  };

  if (!detail) {
    return <div className="se-empty-inline"><span>Loading arsenal and ammo data...</span></div>;
  }

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Arsenal, Ammo &amp; Consumables</h2>
          <p className="se-view-sub">
            Manage owned firearms, unlock catalog weapons, top off every ammo reserve, and restock medical/tactical consumables.
          </p>
        </div>
        <div className="se-seg-tabs">
          <button
            type="button"
            className={`se-seg-tab ${charKey === 'lucia' ? 'active' : ''}`}
            onClick={() => setCharKey('lucia')}
          >
            Lucia
          </button>
          <button
            type="button"
            className={`se-seg-tab ${charKey === 'jason' ? 'active' : ''}`}
            onClick={() => setCharKey('jason')}
          >
            Jason
          </button>
        </div>
      </div>

      {/* Ammo & Consumables */}
      <StudioCard
        title="Ammo Stockpile & Consumables"
        subtitle={`${charAmmo.length} active ammo types · ${(missingChar?.missing || []).length} missing types · ${(consChar?.consumables || []).length} consumables`}
        actions={
          <button type="button" className="se-btn se-btn-primary se-btn-sm" onClick={maxAllCharAmmo}>
            <Sparkles size={13} /> Max All Ammo &amp; Consumables
          </button>
        }
      >
        <div className="se-ammo-grid">
          {charAmmo.map((a) => {
            const key = `${a.inv}:${a.idx}`;
            const cur = pending.ammo[key]?.newValue ?? a.value;
            return (
              <div key={key} className={`se-ammo-card ${pending.ammo[key] ? 'staged' : ''}`}>
                <div className="se-slider-label">
                  <span style={{ fontWeight: 600 }}>{a.label}</span>
                  <span className="se-tabular">{cur} / {a.max}</span>
                </div>
                <input
                  type="range"
                  className="se-range"
                  min={1}
                  max={a.max}
                  value={cur}
                  onChange={(e) => setAmmoValue(a.inv, a.idx, a.value, Number(e.target.value))}
                />
              </div>
            );
          })}
          {charAmmo.length === 0 && (
            <div className="se-empty-inline"><span>No active ammo rows yet — click Max All to add missing ammo types.</span></div>
          )}
        </div>

        <div className="se-preset-chips" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`se-chip ${pending.missingAmmo[charKey] === 'all' ? 'se-chip-active' : ''}`}
            onClick={() =>
              onUpdatePending((prev) => ({
                ...prev,
                missingAmmo: {
                  ...prev.missingAmmo,
                  [charKey]: prev.missingAmmo[charKey] === 'all' ? undefined : 'all'
                }
              }))
            }
          >
            <PackagePlus size={13} /> Add {(missingChar?.missing || []).length} Missing Ammo Types
          </button>
          <button
            type="button"
            className={`se-chip ${pending.consumables[charKey] === 'all' ? 'se-chip-active' : ''}`}
            onClick={() =>
              onUpdatePending((prev) => ({
                ...prev,
                consumables: {
                  ...prev.consumables,
                  [charKey]: prev.consumables[charKey] === 'all' ? undefined : 'all'
                }
              }))
            }
          >
            <Shield size={13} /> Refill All Consumables
          </button>
        </div>
      </StudioCard>

      {/* Weapon Catalog */}
      <StudioCard
        title="Weapon Vault"
        subtitle={`${charWeapons.length} owned · ${stagedGuns.size} staged to add`}
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <SearchField value={query} onChange={setQuery} placeholder="Search weapons..." style={{ width: 220 }} />
            <button type="button" className="se-btn se-btn-primary se-btn-sm" onClick={addAllStandardGuns}>
              <Plus size={13} /> Unlock All Standard
            </button>
          </div>
        }
      >
        <div className="se-weapon-grid">
          {offeredGuns.map((g) => {
            const owned = ownedIds.has(g.id) || Boolean(g.owned);
            const staged = stagedGuns.has(g.id);
            return (
              <button
                key={g.id}
                type="button"
                disabled={owned}
                className={`se-weapon-card ${owned ? 'owned' : ''} ${staged ? 'staged' : ''}`}
                onClick={() => !owned && toggleAddGun(g.id)}
              >
                <div className="se-weapon-top">
                  <Crosshair size={14} style={{ color: owned ? '#34d399' : staged ? '#a78bfa' : 'var(--se-text-muted)' }} />
                  <PillBadge tone={owned ? 'green' : staged ? 'purple' : 'neutral'}>
                    {owned ? 'Owned' : staged ? 'Staged +' : 'Add'}
                  </PillBadge>
                </div>
                <div className="se-weapon-name">{g.label}</div>
                <div className="se-weapon-meta">{g.kind || 'Standard Weapon'}</div>
              </button>
            );
          })}
          {offeredGuns.length === 0 && (
            <div className="se-empty-inline">
              <Check size={16} />
              <span>No weapons match your filter.</span>
            </div>
          )}
        </div>
      </StudioCard>
    </div>
  );
};
