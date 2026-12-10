import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Trophy } from 'lucide-react';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';
import { PendingPatch, TrophiesData } from '../types';

interface TrophiesPanelProps {
  trophies: TrophiesData | null;
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

const GRADE_TONE: Record<string, 'purple' | 'amber' | 'neutral' | 'green'> = {
  platinum: 'purple',
  gold: 'amber',
  silver: 'neutral',
  bronze: 'neutral'
};

export const TrophiesPanel: React.FC<TrophiesPanelProps> = ({
  trophies,
  pending,
  onUpdatePending,
  onNotify
}) => {
  const [grade, setGrade] = useState<'all' | 'platinum' | 'gold' | 'silver' | 'bronze' | 'settable'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (trophies?.trophies || []).filter((t) => {
      if (grade === 'settable' && !t.settable) return false;
      if (grade !== 'all' && grade !== 'settable' && t.grade !== grade) return false;
      if (q && !String(t.name ?? '').toLowerCase().includes(q) && !String(t.req ?? '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [trophies?.trophies, grade, query]);

  const awardsStaged = Boolean(pending.completion.awards);

  if (!trophies) {
    return <div className="se-empty-inline"><span>Loading trophies and in-game awards...</span></div>;
  }

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Trophies &amp; In-Game Awards</h2>
          <p className="se-view-sub">
            {trophies.summary ? `${trophies.summary.total} total trophies (${trophies.summary.settable} directly editable)` : ''}
            {trophies.awards ? ` · ${trophies.awards.done} / ${trophies.awards.of} in-game awards completed` : ''}
          </p>
        </div>
        <button
          type="button"
          className={`se-btn ${awardsStaged ? 'se-btn-success' : 'se-btn-primary'} se-btn-sm`}
          onClick={() => {
            onUpdatePending((prev) => {
              const next = { ...prev.completion };
              if (next.awards) delete next.awards;
              else next.awards = { awards: 'all' };
              return { ...prev, completion: next };
            });
            onNotify(
              awardsStaged ? 'Unstaged in-game awards completion.' : `Staged all ${trophies.awards?.of || 54} in-game awards.`,
              'success'
            );
          }}
        >
          <Award size={14} /> {awardsStaged ? 'All Awards Staged ✓' : `Complete All ${trophies.awards?.of || 54} Awards`}
        </button>
      </div>

      <StudioCard
        title="Story Trophy Tracker"
        subtitle="Browse trophy unlock requirements and completion status."
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <SearchField value={query} onChange={setQuery} placeholder="Search trophies..." style={{ width: 210 }} />
            <div className="se-seg-tabs">
              {(['all', 'settable', 'platinum', 'gold', 'silver', 'bronze'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`se-seg-tab ${grade === g ? 'active' : ''}`}
                  onClick={() => setGrade(g)}
                  style={{ textTransform: 'capitalize' }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <div className="se-trophy-grid">
          {filtered.map((t) => (
            <div key={t.id} className={`se-trophy-card ${t.done ? 'done' : ''}`}>
              <div className="se-trophy-head">
                <span className={`se-trophy-ico grade-${t.grade}`}>
                  {t.done ? <CheckCircle2 size={16} /> : t.settable ? <Trophy size={16} /> : <Lock size={15} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="se-trophy-name">{t.name}</div>
                  <div className="se-trophy-req">{t.req}</div>
                </div>
                <PillBadge tone={t.done ? 'green' : GRADE_TONE[t.grade] || 'neutral'}>
                  {t.grade}
                </PillBadge>
              </div>
              {t.settable && (
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <PillBadge tone="purple">Editable via Completion Modules</PillBadge>
                </div>
              )}
            </div>
          ))}
        </div>
      </StudioCard>
    </div>
  );
};
