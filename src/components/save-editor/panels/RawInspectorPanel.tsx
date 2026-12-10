import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Code2, Database, Folder, Pencil } from 'lucide-react';
import { PillBadge, SearchField, StudioCard } from '../../ui/StudioPrimitives';
import { saveEditorClient } from '../SaveEditorClient';
import { PendingPatch, RawSectionInfo } from '../types';

interface RawInspectorPanelProps {
  slotFile: string;
  sections: RawSectionInfo[];
  pending: PendingPatch;
  onUpdatePending: (updater: (prev: PendingPatch) => PendingPatch) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface NodeMember {
  key: string | number;
  kind: string;
  preview?: string;
  value?: unknown;
  raw?: string;
  editable?: boolean;
  count?: number;
}

export const RawInspectorPanel: React.FC<RawInspectorPanelProps> = ({
  slotFile,
  sections,
  pending,
  onUpdatePending,
  onNotify
}) => {
  const [secQuery, setSecQuery] = useState('');
  const [activeSection, setActiveSection] = useState<RawSectionInfo | null>(null);
  const [pathStack, setPathStack] = useState<Array<string | number>>([]);
  const [members, setMembers] = useState<NodeMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [editDrafts, setEditDrafts] = useState<Record<string, string>>({});

  const filteredSections = useMemo(() => {
    const q = secQuery.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter((s) => String(s.name ?? '').toLowerCase().includes(q) || String(s.hash ?? '').toLowerCase().includes(q));
  }, [sections, secQuery]);

  useEffect(() => {
    if (!activeSection && sections.length > 0) {
      setActiveSection(sections[0]);
      setPathStack([]);
    }
  }, [sections, activeSection]);

  useEffect(() => {
    if (!activeSection) return;
    let alive = true;
    setLoading(true);
    saveEditorClient
      .getRawNode(slotFile, activeSection.hash, pathStack, 0)
      .then((res) => {
        if (!alive) return;
        setMembers(res.members || []);
      })
      .catch((e) => {
        if (alive) onNotify(e instanceof Error ? e.message : String(e), 'error');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slotFile, activeSection, pathStack]);

  const stageRawValue = (member: NodeMember, rawInput: string) => {
    if (!activeSection || member.raw === undefined) return;
    const fullPath = [...pathStack, member.key];
    let parsed: number | boolean;
    if (rawInput === 'true' || rawInput === 'false') {
      parsed = rawInput === 'true';
    } else {
      const n = Number(rawInput);
      if (!Number.isFinite(n)) {
        onNotify('Enter a valid number or true/false boolean.', 'warning');
        return;
      }
      parsed = n;
    }

    onUpdatePending((prev) => {
      const pathKey = JSON.stringify(fullPath);
      const rest = prev.raw.filter((r) => !(r.section === activeSection.hash && JSON.stringify(r.path) === pathKey));
      return {
        ...prev,
        raw: [...rest, { section: activeSection.hash, path: fullPath, value: member.raw!, newValue: parsed }]
      };
    });
    onNotify(`Staged raw edit on ${activeSection.name}.${fullPath.join('.')}.`, 'success');
  };

  return (
    <div className="se-panel-flow">
      <div className="se-section-intro">
        <div>
          <h2 className="se-view-heading">Raw Save Section Inspector</h2>
          <p className="se-view-sub">
            Direct tree explorer across all {sections.length} binary-backed JSON sections of your GTA VI save file.
          </p>
        </div>
      </div>

      <div className="se-inspector-layout">
        {/* Left: Section List */}
        <StudioCard
          title={`Sections (${sections.length})`}
          className="se-inspector-left"
        >
          <SearchField value={secQuery} onChange={setSecQuery} placeholder="Filter sections..." style={{ marginBottom: 10 }} />
          <div className="se-section-list">
            {filteredSections.map((sec) => (
              <button
                key={sec.hash}
                type="button"
                className={`se-sec-btn ${activeSection?.hash === sec.hash ? 'active' : ''}`}
                onClick={() => {
                  setActiveSection(sec);
                  setPathStack([]);
                }}
              >
                <Database size={13} />
                <span className="se-sec-name">{sec.name || `Section 0x${sec.hash}`}</span>
                <span className="se-sec-bytes">{(sec.bytes / 1024).toFixed(1)} KB</span>
              </button>
            ))}
          </div>
        </StudioCard>

        {/* Right: Node Tree */}
        <StudioCard
          title={activeSection ? `${activeSection.name} (0x${activeSection.hash})` : 'Select a Section'}
          subtitle={activeSection?.readOnly ? `Read-only: ${activeSection.readOnly}` : 'Click containers to drill down or edit primitive fields.'}
          badge={
            activeSection?.readOnly ? (
              <PillBadge tone="amber">Read Only</PillBadge>
            ) : (
              <PillBadge tone="purple">Editable</PillBadge>
            )
          }
          className="se-inspector-right"
        >
          <div className="se-breadcrumbs">
            <button type="button" className="se-crumb" onClick={() => setPathStack([])}>
              root
            </button>
            {pathStack.map((seg, idx) => (
              <React.Fragment key={`${seg}-${idx}`}>
                <ChevronRight size={13} style={{ color: 'var(--se-text-muted)' }} />
                <button
                  type="button"
                  className="se-crumb"
                  onClick={() => setPathStack(pathStack.slice(0, idx + 1))}
                >
                  {String(seg)}
                </button>
              </React.Fragment>
            ))}
          </div>

          {loading ? (
            <div className="se-empty-inline"><span>Reading section tree...</span></div>
          ) : members.length === 0 ? (
            <div className="se-empty-inline"><span>No child nodes in this container.</span></div>
          ) : (
            <div className="se-node-list">
              {members.map((m) => {
                const isContainer = m.kind === 'object' || m.kind === 'array';
                const draftKey = `${activeSection?.hash}:${JSON.stringify([...pathStack, m.key])}`;
                const draftVal = editDrafts[draftKey] ?? String(m.value ?? m.raw ?? '');
                const canEdit = Boolean(m.editable && !activeSection?.readOnly && m.raw !== undefined);

                return (
                  <div key={String(m.key)} className="se-node-row">
                    {isContainer ? (
                      <button
                        type="button"
                        className="se-node-link"
                        onClick={() => setPathStack([...pathStack, m.key])}
                      >
                        <Folder size={14} style={{ color: 'var(--se-accent-light)' }} />
                        <span className="se-node-key">{String(m.key)}</span>
                        <span className="se-node-preview">{m.preview || `${m.kind} (${m.count ?? 0})`}</span>
                        <ChevronRight size={14} style={{ marginLeft: 'auto', opacity: 0.6 }} />
                      </button>
                    ) : (
                      <div className="se-node-leaf">
                        <Code2 size={14} style={{ color: 'var(--se-text-muted)' }} />
                        <span className="se-node-key">{String(m.key)}</span>
                        {canEdit ? (
                          <div className="se-node-edit-wrap">
                            <input
                              type="text"
                              className="se-input se-input-sm"
                              value={draftVal}
                              onChange={(e) => setEditDrafts((d) => ({ ...d, [draftKey]: e.target.value }))}
                            />
                            <button
                              type="button"
                              className="se-btn se-btn-ghost se-btn-sm"
                              onClick={() => stageRawValue(m, draftVal)}
                            >
                              <Pencil size={12} /> Stage
                            </button>
                          </div>
                        ) : (
                          <span className="se-node-val">{String(m.value ?? m.preview ?? m.raw ?? 'null')}</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </StudioCard>
      </div>
    </div>
  );
};
