import React, { useMemo, useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';

export interface MissionsData {
  known: boolean;
  percent: number | null;
  chapter: number | null;
  upNext: string | null;
  chapters: Array<{ n: number; done: number; of: number; optionalDone: number; optionalOf: number }>;
  missions: Array<{
    id: string;
    title: string;
    chapter: number;
    optional: boolean;
    done: boolean;
    parts: number;
    partsDone: number;
    bio: string | null;
  }>;
}

export const MissionsPanel: React.FC<{ missions: MissionsData | null }> = ({ missions }) => {
  const [query, setQuery] = useState('');
  const [chapter, setChapter] = useState<number | 'all'>('all');
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (missions?.missions || []).filter((m) => {
      if (chapter !== 'all' && m.chapter !== chapter) return false;
      if (q && !m.title.toLowerCase().includes(q) && !(m.bio || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [missions, query, chapter]);

  if (!missions) return <div className="se-empty-inline"><span>Loading story missions...</span></div>;

  const next = missions.missions.find((m) => m.id === missions.upNext);

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Story Missions</h2>
          <p className="se-view-sub">
            {missions.percent != null ? `${missions.percent.toFixed(1)}% story` : 'Story progress'}
            {missions.chapter ? ` · Chapter ${missions.chapter}` : ''}
            {next ? ` · Next: ${next.title}` : ''}
          </p>
        </div>
        <PillBadge tone={missions.known ? 'green' : 'amber'}>{missions.known ? 'Read from save' : 'Progress unreadable'}</PillBadge>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button type="button" className={`se-seg-tab ${chapter === 'all' ? 'active' : ''}`} onClick={() => setChapter('all')}>All</button>
        {(missions.chapters || []).map((c) => (
          <button key={c.n} type="button" className={`se-seg-tab ${chapter === c.n ? 'active' : ''}`} onClick={() => setChapter(c.n)}>
            Chapter {c.n} · {c.done}/{c.of}
          </button>
        ))}
        <SearchField value={query} onChange={setQuery} placeholder="Search missions..." style={{ width: 220 }} />
      </div>
      <StudioCard title="Chapter progress" subtitle="Read only. Mission completion is not edited here.">
        <div className="se-utility-rows">
          {rows.map((m) => (
            <div key={m.id} className="se-util-row">
              <div>
                <div className="se-util-title">
                  {m.done ? <CheckCircle2 size={15} /> : <Circle size={15} />} {m.title}
                </div>
                <div className="se-util-sub">
                  Chapter {m.chapter}
                  {m.optional ? ' · Optional' : ''}
                  {m.parts > 1 ? ` · ${m.partsDone}/${m.parts} parts` : ''}
                  {m.bio ? ` · ${m.bio}` : ''}
                </div>
              </div>
              <PillBadge tone={m.done ? 'green' : 'neutral'}>{m.done ? 'Done' : 'Open'}</PillBadge>
            </div>
          ))}
          {rows.length === 0 && <div className="se-empty-inline"><span>No missions match this filter.</span></div>}
        </div>
      </StudioCard>
    </div>
  );
};
