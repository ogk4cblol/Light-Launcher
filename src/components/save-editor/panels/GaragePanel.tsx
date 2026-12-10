import React, { useMemo, useState } from 'react';
import { Building, Car, Gauge, MoreVertical, Plus, Sparkles, Tag, Trash2, Wrench } from 'lucide-react';
import { ContextMenuItem } from '../../ui/ContextMenu';
import { CustomSelect } from '../../ui/CustomSelect';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';
import { GarageData, GarageVehicle, PendingPatch } from '../types';

interface GaragePanelProps {
  garage: GarageData | null;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onOpenContextMenu: (x: number, y: number, items: ContextMenuItem[]) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const GaragePanel: React.FC<GaragePanelProps> = ({
  garage,
  pending,
  onUpdatePending,
  onOpenContextMenu,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<'owned' | 'spawner' | 'standouts' | 'properties'>('owned');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [targetSpot, setTargetSpot] = useState<string>('');
  const [customPlate, setCustomPlate] = useState<string>('');
  const [plateDrafts, setPlateDrafts] = useState<Record<string, string>>({});

  const freeSpotOptions = useMemo(() => {
    const spots = (garage?.spots || []).filter((s) => s.free);
    return [
      { value: '', label: 'Auto-assign free garage spot', description: 'Lets the engine choose the best available bay' },
      ...spots.map((s) => ({
        value: s.id,
        label: s.label,
        description: `${s.garage} · Bay ${s.id.split(':').pop()}`,
        badge: s.experimental ? 'Exp' : 'Free'
      }))
    ];
  }, [garage?.spots]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of garage?.catalogue || []) {
      if (c.class) set.add(c.class);
    }
    return [
      { value: 'ALL', label: 'All Vehicle Classes' },
      ...Array.from(set)
        .sort()
        .map((c) => ({ value: c, label: c }))
    ];
  }, [garage?.catalogue]);

