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
  const res = await window.lightLauncher.saveEditorApi<T & { error?: string; detail?: string }>(method, endpoint, body);
  if (res.statusCode >= 400) {
    const errObj = res.data && typeof res.data === 'object' ? (res.data as { error?: string; detail?: string }) : null;
    const code = errObj?.error ? String(errObj.error) : '';
    const detail = errObj?.detail ? String(errObj.detail) : '';
    const msg = code
      ? detail
        ? `${code}: ${detail}`
        : code
      : `Save Editor API error (${res.statusCode})`;
    throw new Error(msg);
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
    source: raw.xboxCloudSession
      ? 'xbox-cloud'
      : platform.source
        ? String(platform.source)
        : raw.localEdit
          ? 'pcport'
          : raw.console
            ? 'ps5'
            : undefined,
    name:
      (platform.title ? String(platform.title) : '') ||
      (platform.fileName ? String(platform.fileName) : '') ||
      (raw.title ? String(raw.title) : '') ||
      undefined,
    slots,
    job: raw.job as EngineState['job'],
    platform,
    version: raw.version ? String(raw.version) : undefined,
    selectionId: (raw.selectionId as string | number | null) ?? null,
    localEdit: Boolean(raw.localEdit),
    xboxCloudSession: raw.xboxCloudSession ? String(raw.xboxCloudSession) : null,
    hasSession: Boolean(raw.hasSession),
    readyToUpload: Boolean(raw.readyToUpload),
    xboxCloud: raw.xboxCloud as EngineState['xboxCloud'],
    garlic: raw.garlic as EngineState['garlic'],
    console: (raw.console as EngineState['console']) || null,
    users: Array.isArray(raw.users) ? (raw.users as EngineState['users']) : [],
    user: (raw.user as EngineState['user']) || null,
    ownPs5: (raw.ownPs5 as EngineState['ownPs5']) || null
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

  getMissions(file: string): Promise<{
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
  }> {
    return api('GET', `/api/missions?file=${encodeURIComponent(file)}`);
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

  async commitPatch(
    file: string,
    payload: Record<string, unknown>,
    selectionId?: string | number | null
  ): Promise<{ ok?: boolean; changes?: string[]; error?: string; state?: EngineState }> {
    let selId = selectionId;
    if (selId === undefined || selId === null || selId === '') {
      const st = await this.getState();
      selId = st.selectionId;
    }
    const res = await api<{ ok?: boolean; job?: unknown; changes?: string[]; error?: string }>(
      'POST',
      '/api/patch',
      {
        ...payload,
        slot: file,
        ...(selId !== undefined && selId !== null ? { selectionId: selId } : {})
      }
    );
    if (res && typeof res === 'object' && 'job' in res && res.job) {
      const finished = await this.waitForJob(90_000);
      const updatedSlot = finished.slots.find((s) => s.file === file);
      return {
        ok: true,
        changes: (updatedSlot?.changes || []).map((c) => c.label || ''),
        state: finished
      };
    }
    return res;
  },

  async restoreOriginal(
    file: string,
    selectionId?: string | number | null
  ): Promise<{ ok?: boolean; state?: EngineState }> {
    let selId = selectionId;
    if (selId === undefined || selId === null || selId === '') {
      const st = await this.getState();
      selId = st.selectionId;
    }
    const res = await api<{ ok?: boolean; job?: unknown }>('POST', '/api/restore', {
      slot: file,
      ...(selId !== undefined && selId !== null ? { selectionId: selId } : {})
    });
    if (res && typeof res === 'object' && 'job' in res && res.job) {
      const finished = await this.waitForJob(60_000);
      return { ok: true, state: finished };
    }
    return res;
  },

  async waitForJob(timeoutMs = 30000): Promise<EngineState> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const st = await this.getState();
      if (!st.job || st.job.status === 'idle' || st.job.status === 'done') return st;
      if (st.job.status === 'error') {
        const errObj = st.job.error;
        const msg =
          typeof errObj === 'string'
            ? errObj
            : errObj && typeof errObj === 'object'
              ? errObj.detail
                ? `${errObj.code || 'error'}: ${errObj.detail}`
                : errObj.code || 'Background save job failed'
              : st.job.detail || 'Background save job failed';
        throw new Error(msg);
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error('Save engine job timed out');
  },

  cancelJob(): Promise<{ ok?: boolean }> {
    return api('POST', '/api/cancel', {});
  },

  async closeLocalEdit(selectionId?: string | number | null): Promise<EngineState> {
    let selId = selectionId;
    if (selId === undefined || selId === null || selId === '') {
      try {
        const st = await this.getState();
        selId = st.selectionId;
      } catch {
        // ignore
      }
    }
    return api('POST', '/api/local-close', selId !== undefined && selId !== null ? { selectionId: selId } : {});
  },

  // --- Xbox Live Cloud Connected Storage (Xbox Series X|S) ---
  xboxOpenApp(): Promise<{ opened?: boolean }> {
    return api('POST', '/api/xbox-cloud/app', {});
  },
  xboxSignIn(): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/signin', {});
  },
  xboxConfirm(titleId?: string): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/confirm', { titleId: titleId || '' });
  },
  xboxDownload(): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/download', {});
  },
  xboxOpenEditor(fetchKeys = true): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/editor', { fetchKeys });
  },
  xboxUpload(): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/upload', { confirmed: true });
  },
  xboxRestore(): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/restore', { confirmed: true });
  },
  xboxBackup(): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/backup', {});
  },
  xboxOpenFolder(which: 'download' | 'backup'): Promise<{ opened?: boolean; path?: string }> {
    return api('POST', '/api/xbox-cloud/folder', { which });
  },
  xboxLeave(): Promise<{ job?: unknown }> {
    return api('POST', '/api/xbox-cloud/leave', {});
  },

  // --- PlayStation 5 (GarlicSaves + PS5 Data Transfer + Own Jailbroken PS5 Worker) ---
  ps5SignIn(): Promise<EngineState['garlic']> {
    return api('POST', '/api/signin', {});
  },
  ps5SignInCancel(): Promise<EngineState['garlic']> {
    return api('POST', '/api/signin/cancel', {});
  },
  ps5SignOut(): Promise<EngineState['garlic']> {
    return api('POST', '/api/signout', {});
  },
  ps5Discover(): Promise<{ consoles: Array<{ host: string; name?: string; id?: string; model?: string; paired?: boolean }> }> {
    return api('POST', '/api/discover', {});
  },
  ps5ConnectHost(host: string): Promise<Record<string, unknown>> {
    return api('POST', '/api/console', { host });
  },
  ps5ConnectLast(): Promise<{ found: boolean }> {
    return api('POST', '/api/console/last', {});
  },
  ps5Pair(): Promise<{ job?: unknown }> {
    return api('POST', '/api/pair', {});
  },
  ps5ForgetPairing(): Promise<Record<string, unknown>> {
    return api('POST', '/api/pair/forget', {});
  },
  ps5Download(reuse = false): Promise<{ job?: unknown }> {
    return api('POST', '/api/download', { reuse });
  },
  ps5RetryDecrypt(): Promise<{ job?: unknown }> {
    return api('POST', '/api/retry-decrypt', {});
  },
  ps5ChooseAccount(owner: string, title?: string): Promise<{ ok?: boolean }> {
    return api('POST', '/api/choose-account', { owner, ...(title ? { title } : {}) });
  },
  ps5KeyCheck(): Promise<{ ok?: boolean; ready?: boolean; error?: string; detail?: string }> {
    return api('GET', '/api/key-check');
  },
  ps5Upload(opts: { to?: string; ipv4?: boolean; globalIpv6?: boolean; overwrite?: boolean } = {}): Promise<{ job?: unknown }> {
    return api('POST', '/api/upload', opts);
  },
  ps5FirewallStatus(): Promise<{ ok?: boolean; needed?: boolean; profile?: string; rules?: unknown; error?: string }> {
    return api('GET', '/api/firewall');
  },
  ps5FirewallAllow(): Promise<{ ok?: boolean; error?: string }> {
    return api('POST', '/api/firewall/allow', {});
  },
  ps5WorkerTest(cfg: { host: string; keyPort?: number; jobPort?: number }): Promise<Record<string, unknown>> {
    return api('POST', '/api/worker/test', cfg);
  },
  ps5WorkerSave(cfg: { on: boolean; host?: string; keyPort?: number; jobPort?: number; use?: string }): Promise<Record<string, unknown>> {
    return api('POST', '/api/worker/settings', cfg);
  }
};
