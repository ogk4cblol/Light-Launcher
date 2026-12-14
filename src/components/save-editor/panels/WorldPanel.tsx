import React, { useMemo, useState } from 'react';
import {
  Clock,
  Compass,
  Dumbbell,
  Heart,
  MapPin,
  Phone,
  Radio,
  Shield,
  Sparkles,
  Sun,
  Moon,
  Sunrise,
  Sunset
} from 'lucide-react';
import { CustomSelect } from '../../ui/CustomSelect';
import { PillBadge, StudioCard } from '../../ui/StudioPrimitives';
import { saveEditorClient } from '../SaveEditorClient';
import { PendingPatch, WorldData } from '../types';

interface WorldPanelProps {
  world: WorldData | null;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const WorldPanel: React.FC<WorldPanelProps> = ({ world, pending, onUpdatePending, onNotify }) => {
  const [selectedSpot, setSelectedSpot] = useState<string>('');
  const [customX, setCustomX] = useState<string>(String(Math.round(world?.teleport?.current?.x ?? -1365)));
  const [customY, setCustomY] = useState<string>(String(Math.round(world?.teleport?.current?.y ?? 373)));
  const [customZ, setCustomZ] = useState<string>(String(Math.round(world?.teleport?.current?.z ?? 5)));
  const [groundBusy, setGroundBusy] = useState(false);

  const wPatch = pending.world as Record<string, unknown>;
  const timePatch = (wPatch.time as { hour: number; minute: number } | undefined) || null;
  const curHour = timePatch ? timePatch.hour : world?.clock?.hour ?? 12;
  const curMin = timePatch ? timePatch.minute : world?.clock?.minute ?? 0;

  const curHealth = typeof wPatch.health === 'number' ? wPatch.health : Math.round(world?.health ?? 100);
  const maxHealth = world?.healthMax || 250;
  const armourFull = wPatch.armour === 'full';
  const fogRevealed = wPatch.fog === 'known';

  const spotOptions = useMemo(() => {
    return (world?.teleport?.spots || []).map((s) => ({
      value: s.id,
      label: s.label,
      description: `${s.area} (${Math.round(s.x)}, ${Math.round(s.y)}, ${Math.round(s.z)})`,
      badge: s.kind || undefined
    }));
  }, [world?.teleport?.spots]);

  const setTime = (hour: number, minute: number) => {
    onUpdatePending((prev) => ({
      ...prev,
      world: { ...prev.world, time: { hour, minute } }
    }));
  };

  const setCharPlayerEdit = (who: 'lucia' | 'jason', patch: Record<string, unknown>) => {
    onUpdatePending((prev) => {
      const existing = (prev.world[who] as Record<string, unknown>) || {};
      return {
        ...prev,
        world: { ...prev.world, [who]: { ...existing, ...patch } }
      };
    });
  };

  const setCharCapacity = (who: 'lucia' | 'jason', capKey: string, val: number) => {
    onUpdatePending((prev) => {
      const growth = ((prev.world.growth as Record<string, Record<string, number>>) || {});
      return {
        ...prev,
        world: {
          ...prev.world,
          growth: {
            ...growth,
            [who]: { ...(growth[who] || {}), [capKey]: val }
          }
        }
      };
    });
  };

  const setCharLevel = (who: 'lucia' | 'jason', lvlKey: string, val: number) => {
    onUpdatePending((prev) => {
      const levels = ((prev.world.levels as Record<string, Record<string, number>>) || {});
      return {
        ...prev,
        world: {
          ...prev.world,
          levels: {
            ...levels,
            [who]: { ...(levels[who] || {}), [lvlKey]: val }
          }
        }
      };
    });
  };

  const handleLookupGround = async () => {
    const x = Number(customX);
    const y = Number(customY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      onNotify('Enter valid numeric X and Y coordinates first.', 'warning');
      return;
    }
    setGroundBusy(true);
    try {
      const res = await saveEditorClient.getTeleportGround(x, y);
      if (res.problem) {
        onNotify(`Ground check warning: ${res.problem}`, 'warning');
      } else if (typeof res.z === 'number') {
        setCustomZ(res.z.toFixed(2));
        onUpdatePending((prev) => ({
          ...prev,
          world: { ...prev.world, teleport: { marker: { x, y } } }
        }));
        onNotify(`Staged map teleport to (${x}, ${y}) at ground Z=${res.z.toFixed(1)}m.`, 'success');
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setGroundBusy(false);
    }
  };

  if (!world) {
    return (
      <div className="se-empty-inline">
        <span>Loading world and character state...</span>
      </div>
    );
  }

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Characters &amp; World State</h2>
          <p className="se-view-sub">
            Tune time of day, player vitals, character skills, fitness levels, map exploration, radio, contacts, and spawn position.
          </p>
        </div>
      </div>

      {/* Row 1: Clock + Vitals */}
      <div className="se-two-col">
        <StudioCard
          title="World Clock"
          subtitle="Adjust in-game hour and minute while preserving save timers and cooldowns."
          badge={
            <PillBadge tone="purple">
              <Clock size={12} /> {String(curHour).padStart(2, '0')}:{String(curMin).padStart(2, '0')}
            </PillBadge>
          }
        >
          <div className="se-preset-chips" style={{ marginBottom: 14 }}>
            <button type="button" className="se-chip" onClick={() => setTime(6, 30)}>
              <Sunrise size={13} /> Dawn (06:30)
            </button>
            <button type="button" className="se-chip" onClick={() => setTime(12, 0)}>
              <Sun size={13} /> Noon (12:00)
            </button>
            <button type="button" className="se-chip" onClick={() => setTime(18, 45)}>
              <Sunset size={13} /> Golden Hour (18:45)
            </button>
            <button type="button" className="se-chip" onClick={() => setTime(23, 30)}>
              <Moon size={13} /> Midnight (23:30)
            </button>
          </div>
          <div className="se-inline-fields">
            <label className="se-field-col">
              <span>Hour (0–23)</span>
              <div className="se-stepper-field">
                <button
                  type="button"
                  className="se-step-btn"
                  aria-label="Previous hour"
                  onClick={() => setTime((curHour + 23) % 24, curMin)}
                >
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  className="se-stepper-input"
                  value={String(curHour)}
                  onChange={(e) => {
                    const v = Number(e.target.value.replace(/[^\d]/g, '')) || 0;
                    setTime(Math.max(0, Math.min(23, v)), curMin);
                  }}
                />
                <button
                  type="button"
                  className="se-step-btn"
                  aria-label="Next hour"
                  onClick={() => setTime((curHour + 1) % 24, curMin)}
                >
                  +
                </button>
              </div>
            </label>
            <label className="se-field-col">
              <span>Minute (0–59)</span>
              <div className="se-stepper-field">
                <button
                  type="button"
                  className="se-step-btn"
                  aria-label="Previous minute"
                  onClick={() => setTime(curHour, (curMin + 59) % 60)}
                >
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  className="se-stepper-input"
                  value={String(curMin)}
                  onChange={(e) => {
                    const v = Number(e.target.value.replace(/[^\d]/g, '')) || 0;
                    setTime(curHour, Math.max(0, Math.min(59, v)));
                  }}
                />
                <button
                  type="button"
                  className="se-step-btn"
                  aria-label="Next minute"
                  onClick={() => setTime(curHour, (curMin + 1) % 60)}
                >
                  +
                </button>
              </div>
            </label>
          </div>
        </StudioCard>

        <StudioCard
          title="Health & Armor Vitals"
          subtitle="Restore active character health up to overpowered max and top off body armor."
        >
          <div className="se-slider-row">
            <div className="se-slider-label">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Heart size={14} style={{ color: '#f87171' }} /> Player Health
              </span>
              <span className="se-tabular">{curHealth} / {maxHealth}</span>
            </div>
            <input
              type="range"
              className="se-range"
              min={1}
              max={maxHealth}
              value={curHealth}
              onChange={(e) =>
                onUpdatePending((prev) => ({
                  ...prev,
                  world: { ...prev.world, health: Number(e.target.value) }
                }))
              }
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, gap: 10 }}>
            <div style={{ fontSize: 13, color: 'var(--se-text-secondary)', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Shield size={15} style={{ color: '#60a5fa' }} />
              Body Armor: {armourFull ? 'Staged Full Refill' : `${Math.round(world.armour || 0)} / ${Math.round(world.armourMax || 0)}`}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() =>
                  onUpdatePending((prev) => ({
                    ...prev,
                    world: { ...prev.world, health: maxHealth, armour: 'full' }
                  }))
                }
              >
                <Sparkles size={13} /> Max Health &amp; Armor
              </button>
            </div>
          </div>
        </StudioCard>
      </div>

      {/* Row 2: Character Skills, Levels, Capacities */}
      <div className="se-two-col">
        {(['lucia', 'jason'] as const).map((who) => {
          const pChar = world.player?.characters?.find((c) => c.key === who);
          const lvlChar = world.levels?.characters?.find((c) => c.key === who);
          const capChar = world.growth?.characters?.find((c) => c.key === who);
          const stagedChar = (wPatch[who] as Record<string, unknown>) || {};
          const stagedCaps = ((wPatch.growth as Record<string, Record<string, number>>)?.[who]) || {};
          const stagedLvls = ((wPatch.levels as Record<string, Record<string, number>>)?.[who]) || {};

          return (
            <StudioCard
              key={who}
              title={pChar?.name || (who === 'lucia' ? 'Lucia' : 'Jason')}
              subtitle="Skills, fitness levels, and stat capacities"
              actions={
                <button
                  type="button"
                  className="se-btn se-btn-primary se-btn-sm"
                  onClick={() => {
                    setCharPlayerEdit(who, { skills: 99, meter: 'full', vest: true });
                    if (capChar?.capacities) {
                      for (const [ck, cObj] of Object.entries(capChar.capacities)) {
                        setCharCapacity(who, ck, cObj.max || 100);
                      }
                    }
                    if (lvlChar?.levels) {
                      for (const [lk, lObj] of Object.entries(lvlChar.levels)) {
                        setCharLevel(who, lk, lObj.max || 4);
                      }
                    }
                    onNotify(`Staged max skills, levels, and capacities for ${pChar?.name || who}.`, 'success');
                  }}
                >
                  <Dumbbell size={13} /> Max All Stats
                </button>
              }
            >
              <div className="se-stat-pill-row" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className={`se-chip ${stagedChar.skills === 99 ? 'se-chip-active' : ''}`}
                  onClick={() => setCharPlayerEdit(who, { skills: 99 })}
                >
                  All Skills → 99
                </button>
                <button
                  type="button"
                  className={`se-chip ${stagedChar.meter === 'full' ? 'se-chip-active' : ''}`}
                  onClick={() => setCharPlayerEdit(who, { meter: 'full' })}
                >
                  Special Meter → Full
                </button>
                <button
                  type="button"
                  className={`se-chip ${stagedChar.vest === true ? 'se-chip-active' : ''}`}
                  onClick={() => setCharPlayerEdit(who, { vest: true })}
                >
                  Equip Tactical Vest
                </button>
              </div>

              {capChar?.capacities && (
                <div className="se-mini-bars">
                  {Object.entries(capChar.capacities).map(([ck, cObj]) => {
                    const val = stagedCaps[ck] ?? cObj.value;
                    return (
                      <div key={ck} className="se-slider-row">
                        <div className="se-slider-label">
                          <span>{cObj.label}</span>
                          <span className="se-tabular">{val} / {cObj.max}</span>
                        </div>
                        <input
                          type="range"
                          className="se-range"
                          min={0}
                          max={cObj.max}
                          value={val}
                          onChange={(e) => setCharCapacity(who, ck, Number(e.target.value))}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {lvlChar?.levels && Object.keys(lvlChar.levels).length > 0 && (
                <div className="se-level-grid" style={{ marginTop: 14 }}>
                  {Object.entries(lvlChar.levels).map(([lk, lObj]) => {
                    const val = stagedLvls[lk] ?? lObj.value;
                    return (
                      <div key={lk} className="se-level-chip">
                        <span className="se-level-name">{lk}</span>
                        <div className="se-level-dots">
                          {Array.from({ length: lObj.max + 1 }, (_, n) => (
                            <button
                              key={n}
                              type="button"
                              className={`se-lvl-btn ${val === n ? 'active' : ''}`}
                              onClick={() => setCharLevel(who, lk, n)}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </StudioCard>
          );
        })}
      </div>

      {/* Row 3: Map Fog, Radio, Contacts, Teleport */}
      <div className="se-two-col">
        <StudioCard
          title="Map Exploration, Radio & Contacts"
          subtitle="Unlock fog of war, radio dials, and missing phone contacts."
        >
          <div className="se-utility-rows">
            {world.fog && (
              <div className="se-util-row">
                <div>
                  <div className="se-util-title">
                    <Compass size={15} /> Map Fog of War
                  </div>
                  <div className="se-util-sub">
                    {world.fog.regions} of {world.fog.known} regions discovered ({world.fog.missing} hidden)
                  </div>
                </div>
                <button
                  type="button"
                  className={`se-btn ${fogRevealed ? 'se-btn-success' : 'se-btn-primary'} se-btn-sm`}
                  onClick={() =>
                    onUpdatePending((prev) => ({
                      ...prev,
                      world: { ...prev.world, fog: 'known' }
                    }))
                  }
                >
                  {fogRevealed ? 'Staged Reveal All' : 'Reveal Full Map'}
                </button>
              </div>
            )}

            {world.radio && (
              <div className="se-util-row">
                <div>
                  <div className="se-util-title">
                    <Radio size={15} /> Radio Stations
                  </div>
                  <div className="se-util-sub">
                    {(world.radio.stations || []).length} total stations ·{' '}
                    {(world.radio.stations || []).filter((s) => s.locked > 0).length} locked
                  </div>
                </div>
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  onClick={() => {
                    onUpdatePending((prev) => ({
                      ...prev,
                      world: { ...prev.world, radio: { unlock: 'all' } }
                    }));
                    onNotify('Staged unlock for all radio stations.', 'success');
                  }}
                >
                  Unlock All Stations
                </button>
              </div>
            )}

            {world.news && (
              <div className="se-util-row">
                <div>
                  <div className="se-util-title">Phone News</div>
                  <div className="se-util-sub">
                    {world.news.articles} published · {world.news.unread} unread
                  </div>
                </div>
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  disabled={!world.news.canMarkRead}
                  onClick={() => {
                    onUpdatePending((prev) => ({
                      ...prev,
                      world: { ...prev.world, news: { read: 'all' } }
                    }));
                    onNotify('Staged marking published news articles as read.', 'success');
                  }}
                >
                  Mark Articles Read
                </button>
              </div>
            )}

            {world.contacts && (
              <div className="se-util-row">
                <div>
                  <div className="se-util-title">
                    <Phone size={15} /> Phone Contacts
                  </div>
                  <div className="se-util-sub">
                    {world.contacts.onPhones} on phones · {(world.contacts.add || []).length} addable ·{' '}
                    {(world.contacts.restore || []).length} restorable
                  </div>
                </div>
                <button
                  type="button"
                  className="se-btn se-btn-ghost se-btn-sm"
                  disabled={(world.contacts.add || []).length === 0 && (world.contacts.restore || []).length === 0}
                  onClick={() => {
                    onUpdatePending((prev) => ({
                      ...prev,
                      world: {
                        ...prev.world,
                        contacts: {
                          restore: (world.contacts?.restore || []).map((c) => c.id),
                          add: (world.contacts?.add || []).map((c) => c.id)
                        }
                      }
                    }));
                    onNotify('Staged all available phone contacts.', 'success');
                  }}
                >
                  Add &amp; Restore All
                </button>
              </div>
            )}
          </div>
        </StudioCard>

        <StudioCard
          title="Spawn Teleport Studio"
          subtitle="Move your load-in coordinates to a curated spot or custom map coordinates."
          badge={<PillBadge tone="amber">Experimental</PillBadge>}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="se-field-label">Curated Map Locations</label>
              <CustomSelect
                searchable
                value={selectedSpot}
                options={spotOptions}
                placeholder="Choose a saved landmark or safehouse..."
                onChange={(val) => {
                  setSelectedSpot(val);
                  const found = world.teleport?.spots?.find((s) => s.id === val);
                  if (found) {
                    setCustomX(found.x.toFixed(1));
                    setCustomY(found.y.toFixed(1));
                    setCustomZ(found.z.toFixed(1));
                    onUpdatePending((prev) => ({
                      ...prev,
                      world: { ...prev.world, teleport: { spot: val } }
                    }));
                    onNotify(`Staged teleport to ${found.label} (${found.area}).`, 'info');
                  }
                }}
              />
            </div>

            <div className="se-inline-fields">
              <label className="se-field-col">
                <span>X Coord</span>
                <input className="se-input" value={customX} onChange={(e) => setCustomX(e.target.value)} />
              </label>
              <label className="se-field-col">
                <span>Y Coord</span>
                <input className="se-input" value={customY} onChange={(e) => setCustomY(e.target.value)} />
              </label>
              <label className="se-field-col">
                <span>Z Height</span>
                <input className="se-input" value={customZ} onChange={(e) => setCustomZ(e.target.value)} />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="se-btn se-btn-primary se-btn-sm"
                disabled={groundBusy}
                onClick={handleLookupGround}
              >
                <MapPin size={13} /> {groundBusy ? 'Resolving Ground...' : 'Snap to Ground & Stage'}
              </button>
              <button
                type="button"
                className="se-btn se-btn-ghost se-btn-sm"
                onClick={() => {
                  const x = Number(customX);
                  const y = Number(customY);
                  const z = Number(customZ);
                  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
                  onUpdatePending((prev) => ({
                    ...prev,
                    world: { ...prev.world, teleport: { custom: { x, y, z } } }
                  }));
                  onNotify(`Staged exact custom coordinates (${x}, ${y}, ${z}).`, 'info');
                }}
              >
                Use Exact X/Y/Z
              </button>
            </div>
          </div>
        </StudioCard>
      </div>
    </div>
  );
};
