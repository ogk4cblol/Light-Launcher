import {
  CompletionData,
  EngineState,
  GarageData,
  ItemsData,
  RawSectionInfo,
  SlotDetailData,
  SlotSummary,
  TrophiesData,
  WorldData
} from './types';

async function api<T>(method: 'GET' | 'POST', endpoint: string, body?: unknown): Promise<T> {
  const res = await window.lightLauncher.saveEditorApi<T & { error?: string }>(method, endpoint, body);
  if (res.statusCode >= 400) {
    const msg =
      (res.data && typeof res.data === 'object' && 'error' in res.data && res.data.error) ||
      `Save Editor API error (${res.statusCode})`;
    throw new Error(String(msg));
  }
  return res.data;
}

function normalizeState(raw: Record<string, unknown>): EngineState {
  const rawSlots = Array.isArray(raw.slots) ? (raw.slots as Array<Record<string, unknown>>) : [];
  const platform = (raw.platform || {}) as Record<string, unknown>;
  const base = (platform.base || {}) as Record<string, unknown>;
  const baseSaves = Array.isArray(base.saves) ? (base.saves as Array<Record<string, unknown>>) : [];

  const slots: SlotSummary[] = rawSlots.map((s) => {
    const inner = String(s.inner || s.file || '');
    const subtitle = String(s.subtitle || '');
    const matchingBase = baseSaves.find((bs) => bs.slot === inner || bs.name === inner);
    const changesArr = Array.isArray(s.changes)
      ? (s.changes as Array<Record<string, unknown> | string>).map((c) =>
          typeof c === 'string' ? { label: c } : (c as SlotSummary['changes'][number])
        )
      : [];
    return {
      file: String(s.file || ''),
      inner,
      subtitle,
      label: subtitle ? `${inner} — ${subtitle}` : inner,
      mission: subtitle || (matchingBase?.title ? String(matchingBase.title) : undefined),
      pct: matchingBase?.percent !== undefined ? Number(matchingBase.percent) : undefined,
      savedAt: s.savedAt ? String(s.savedAt) : undefined,
      autosave: inner.toUpperCase().includes('0015') || subtitle.toLowerCase().includes('autosave'),
      revision: s.revision ? String(s.revision) : undefined,
      modified: Boolean(s.modified),
      items: Array.isArray(s.items) ? (s.items as SlotSummary['items']) : [],
      changes: changesArr,
      sizeLimit: typeof s.sizeLimit === 'number' ? s.sizeLimit : null
    };
  });

  return {
    loaded: slots.length > 0,
    source: platform.source ? String(platform.source) : raw.localEdit ? 'pcport' : undefined,
    name:
      (platform.title ? String(platform.title) : '') ||
      (platform.fileName ? String(platform.fileName) : '') ||
      (raw.title ? String(raw.title) : '') ||
      undefined,
    slots,
    job: raw.job as EngineState['job'],
    platform
  };
}

export const saveEditorClient = {
  async getState(): Promise<EngineState> {
    const raw = await api<Record<string, unknown>>('GET', '/api/state');
    return normalizeState(raw);
  },

  async getSlotDetail(file: string, slotSummary?: SlotSummary): Promise<SlotDetailData> {
    const raw = await api<SlotDetailData>('GET', `/api/slot?file=${encodeURIComponent(file)}`);
    return {
      ...raw,
      items: (raw as unknown as { items?: SlotSummary['items'] }).items || slotSummary?.items || []
    } as SlotDetailData;
  },

  getWorld(file: string): Promise<WorldData> {
    return api<WorldData>('GET', `/api/world?file=${encodeURIComponent(file)}`);
  },

  getGarage(file: string): Promise<GarageData> {
    return api<GarageData>('GET', `/api/garage?file=${encodeURIComponent(file)}`);
  },

  getCompletion(file: string): Promise<CompletionData> {
    return api<CompletionData>('GET', `/api/completion?file=${encodeURIComponent(file)}`);
  },

  getTrophies(file: string): Promise<TrophiesData> {
    return api<TrophiesData>('GET', `/api/trophies?file=${encodeURIComponent(file)}`);
  },

  getItems(file: string): Promise<ItemsData> {
    return api<ItemsData>('GET', `/api/items?file=${encodeURIComponent(file)}`);
  },

  async getItemsCatalog(): Promise<{ items: Array<{ hash: string; name: string; category?: string; kind?: string; owner?: string }> }> {
    const raw = await api<{ items?: Array<Record<string, unknown>> }>('GET', '/api/items/catalog');
    const list = Array.isArray(raw.items) ? raw.items : [];
    return {
      items: list.map((entry) => {
        const hash = String(entry.id || entry.hash || '');
        const name = String(entry.t || entry.n || entry.name || `Item 0x${hash}`);
        const c = String(entry.c || 'LJ').toUpperCase();
        const owner = c === 'L' ? 'lucia' : c === 'J' ? 'jason' : 'both';
        return {
          hash,
          name,
          category: entry.cat ? String(entry.cat) : undefined,
          kind: entry.k ? String(entry.k) : undefined,
          owner
        };
      })
    };
  },

  getRawSections(file: string): Promise<{ sections: RawSectionInfo[] }> {
    return api('GET', `/api/savedata?file=${encodeURIComponent(file)}`);
  },

  getRawNode(
    file: string,
    sectionHash: string,
    path: Array<string | number>,
    offset = 0
  ): Promise<{
    kind: string;
    total?: number;
    members?: Array<{ key: string | number; kind: string; preview?: string; value?: unknown; raw?: string; editable?: boolean; count?: number }>;
  }> {
    const qs = new URLSearchParams({
      file,
      section: sectionHash,
      path: JSON.stringify(path),
      offset: String(offset)
    });
    return api('GET', `/api/savedata?${qs.toString()}`);
  },

  getTeleportGround(x: number, y: number): Promise<{ z: number; min?: number; max?: number; problem?: string }> {
    return api('GET', `/api/teleport/ground?x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}`);
  },

  commitPatch(
    file: string,
    payload: Record<string, unknown>
  ): Promise<{ ok?: boolean; changes?: string[]; error?: string }> {
    return api('POST', '/api/patch', { file, ...payload });
  },

  restoreOriginal(file: string): Promise<{ ok?: boolean }> {
    return api('POST', '/api/restore', { file });
  },

  async waitForJob(timeoutMs = 30000): Promise<EngineState> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const st = await this.getState();
      if (!st.job || st.job.status === 'idle' || st.job.status === 'done') return st;
      if (st.job.status === 'error') throw new Error(st.job.error || 'Background save job failed');
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error('Save engine job timed out');
  }
};
