import React from 'react';
import { AlertTriangle, Banknote, Building2, Coins, Minus, PiggyBank, Plus, RotateCcw, Vault } from 'lucide-react';
import { PillBadge } from '../../ui/StudioPrimitives';
import { EngineSlotSummary, MoneyItem, PendingPatch } from '../types';

interface FinancesPanelProps {
  slot: EngineSlotSummary;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
}

const KIND_META: Record<string, { label: string; desc: string; Icon: React.FC<{ size?: number }> }> = {
  cash: { label: 'Wallet Cash', desc: 'On-hand cash immediately available in free roam', Icon: Banknote },
  bank: { label: 'BuckMe Bank Checking', desc: 'Primary bank account (supports extended stack headroom)', Icon: Building2 },
  savings: { label: 'Savings Account', desc: 'Secondary reserve balance', Icon: PiggyBank },
  stash: { label: 'Safehouse Stash', desc: 'Physical cash stored in safehouse containers', Icon: Vault },
  pending: { label: 'Pending Deposits', desc: 'Unclaimed heist/activity payouts awaiting clearance', Icon: Coins }
};

export const FinancesPanel: React.FC<FinancesPanelProps> = ({ slot, pending, onUpdatePending }) => {
  const byChar: Array<{ inv: number; name: string; accent: string; items: MoneyItem[] }> = [
    {
      inv: 0,
      name: 'Lucia Caminos',
      accent: '#a855f7',
      items: slot.items.filter((i) => i.inv === 0)
    },
    {
      inv: 1,
      name: 'Jason Duval',
      accent: '#38bdf8',
      items: slot.items.filter((i) => i.inv === 1)
    }
  ];

  const setAmount = (item: MoneyItem, nextVal: number, useStacks = false) => {
    const standardCap = item.kind === 'bank' && useStacks && item.maxStacks ? item.maxStacks : item.max;
    const hardCeiling = Math.max(standardCap, item.value, 2_147_000_000);
    const clamped = Math.max(0, Math.min(Math.round(nextVal), hardCeiling));
    const key = `${item.inv}:${item.idx}`;

    onUpdatePending((prev) => {
      const nextMoney = { ...prev.money };
      if (clamped === item.value && !useStacks) {
        delete nextMoney[key];
      } else {
        nextMoney[key] = {
          inv: item.inv,
          idx: item.idx,
          value: item.value,
          newValue: clamped,
          ...(item.kind === 'bank' ? { stacks: useStacks } : {})
        };
      }
      return { ...prev, money: nextMoney };
    });
  };

  const resetItem = (item: MoneyItem) => {
    const key = `${item.inv}:${item.idx}`;
    onUpdatePending((prev) => {
      const nextMoney = { ...prev.money };
      delete nextMoney[key];
      return { ...prev, money: nextMoney };
    });
  };

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Finances &amp; Bank</h2>
          <p className="se-view-sub">
            Character-specific accounts for Lucia and Jason. Standard game soft caps are displayed transparently alongside existing edited balances.
          </p>
        </div>
      </div>

      <div className="se-char-fin-grid">
        {byChar.map((char) => (
          <section key={char.inv} className="se-flat-section">
            <div className="se-flat-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="se-char-dot" style={{ background: char.accent }} />
                <div>
                  <h3>{char.name}</h3>
                  <p>Inventory {char.inv}</p>
                </div>
              </div>
              <PillBadge tone="purple">{char.items.length} accounts</PillBadge>
            </div>

            {char.items.length === 0 ? (
              <div className="se-empty-inline">
                <span>No currency accounts initialized for {char.name} in this save yet.</span>
              </div>
            ) : (
              <div className="se-money-stack">
                {char.items.map((item) => {
                  const key = `${item.inv}:${item.idx}`;
                  const staged = pending.money[key];
                  const curVal = staged ? staged.newValue : item.value;
                  const useStacks = Boolean(staged?.stacks);
                  const standardCap = item.kind === 'bank' && useStacks && item.maxStacks ? item.maxStacks : item.max;
                  const aboveSoftCap = curVal > standardCap;
                  const meta = KIND_META[item.kind] || {
                    label: item.kind.toUpperCase(),
                    desc: 'Currency balance',
                    Icon: Coins
                  };
                  const delta = curVal - item.value;
                  const Icon = meta.Icon;

                  return (
                    <div key={key} className={`se-money-row ${staged ? 'staged' : ''}`}>
                      <div className="se-money-head">
                        <div className="se-money-title-group">
                          <span className="se-money-ico"><Icon size={15} /></span>
                          <div>
                            <div className="se-money-name">
                              {meta.label}
                              {item.experimental && <PillBadge tone="amber">Experimental</PillBadge>}
                            </div>
                            <div className="se-money-desc">
                              {aboveSoftCap ? (
                                <span className="se-cap-note">
                                  <AlertTriangle size={11} /> Above normal ${standardCap.toLocaleString()} in-game soft cap
                                </span>
                              ) : (
                                `${meta.desc} · Soft cap $${standardCap.toLocaleString()}`
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="se-money-right">
                          {staged && (
                            <span className="se-orig-tag" title={`Original value in save: $${item.value.toLocaleString()}`}>
                              Orig ${item.value.toLocaleString()}
                            </span>
                          )}
                          {delta !== 0 && (
                            <PillBadge tone={delta > 0 ? 'green' : 'amber'}>
                              {delta > 0 ? '+' : ''}
                              ${delta.toLocaleString()}
                            </PillBadge>
                          )}
                          {staged && (
                            <button
                              type="button"
                              className="se-icon-btn"
                              title={`Revert to original ($${item.value.toLocaleString()})`}
                              onClick={() => resetItem(item)}
                            >
                              <RotateCcw size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="se-money-controls">
                        <div className="se-currency-input-wrap">
                          <span className="se-currency-prefix">$</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            className="se-currency-input"
                            aria-label={`${char.name} ${meta.label}`}
                            value={String(curVal)}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^\d]/g, '');
                              setAmount(item, digits ? Number(digits) : 0, useStacks);
                            }}
                          />
                          <div className="se-num-steppers">
                            <button
                              type="button"
                              className="se-step-btn"
                              aria-label="Decrease amount by $1,000"
                              title="-$1,000"
                              onClick={() => setAmount(item, curVal - 1000, useStacks)}
                            >
                              <Minus size={12} />
                            </button>
                            <button
                              type="button"
                              className="se-step-btn"
                              aria-label="Increase amount by $1,000"
                              title="+$1,000"
                              onClick={() => setAmount(item, curVal + 1000, useStacks)}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="se-preset-chips">
                          <button
                            type="button"
                            className="se-chip"
                            onClick={() => setAmount(item, curVal + 10000, useStacks)}
                          >
                            +$10K
                          </button>
                          <button
                            type="button"
                            className="se-chip"
                            onClick={() => setAmount(item, curVal + 100000, useStacks)}
                          >
                            +$100K
                          </button>
                          <button
                            type="button"
                            className="se-chip"
                            onClick={() => setAmount(item, curVal + 1000000, useStacks)}
                          >
                            +$1M
                          </button>
                          <button
                            type="button"
                            className="se-chip se-chip-accent"
                            title={`Set to standard safe game cap ($${standardCap.toLocaleString()})`}
                            onClick={() => setAmount(item, standardCap, useStacks)}
                          >
                            {aboveSoftCap ? 'Soft Cap' : 'Max'} (${standardCap.toLocaleString()})
                          </button>
                        </div>
                      </div>

                      {item.kind === 'bank' && item.maxStacks && item.maxStacks > item.max && (
                        <label className="se-inline-check">
                          <input
                            type="checkbox"
                            checked={useStacks}
                            onChange={(e) => setAmount(item, curVal, e.target.checked)}
                          />
                          <span>
                            Enable BuckMe extended bank stacks (raises soft cap from ${item.max.toLocaleString()} to $
                            {item.maxStacks.toLocaleString()})
                          </span>
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};