  const filteredCatalogue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (garage?.catalogue || [])
      .filter((c) => classFilter === 'ALL' || c.class === classFilter)
      .filter((c) => !q || String(c.label ?? '').toLowerCase().includes(q) || String(c.class ?? '').toLowerCase().includes(q))
      .slice(0, 120);
  }, [garage?.catalogue, classFilter, search]);

  const filteredStandouts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (garage?.standouts || [])
      .filter((s) => !q || String(s.name ?? '').toLowerCase().includes(q) || String(s.model ?? '').toLowerCase().includes(q))
      .slice(0, 100);
  }, [garage?.standouts, search]);

  const stageAddVehicle = (model: string, label: string, standout?: string) => {
    const cleanPlate = customPlate.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 8);
    onUpdatePending((prev) => ({
      ...prev,
      garage: {
        ...prev.garage,
        add: [
          ...prev.garage.add,
          {
            model,
            ...(targetSpot ? { spot: targetSpot } : {}),
            ...(cleanPlate ? { plate: cleanPlate } : {}),
            ...(standout ? { standout } : {}),
            record: 'auto'
          }
        ]
      }
    }));
    onNotify(`Staged "${label}" to be added to your garage.`, 'success');
  };

  const stageUpgradeVehicle = (v: GarageVehicle, upgList: string[]) => {
    if (!v.key) {
      onNotify('This storage vehicle has no garage record ID for upgrades.', 'warning');
      return;
    }
    onUpdatePending((prev) => {
      const rest = prev.garage.upgrades.filter((u) => u.key !== v.key);
      return {
        ...prev,
        garage: { ...prev.garage, upgrades: [...rest, { key: v.key!, add: upgList }] }
      };
    });
    onNotify(`Staged ${upgList.join(', ')} upgrades for ${v.label}.`, 'success');
  };

  const stageRemoveVehicle = (v: GarageVehicle) => {
    const id = v.key || (v.guid ? `guid:${v.guid}` : v.spot || '');
    if (!id) return;
    onUpdatePending((prev) => ({
      ...prev,
      garage: { ...prev.garage, remove: Array.from(new Set([...prev.garage.remove, id])) }
    }));
    onNotify(`Staged removal of ${v.label}.`, 'warning');
  };

  const stagePlateChange = (v: GarageVehicle, nextPlate: string) => {
    if (!v.key) return;
    const clean = nextPlate.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 8);
    setPlateDrafts((d) => ({ ...d, [v.key!]: clean }));
    onUpdatePending((prev) => {
      const rest = prev.garage.plates.filter((p) => p.key !== v.key);
      if (!clean || clean === (v.plate || '')) return { ...prev, garage: { ...prev.garage, plates: rest } };
      return {
        ...prev,
        garage: { ...prev.garage, plates: [...rest, { key: v.key!, from: v.plate || '', to: clean }] }
      };
    });
  };

  const openVehicleMenu = (e: React.MouseEvent, v: GarageVehicle) => {
    e.preventDefault();
    const items: ContextMenuItem[] = [
      {
        id: 'max-perf',
        label: 'Stage Full Performance (Turbo + Trans + Nitrous)',
        icon: <Gauge size={14} />,
        disabled: !v.key,
        onSelect: () => stageUpgradeVehicle(v, ['turbo', 'transmission', 'nitrous'])
      },
      {
        id: 'turbo',
        label: 'Stage Turbo Upgrade',
        icon: <Wrench size={14} />,
        disabled: !v.key,
        onSelect: () => stageUpgradeVehicle(v, ['turbo'])
      },
      {
        id: 'remove',
        label: 'Remove Vehicle from Garage',
        icon: <Trash2 size={14} />,
        danger: true,
        dividerBefore: true,
        onSelect: () => stageRemoveVehicle(v)
      }
    ];
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || Math.round(rect.right - 220);
    const y = e.clientY || Math.round(rect.bottom + 4);
    onOpenContextMenu(x, y, items);
  };

  if (!garage) {
    return <div className="se-empty-inline"><span>Loading vehicle garage and properties...</span></div>;
  }

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Vehicle Garage &amp; Properties</h2>
          <p className="se-view-sub">
            Customize plates, add Turbo/Transmission/Nitrous, spawn from {garage.catalogue.length} vehicles or{' '}
            {(garage.standouts || []).length} standout presets, and unlock garages. Right-click any vehicle for quick actions.
          </p>
        </div>
        <div className="se-seg-tabs">
          <button type="button" className={`se-seg-tab ${subTab === 'owned' ? 'active' : ''}`} onClick={() => setSubTab('owned')}>
            Owned ({garage.vehicles.length})
          </button>
          <button type="button" className={`se-seg-tab ${subTab === 'spawner' ? 'active' : ''}`} onClick={() => setSubTab('spawner')}>
            Catalog ({garage.catalogue.length})
          </button>
          <button type="button" className={`se-seg-tab ${subTab === 'standouts' ? 'active' : ''}`} onClick={() => setSubTab('standouts')}>
            Standouts ({(garage.standouts || []).length})
          </button>
          <button type="button" className={`se-seg-tab ${subTab === 'properties' ? 'active' : ''}`} onClick={() => setSubTab('properties')}>
            Properties ({garage.properties.length})
          </button>
        </div>
      </div>

      {subTab === 'owned' && (
        <StudioCard
          title="Owned Vehicles"
          subtitle={`${garage.freeSpots ?? 0} free garage spots · ${pending.garage.add.length} new vehicle(s) staged`}
        >
          <div className="se-vehicle-grid">
            {garage.vehicles.map((v, i) => {
              const removeId = v.key || (v.guid ? `guid:${v.guid}` : v.spot || '');
              const isRemoving = removeId ? pending.garage.remove.includes(removeId) : false;
              const stagedUpg = v.key ? pending.garage.upgrades.find((u) => u.key === v.key) : undefined;
              const plateVal = (v.key && plateDrafts[v.key] !== undefined) ? plateDrafts[v.key] : (v.plate || '');

              return (
                <div
                  key={`${v.model}-${v.guid || i}`}
                  className={`se-vehicle-card ${isRemoving ? 'removing' : ''} ${stagedUpg ? 'staged' : ''}`}
                  onContextMenu={(e) => openVehicleMenu(e, v)}
                >
                  <div className="se-vehicle-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <span className="se-vehicle-ico"><Car size={17} /></span>
                      <div>
                        <div className="se-vehicle-title">{v.label}</div>
                        <div className="se-vehicle-sub">{v.where} · {v.storage || 'garage'}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="se-icon-btn"
                      onClick={(e) => openVehicleMenu(e, v)}
                      title="Vehicle actions"
                    >
                      <MoreVertical size={15} />
                    </button>
                  </div>

                  <div className="se-vehicle-badges">
                    {v.tracked && <PillBadge tone="purple">Tracked</PillBadge>}
                    {v.modded && <PillBadge tone="green">Modified</PillBadge>}
                    {stagedUpg && <PillBadge tone="purple">+ {stagedUpg.add.join(', ')}</PillBadge>}
                    {isRemoving && <PillBadge tone="red">Staged Removal</PillBadge>}
                  </div>

                  {v.key && (
                    <div className="se-plate-editor">
                      <Tag size={13} style={{ color: 'var(--se-text-muted)' }} />
                      <input
                        type="text"
                        className="se-plate-input"
                        maxLength={8}
                        placeholder="PLATE..."
                        value={plateVal}
                        onChange={(e) => stagePlateChange(v, e.target.value)}
                      />
                      <button
                        type="button"
                        className="se-btn se-btn-ghost se-btn-sm"
                        onClick={() => stageUpgradeVehicle(v, ['turbo', 'transmission', 'nitrous'])}
                      >
                        <Sparkles size={12} /> Max Tune
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </StudioCard>
      )}

      {(subTab === 'spawner' || subTab === 'standouts') && (
        <StudioCard
          title={subTab === 'spawner' ? 'Vehicle Catalog Spawner' : 'Curated Standout Vehicles'}
          subtitle="Pick a target garage spot and optional custom plate, then add any vehicle."
        >
          <div className="se-spawner-toolbar">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder={subTab === 'spawner' ? 'Search 333 models (e.g. Banshee, Cheetah, Buffalo)...' : 'Search standout builds...'}
              style={{ flex: 1, minWidth: 220 }}
            />
            {subTab === 'spawner' && (
              <CustomSelect
                searchable
                value={classFilter}
                options={classOptions}
                onChange={setClassFilter}
                style={{ width: 220 }}
              />
            )}
            <CustomSelect
              value={targetSpot}
              options={freeSpotOptions}
              onChange={setTargetSpot}
              style={{ width: 260 }}
            />
            <input
              type="text"
              className="se-input"
              maxLength={8}
              placeholder="Custom Plate"
              value={customPlate}
              onChange={(e) => setCustomPlate(e.target.value.toUpperCase())}
              style={{ width: 130, textTransform: 'uppercase', letterSpacing: '0.1em' }}
            />
          </div>

          <div className="se-catalog-grid">
            {subTab === 'spawner'
              ? filteredCatalogue.map((c) => (
                  <div key={c.model} className="se-catalog-item">
                    <div style={{ minWidth: 0 }}>
                      <div className="se-catalog-name">{c.label}</div>
                      <div className="se-catalog-sub">{c.class || 'Vehicle'} · 0x{c.model}</div>
                    </div>
                    <button
                      type="button"
                      className="se-btn se-btn-primary se-btn-sm"
                      onClick={() => stageAddVehicle(c.model, c.label)}
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>
                ))
              : filteredStandouts.map((s) => (
                  <div key={`${s.model}-${s.preset}`} className="se-catalog-item">
                    <div style={{ minWidth: 0 }}>
                      <div className="se-catalog-name">{s.name}</div>
                      <div className="se-catalog-sub">Preset {s.preset}{s.plate ? ` · Plate ${s.plate}` : ''}</div>
                    </div>
                    <button
                      type="button"
                      className="se-btn se-btn-primary se-btn-sm"
                      onClick={() => stageAddVehicle(s.model, s.name, s.preset)}
                    >
                      <Plus size={13} /> Spawn
                    </button>
                  </div>
                ))}
          </div>
        </StudioCard>
      )}

      {subTab === 'properties' && (
        <StudioCard
          title="Garages & Real Estate Properties"
          subtitle="Unlock additional garages and safehouses to expand your vehicle storage capacity."
          actions={
            <button
              type="button"
              className="se-btn se-btn-primary se-btn-sm"
              onClick={() => {
                const unowned = garage.properties.filter((p) => !p.owned && !p.experimental).map((p) => p.id);
                onUpdatePending((prev) => ({
                  ...prev,
                  garage: { ...prev.garage, propertiesGive: Array.from(new Set([...prev.garage.propertiesGive, ...unowned])) }
                }));
                onNotify(`Staged ${unowned.length} standard properties for ownership.`, 'success');
              }}
            >
              <Building size={13} /> Unlock All Standard Properties
            </button>
          }
        >
          <div className="se-prop-grid">
            {garage.properties.map((p) => {
              const staged = pending.garage.propertiesGive.includes(p.id);
              return (
                <div key={p.id} className={`se-prop-card ${p.owned ? 'owned' : ''} ${staged ? 'staged' : ''}`}>
                  <div>
                    <div className="se-prop-name">{p.name || p.label}</div>
                    <div className="se-prop-sub">{p.kind} · {p.id}</div>
                  </div>
                  {p.owned ? (
                    <PillBadge tone="green">Owned</PillBadge>
                  ) : (
                    <button
                      type="button"
                      className={`se-btn ${staged ? 'se-btn-success' : 'se-btn-ghost'} se-btn-sm`}
                      onClick={() =>
                        onUpdatePending((prev) => {
                          const cur = new Set(prev.garage.propertiesGive);
                          if (cur.has(p.id)) cur.delete(p.id);
                          else cur.add(p.id);
                          return { ...prev, garage: { ...prev.garage, propertiesGive: Array.from(cur) } };
                        })
                      }
                    >
                      {staged ? 'Staged ✓' : 'Unlock'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </StudioCard>
      )}
    </div>
  );
};
