import React from 'react';
import { CheckCircle2, Sparkles, Target } from 'lucide-react';
import { PillBadge, StudioCard } from '../../ui/StudioPrimitives';
import { CompletionData, PendingPatch } from '../types';

interface CompletionPanelProps {
  completion: CompletionData | null;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const CompletionPanel: React.FC<CompletionPanelProps> = ({
  completion,
  pending,
  onUpdatePending,
  onNotify
}) => {
  const toggleCompletionKey = (key: string, payload: unknown, label: string) => {
    onUpdatePending((prev) => {
      const next = { ...prev.completion };
      if (next[key]) {
        delete next[key];
        onNotify(`Removed "${label}" from pending changes.`, 'info');
      } else {
        next[key] = payload;
        onNotify(`Staged "${label}" completion.`, 'success');
      }
      return { ...prev, completion: next };
    });
  };

  if (!completion) {
    return <div className="se-empty-inline"><span>Loading 100% completion checklist...</span></div>;
  }

  const quickModules: Array<{
    key: string;
    title: string;
    stat: string;
    desc: string;
    payload: unknown;
    badge?: string;
  }> = [
    {
      key: 'gyms',
      title: 'Gym Memberships',
      stat: `${(completion.gyms?.gyms || []).filter((g) => g.owned).length} / ${(completion.gyms?.gyms || []).length} owned`,
      desc: 'Unlock all confirmed Leonida gym memberships.',
      payload: { gyms: 'all' }
    },
    {
      key: 'challenges',
      title: 'All Challenge Categories',
      stat: `${(completion.challenges?.categories || []).reduce((s, c) => s + c.done, 0)} / ${(completion.challenges?.categories || []).reduce((s, c) => s + c.of, 0)} done`,
      desc: 'Complete all Combat, Driving, and Exploration challenges & rewards.',
      payload: { categories: 'all' }
    },
    {
      key: 'cheats',
      title: 'Unlock All Cheats',
      stat: `${completion.cheats?.done ?? 0} / ${completion.cheats?.of ?? 0} unlocked`,
      desc: 'Mark every in-game cheat tracker complete.',
      payload: { cheats: 'all', story_flag: true }
    },
    {
      key: 'compendium',
      title: 'Compendium (Animals & Weapons)',
      stat: `${(completion.compendium?.types || []).reduce((s, t) => s + t.discovered, 0)} entries discovered`,
      desc: 'Populate compendium entries for animals, weapons, and vehicles.',
      payload: { groups: ['animals', 'weapons', 'vehicles'], flag: 1, unverified_ok: true }
    },
    {
      key: 'discovery',
      title: 'Map Landmarks & Discovery',
      stat: `${(completion.discovery?.categories || []).reduce((s, c) => s + c.found, 0)} locations found`,
      desc: 'Discover every standard map landmark category.',
      payload: { categories: 'all', mode: 'move', allow_unknown: false, include_not_started: true }
    },
    {
      key: 'robberies',
      title: 'Robberies & Bank Jobs',
      stat: `${(completion.robberies?.lines || []).reduce((s, l) => s + l.value, 0)} / ${(completion.robberies?.lines || []).reduce((s, l) => s + l.of, 0)}`,
      desc: 'Complete bank jobs, payday loans, smash-n-grabs, vaults, and stickups.',
      payload: { lines: 'all' }
    },
    {
      key: 'fencing',
      title: 'Fencing Sales Totals',
      stat: `${(completion.fencing?.lines || []).length} fence categories`,
      desc: 'Fill remaining fencing sale quotas to 100%.',
      payload: { lines: 'all', character: 'lucia' }
    },
    {
      key: 'hoops',
      title: 'Basketball Hoops',
      stat: `${(completion.hoops?.hoops || []).filter((h) => h.scored).length} / ${(completion.hoops?.hoops || []).length} scored`,
      desc: 'Mark all basketball hoops found and scored across every county.',
      payload: { hoops: 'all', scored: true, county_counters: 'update', map: 'complete' }
    },
    {
      key: 'collectibles',
      title: 'Collectibles (Magazines, Cards, Watches)',
      stat: `${(completion.collectibles?.categories || []).reduce((s, c) => s + c.found, 0)} / ${(completion.collectibles?.categories || []).reduce((s, c) => s + c.entries, 0)}`,
      desc: 'Complete all collectible sets and put cards in Lucia\'s inventory.',
      payload: { categories: 'all', card_items: 'give', watch_items: 'skip', card_character: 'lucia' }
    },
    {
      key: 'activities',
      title: 'Meditation Spots',
      stat: `${(completion.activities?.meditation?.spots || []).filter((s) => s.done).length} / ${(completion.activities?.meditation?.spots || []).length} done`,
      desc: 'Complete every meditation spot across Leonida.',
      payload: { spots: 'all', character: 'lucia' }
    },
    {
      key: 'gangs',
      title: 'Gang Operations Counter',
      stat: `${completion.gangs?.checklist?.value ?? 0} / ${completion.gangs?.checklist?.of ?? 39}`,
      desc: 'Update the gang operations checklist progress.',
      payload: { counter_only: true },
      badge: 'Counter'
    },
    {
      key: 'tasks',
      title: 'Optional Tasks Counter',
      stat: `${completion.tasks?.checklist?.value ?? 0} / ${completion.tasks?.checklist?.of ?? 100}`,
      desc: 'Raise optional tasks completed counter to 100%.',
      payload: { counter_only: true },
      badge: 'Counter'
    }
  ];

  const checklistLines = completion.checklist?.lines || [];

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">100% Completion &amp; Checklist</h2>
          <p className="se-view-sub">
            Inspect real-time progress across every GTA VI activity and safely stage bulk completions. Overall 100% percentage recalculates automatically.
          </p>
        </div>
      </div>

      {/* Category Actions */}
      <StudioCard
        title="Completion Boost Modules"
        subtitle="Click any module to stage or unstage it in your next save commit."
        badge={<PillBadge tone="purple">{Object.keys(pending.completion).length} staged</PillBadge>}
      >
        <div className="se-comp-grid">
          {quickModules.map((m) => {
            const active = Boolean(pending.completion[m.key]);
            return (
              <button
                key={m.key}
                type="button"
                className={`se-comp-card ${active ? 'staged' : ''}`}
                onClick={() => toggleCompletionKey(m.key, m.payload, m.title)}
              >
                <div className="se-comp-top">
                  <span className="se-comp-title">{m.title}</span>
                  <PillBadge tone={active ? 'green' : m.badge ? 'amber' : 'neutral'}>
                    {active ? 'Staged ✓' : m.badge || 'Stage'}
                  </PillBadge>
                </div>
                <div className="se-comp-stat">
                  <Target size={13} /> {m.stat}
                </div>
                <div className="se-comp-desc">{m.desc}</div>
              </button>
            );
          })}
        </div>
      </StudioCard>

      {/* Official In-Game 100% Checklist Progress Bars */}
      <StudioCard
        title="In-Game 100% Checklist Breakdown"
        subtitle="Exact progress rows read directly from your save file."
        badge={<PillBadge tone="neutral">{checklistLines.length} tracked rows</PillBadge>}
      >
        <div className="se-checklist-list">
          {checklistLines.map((line) => {
            const pct = Math.max(0, Math.min(100, line.percent ?? (line.of ? (line.value / line.of) * 100 : line.value)));
            return (
              <div key={line.key} className="se-check-row">
                <div className="se-check-top">
                  <span className="se-check-label">
                    {pct >= 100 ? <CheckCircle2 size={14} style={{ color: '#34d399' }} /> : <Sparkles size={13} style={{ color: 'var(--se-accent-light)' }} />}
                    {line.label}
                  </span>
                  <span className="se-tabular se-check-val">
                    {line.of ? `${Math.round(line.value)} / ${line.of}` : `${line.value.toFixed(1)}%`}
                  </span>
                </div>
                <div className="se-progress-track">
                  <div className={`se-progress-fill ${pct >= 100 ? 'done' : ''}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </StudioCard>
    </div>
  );
};
