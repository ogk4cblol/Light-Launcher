import React, { useMemo, useState } from 'react';
import { Check, Layers, Plus, Scissors, Shirt, Sparkles, Trash2, Wrench } from 'lucide-react';
import { CustomSelect } from '../../ui/CustomSelect';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';
import { ItemsData, PendingPatch, SavedOutfitEntry } from '../types';

interface WardrobePanelProps {
  items: ItemsData | null;
  catalog: Array<{ hash: string; name: string; category?: string; kind?: string; owner?: string }>;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

function outfitDisplayName(o: SavedOutfitEntry): string {
  const base = o.name && String(o.name).trim()
    ? String(o.name).trim()
    : o.num !== undefined && o.num !== null
      ? `Outfit #${o.num}`
      : `Outfit (${o.id})`;
  if (o.variant) return `${base} (${String(o.variant).replace(/_/g, ' ')})`;
  return base;
}

export const WardrobePanel: React.FC<WardrobePanelProps> = ({
  items,
  catalog,
  pending,
  onUpdatePending,
  onNotify
}) => {
  const [charKey, setCharKey] = useState<'lucia' | 'jason'>('lucia');
  const [tab, setTab] = useState<'outfits' | 'catalog' | 'barber' | 'tattoos'>('outfits');
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [testedOnly, setTestedOnly] = useState(false);

  const charItems = items?.characters?.find((c) => c.key === charKey);
  const ownedSet = useMemo(() => new Set(charItems?.have || []), [charItems?.have]);
  const outfitChar = items?.outfits?.characters?.find((c) => c.key === charKey);
  const barberChar = items?.barber?.characters?.find((c) => c.key === charKey);
  const barberOfferMap = useMemo(() => {
    const fromOffer = items?.barber?.offer?.[charKey];
    if (fromOffer && Object.keys(fromOffer).length > 0) return fromOffer;
    return barberChar?.options || {};
  }, [items?.barber?.offer, barberChar?.options, charKey]);
  const invRepairChar = items?.invRepair?.characters?.find((c) => c.key === charKey);

  const charTattooHave = items?.tattoos?.characters?.[charKey]?.have || {};

  const catOptions = useMemo(() => {
    const s = new Set<string>();
    for (const c of catalog) {
      if (c.category) s.add(String(c.category));
    }
    return [{ value: 'ALL', label: 'All Categories' }, ...Array.from(s).sort().map((c) => ({ value: c, label: c }))];
  }, [catalog]);

  const filteredOutfits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = outfitChar?.outfits || [];
    return list
      .filter((o) => !testedOnly || Boolean(o.tested))
      .filter((o) => {
        if (!q) return true;
        const nm = outfitDisplayName(o).toLowerCase();
        const id = String(o.id ?? '').toLowerCase();
        const src = String(o.src ?? '').toLowerCase();
        return nm.includes(q) || id.includes(q) || src.includes(q);
      })
      .slice(0, 140);
  }, [outfitChar?.outfits, query, testedOnly]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog
      .filter((c) => !c.owner || c.owner === charKey || c.owner === 'both')
      .filter((c) => catFilter === 'ALL' || c.category === catFilter)
      .filter(
        (c) =>
          !q ||
          String(c.name ?? '').toLowerCase().includes(q) ||
          String(c.hash ?? '').toLowerCase().includes(q) ||
          String(c.category ?? '').toLowerCase().includes(q)
      )
      .slice(0, 120);
  }, [catalog, charKey, catFilter, query]);

  const charTattoos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items?.tattoos?.offer || [])
      .filter((t) => t.who === charKey)
      .filter((t) => {
        if (!q) return true;
        const nm = String(t.name ?? '').toLowerCase();
        const id = String(t.id ?? '').toLowerCase();
        return nm.includes(q) || id.includes(q);
      })
      .slice(0, 120);
  }, [items?.tattoos?.offer, charKey, query]);

  const stagedOutfitAdds = useMemo(() => new Set(pending.outfits[charKey].add), [pending.outfits, charKey]);
  const stagedItemHashes = useMemo(
    () => new Set(pending.itemsAdd.filter((i) => i.owner === charKey).map((i) => i.item)),
    [pending.itemsAdd, charKey]
  );
  const stagedTattooAdds = useMemo(
    () => new Set(pending.tattoosAdd.filter((i) => i.owner === charKey).map((i) => i.item)),
    [pending.tattoosAdd, charKey]
  );
  const stagedTattooRemoves = useMemo(
    () => new Set(pending.tattoosRemove.filter((i) => i.owner === charKey).map((i) => i.item)),
    [pending.tattoosRemove, charKey]
  );

  const toggleAddOutfit = (id: string, name: string) => {
    onUpdatePending((prev) => {
      const cur = prev.outfits[charKey];
      const exists = cur.add.includes(id);
      const nextAdd = exists ? cur.add.filter((x) => x !== id) : [...cur.add, id];
      return {
        ...prev,
        outfits: {
          ...prev.outfits,
          [charKey]: { ...cur, add: nextAdd }
        }
      };
    });
    onNotify(`Updated saved outfit "${name}" in pending changes.`, 'info');
  };

  const toggleAddItem = (hash: string) => {
    onUpdatePending((prev) => {
      const exists = prev.itemsAdd.some((x) => x.owner === charKey && x.item === hash);
      const next = exists
        ? prev.itemsAdd.filter((x) => !(x.owner === charKey && x.item === hash))
        : [...prev.itemsAdd, { owner: charKey, item: hash }];
      return { ...prev, itemsAdd: next };
    });
  };

  const toggleAddTattoo = (hash: string) => {
    onUpdatePending((prev) => {
      const exists = prev.tattoosAdd.some((x) => x.owner === charKey && x.item === hash);
      const next = exists
        ? prev.tattoosAdd.filter((x) => !(x.owner === charKey && x.item === hash))
        : [...prev.tattoosAdd, { owner: charKey, item: hash }];
      return { ...prev, tattoosAdd: next };
    });
  };

  const toggleRemoveTattoo = (hash: string) => {
    onUpdatePending((prev) => {
      const exists = prev.tattoosRemove.some((x) => x.owner === charKey && x.item === hash);
      const next = exists
        ? prev.tattoosRemove.filter((x) => !(x.owner === charKey && x.item === hash))
        : [...prev.tattoosRemove, { owner: charKey, item: hash }];
      return { ...prev, tattoosRemove: next };
    });
  };

  if (!items) {
    return <div className="se-empty-inline"><span>Loading wardrobe, outfits, barber, and tattoo data...</span></div>;
  }

  const slotLabel = (k: string) =>
    k
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/^./, (c) => c.toUpperCase());

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Wardrobe, Saved Outfits &amp; Style</h2>
          <p className="se-view-sub">
            {charItems ? `${charItems.items.toLocaleString()} owned items` : ''}
            {outfitChar ? ` · ${outfitChar.inUse} saved outfits (${outfitChar.free} free slots)` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="se-seg-tabs">
            <button type="button" className={`se-seg-tab ${charKey === 'lucia' ? 'active' : ''}`} onClick={() => setCharKey('lucia')}>
              Lucia
            </button>
            <button type="button" className={`se-seg-tab ${charKey === 'jason' ? 'active' : ''}`} onClick={() => setCharKey('jason')}>
              Jason
            </button>
          </div>
          <div className="se-seg-tabs">
            <button type="button" className={`se-seg-tab ${tab === 'outfits' ? 'active' : ''}`} onClick={() => setTab('outfits')}>
              <Layers size={13} /> Saved Outfits
            </button>
            <button type="button" className={`se-seg-tab ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
              <Shirt size={13} /> Gear &amp; Clothes
            </button>
            <button type="button" className={`se-seg-tab ${tab === 'barber' ? 'active' : ''}`} onClick={() => setTab('barber')}>
              <Scissors size={13} /> Barber
            </button>
            <button type="button" className={`se-seg-tab ${tab === 'tattoos' ? 'active' : ''}`} onClick={() => setTab('tattoos')}>
              <Sparkles size={13} /> Tattoos
            </button>
          </div>
        </div>
      </div>

      {invRepairChar && invRepairChar.state !== 'ok' && (
        <StudioCard
          title="Inventory Health Check"
          subtitle="Detected inventory structure issues that can be repaired automatically."
          badge={<PillBadge tone="amber">Repair Available</PillBadge>}
          actions={
            <button
              type="button"
              className="se-btn se-btn-primary se-btn-sm"
              onClick={() => {
                onUpdatePending((prev) => ({
                  ...prev,
                  fixInventory: { ...prev.fixInventory, [charKey]: true }
                }));
                onNotify(`Staged inventory repair for ${charKey === 'lucia' ? 'Lucia' : 'Jason'}.`, 'success');
              }}
            >
              <Wrench size={13} /> Stage Inventory Repair
            </button>
          }
        >
          <div style={{ fontSize: 13, color: 'var(--se-text-secondary)' }}>State: {invRepairChar.state}</div>
        </StudioCard>
      )}

      {tab === 'outfits' && (
        <StudioCard
          title={`Saved Outfits — ${charKey === 'lucia' ? 'Lucia' : 'Jason'}`}
          subtitle={
            outfitChar
              ? `${outfitChar.inUse} slot(s) used · ${outfitChar.free} free slot(s) available · ${(outfitChar.outfits || []).length} total outfits`
              : 'Add curated, story, and modded saved outfits directly into empty wardrobe slots.'
          }
          badge={
            stagedOutfitAdds.size > 0 ? (
              <PillBadge tone="purple">{stagedOutfitAdds.size} staged</PillBadge>
            ) : undefined
          }
        >
          <div className="se-spawner-toolbar">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Search saved outfits by name, variant, or source..."
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className={`se-btn se-btn-sm ${testedOnly ? 'se-btn-primary' : 'se-btn-ghost'}`}
              onClick={() => setTestedOnly((v) => !v)}
            >
              {testedOnly ? <Check size={13} /> : null}
              <span>Verified Only</span>
            </button>
          </div>
          <div className="se-catalog-grid">
            {filteredOutfits.map((o) => {
              const title = outfitDisplayName(o);
              const hasIt = o.state === 'has';
              const staged = stagedOutfitAdds.has(o.id);
              const noRoom = o.state === 'slot_in_use';
              return (
                <div key={o.id} className={`se-catalog-item ${staged ? 'staged' : ''}`}>
                  <div style={{ minWidth: 0 }}>
                    <div className="se-catalog-name">{title}</div>
                    <div className="se-catalog-sub">
                      {o.tested ? 'Verified' : o.src || 'Game'} · {o.id}
                      {o.at ? ` · Slot ${o.at}` : ''}
                    </div>
                  </div>
                  {hasIt ? (
                    <PillBadge tone="green">Saved</PillBadge>
                  ) : noRoom ? (
                    <PillBadge tone="amber">Slots Full</PillBadge>
                  ) : (
                    <button
                      type="button"
                      className={`se-btn ${staged ? 'se-btn-success' : 'se-btn-primary'} se-btn-sm`}
                      onClick={() => toggleAddOutfit(o.id, title)}
                    >
                      {staged ? 'Staged ✓' : <><Plus size={13} /> Add</>}
                    </button>
                  )}
                </div>
              );
            })}
            {filteredOutfits.length === 0 && (
              <div className="se-empty-inline"><span>No saved outfits match your filter.</span></div>
            )}
          </div>
        </StudioCard>
      )}

      {tab === 'catalog' && (
        <StudioCard
          title="Wardrobe & Gear Catalog"
          subtitle={`Showing up to 120 matching items from ${catalog.length.toLocaleString()} indexed entries.`}
        >
          <div className="se-spawner-toolbar">
            <SearchField value={query} onChange={setQuery} placeholder="Search jackets, shoes, watches, accessories..." style={{ flex: 1 }} />
            <CustomSelect searchable value={catFilter} options={catOptions} onChange={setCatFilter} style={{ width: 220 }} />
          </div>
          <div className="se-catalog-grid">
            {filteredCatalog.map((item) => {
              const owned = ownedSet.has(item.hash);
              const staged = stagedItemHashes.has(item.hash);
              return (
                <div key={item.hash} className={`se-catalog-item ${staged ? 'staged' : ''}`}>
                  <div style={{ minWidth: 0 }}>
                    <div className="se-catalog-name">{item.name || `Item 0x${item.hash}`}</div>
                    <div className="se-catalog-sub">{item.category || item.kind || 'Item'} · 0x{item.hash}</div>
                  </div>
                  {owned ? (
                    <PillBadge tone="green">Owned</PillBadge>
                  ) : (
                    <button
                      type="button"
                      className={`se-btn ${staged ? 'se-btn-success' : 'se-btn-primary'} se-btn-sm`}
                      onClick={() => toggleAddItem(item.hash)}
                    >
                      {staged ? 'Staged ✓' : <><Plus size={13} /> Add</>}
                    </button>
                  )}
                </div>
              );
            })}
            {filteredCatalog.length === 0 && (
              <div className="se-empty-inline"><span>No items match your search.</span></div>
            )}
          </div>
        </StudioCard>
      )}

      {tab === 'barber' && (
        <StudioCard
          title={`Barber Studio — ${charKey === 'lucia' ? 'Lucia' : 'Jason'}`}
          subtitle="Switch hairstyles, hair colors, beards, brows, and lashes directly."
        >
          {Object.keys(barberOfferMap).length > 0 ? (
            <div className="se-two-col">
              {Object.entries(barberOfferMap).map(([slotKey, opts]) => {
                const safeOpts = (Array.isArray(opts) ? opts : []).map((o) => ({
                  value: String(o.id),
                  label: String(o.name || `Option ${o.id}`)
                }));
                const curId = pending.barber[charKey]?.[slotKey] || barberChar?.current?.[slotKey]?.id || '';
                return (
                  <div key={slotKey}>
                    <label className="se-field-label">
                      {slotLabel(slotKey)}
                    </label>
                    <CustomSelect
                      searchable
                      value={curId}
                      options={safeOpts}
                      placeholder={`Select ${slotLabel(slotKey)}...`}
                      onChange={(val) =>
                        onUpdatePending((prev) => ({
                          ...prev,
                          barber: {
                            ...prev.barber,
                            [charKey]: { ...(prev.barber[charKey] || {}), [slotKey]: val }
                          }
                        }))
                      }
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="se-empty-inline">
              <span>
                Current look: {barberChar?.current?.style?.name || 'Default'} ({barberChar?.current?.colour?.name || 'Default'})
              </span>
            </div>
          )}
        </StudioCard>
      )}

      {tab === 'tattoos' && (
        <StudioCard
          title={`Tattoo Parlor — ${charKey === 'lucia' ? 'Lucia' : 'Jason'}`}
          subtitle="Browse, apply, or remove tattoos for your character."
          actions={<SearchField value={query} onChange={setQuery} placeholder="Search tattoos..." style={{ width: 220 }} />}
        >
          <div className="se-catalog-grid">
            {charTattoos.map((t) => {
              const title = t.name && String(t.name).trim() ? String(t.name).trim() : `Tattoo 0x${t.id}`;
              const haveInfo = charTattooHave[t.id];
              const isOwned = Boolean(t.owned || haveInfo?.owned || haveInfo?.worn);
              const stagedAdd = stagedTattooAdds.has(t.id);
              const stagedRem = stagedTattooRemoves.has(t.id);
              return (
                <div key={t.id} className={`se-catalog-item ${stagedAdd || stagedRem ? 'staged' : ''}`}>
                  <div style={{ minWidth: 0 }}>
                    <div className="se-catalog-name">{title}</div>
                    <div className="se-catalog-sub">
                      {haveInfo?.worn ? 'Worn' : isOwned ? 'Owned' : 'Available'} · 0x{t.id}
                    </div>
                  </div>
                  {isOwned ? (
                    <button
                      type="button"
                      className={`se-btn ${stagedRem ? 'se-btn-danger' : 'se-btn-ghost'} se-btn-sm`}
                      onClick={() => toggleRemoveTattoo(t.id)}
                    >
                      {stagedRem ? 'Removing ✓' : <><Trash2 size={12} /> Remove</>}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`se-btn ${stagedAdd ? 'se-btn-success' : 'se-btn-primary'} se-btn-sm`}
                      onClick={() => toggleAddTattoo(t.id)}
                    >
                      {stagedAdd ? 'Staged ✓' : <><Plus size={13} /> Add</>}
                    </button>
                  )}
                </div>
              );
            })}
            {charTattoos.length === 0 && (
              <div className="se-empty-inline"><span>No tattoos match your filter.</span></div>
            )}
          </div>
        </StudioCard>
      )}
    </div>
  );
};
