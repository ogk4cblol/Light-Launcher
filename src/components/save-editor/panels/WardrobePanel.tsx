import React, { useMemo, useState } from 'react';
import { Plus, Scissors, Shirt, Sparkles, Wrench } from 'lucide-react';
import { CustomSelect } from '../../ui/CustomSelect';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';
import { ItemsData, PendingPatch } from '../types';

interface WardrobePanelProps {
  items: ItemsData | null;
  catalog: Array<{ hash: string; name: string; category?: string; kind?: string; owner?: string }>;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const WardrobePanel: React.FC<WardrobePanelProps> = ({
  items,
  catalog,
  pending,
  onUpdatePending,
  onNotify
}) => {
  const [charKey, setCharKey] = useState<'lucia' | 'jason'>('lucia');
  const [tab, setTab] = useState<'catalog' | 'barber' | 'tattoos'>('catalog');
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');

  const charItems = items?.characters?.find((c) => c.key === charKey);
  const ownedSet = useMemo(() => new Set(charItems?.have || []), [charItems?.have]);
  const outfitChar = items?.outfits?.characters?.find((c) => c.key === charKey);
  const barberChar = items?.barber?.characters?.find((c) => c.key === charKey);
  const invRepairChar = items?.invRepair?.characters?.find((c) => c.key === charKey);

  const catOptions = useMemo(() => {
    const s = new Set<string>();
    for (const c of catalog) {
      if (c.category) s.add(c.category);
    }
    return [{ value: 'ALL', label: 'All Categories' }, ...Array.from(s).sort().map((c) => ({ value: c, label: c }))];
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog
      .filter((c) => !c.owner || c.owner === charKey || c.owner === 'both')
      .filter((c) => catFilter === 'ALL' || c.category === catFilter)
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.hash.toLowerCase().includes(q))
      .slice(0, 120);
  }, [catalog, charKey, catFilter, query]);

  const charTattoos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items?.tattoos?.offer || [])
      .filter((t) => t.who === charKey)
      .filter((t) => !q || t.name.toLowerCase().includes(q))
      .slice(0, 120);
  }, [items?.tattoos?.offer, charKey, query]);

  const stagedItemHashes = useMemo(
    () => new Set(pending.itemsAdd.filter((i) => i.owner === charKey).map((i) => i.item)),
    [pending.itemsAdd, charKey]
  );
  const stagedTattooHashes = useMemo(
    () => new Set(pending.tattoosAdd.filter((t) => t.owner === charKey).map((t) => t.item)),
    [pending.tattoosAdd, charKey]
  );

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

  if (!items) {
    return <div className="se-empty-inline"><span>Loading wardrobe, barber, and tattoo data...</span></div>;
  }

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Wardrobe, Barber &amp; Style</h2>
          <p className="se-view-sub">
            {charItems ? `${charItems.items} owned items` : ''}
            {outfitChar ? ` · ${outfitChar.inUse} saved outfits (${outfitChar.free} free slots)` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="se-seg-tabs">
            <button type="button" className={`se-seg-tab ${charKey === 'lucia' ? 'active' : ''}`} onClick={() => setCharKey('lucia')}>
              Lucia
            </button>
            <button type="button" className={`se-seg-tab ${charKey === 'jason' ? 'active' : ''}`} onClick={() => setCharKey('jason')}>
              Jason
            </button>
          </div>
          <div className="se-seg-tabs">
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
                    <div className="se-catalog-name">{item.name}</div>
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
          subtitle="Switch hairstyles, hair colors, brows, and grooming presets directly."
        >
          {barberChar?.options && Object.keys(barberChar.options).length > 0 ? (
            <div className="se-two-col">
              {Object.entries(barberChar.options).map(([slotKey, opts]) => {
                const curId = pending.barber[charKey]?.[slotKey] || barberChar.current?.[slotKey]?.id || '';
                return (
                  <div key={slotKey}>
                    <label className="se-field-label" style={{ textTransform: 'capitalize' }}>
                      {slotKey.replace(/_/g, ' ')}
                    </label>
                    <CustomSelect
                      searchable
                      value={curId}
                      options={opts.map((o) => ({ value: o.id, label: o.name }))}
                      placeholder={`Select ${slotKey}...`}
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
              <span>Current look: {barberChar?.current?.style?.name || 'Default'} ({barberChar?.current?.colour?.name || 'Default'})</span>
            </div>
          )}
        </StudioCard>
      )}

      {tab === 'tattoos' && (
        <StudioCard
          title={`Tattoo Parlor — ${charKey === 'lucia' ? 'Lucia' : 'Jason'}`}
          subtitle="Browse and stage tattoos for your character."
          actions={<SearchField value={query} onChange={setQuery} placeholder="Search tattoos..." style={{ width: 220 }} />}
        >
          <div className="se-catalog-grid">
            {charTattoos.map((t) => {
              const staged = stagedTattooHashes.has(t.id);
              return (
                <div key={t.id} className={`se-catalog-item ${staged ? 'staged' : ''}`}>
                  <div style={{ minWidth: 0 }}>
                    <div className="se-catalog-name">{t.name}</div>
                    <div className="se-catalog-sub">0x{t.id}</div>
                  </div>
                  {t.owned ? (
                    <PillBadge tone="green">Applied</PillBadge>
                  ) : (
                    <button
                      type="button"
                      className={`se-btn ${staged ? 'se-btn-success' : 'se-btn-primary'} se-btn-sm`}
                      onClick={() => toggleAddTattoo(t.id)}
                    >
                      {staged ? 'Staged ✓' : <><Plus size={13} /> Add</>}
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
