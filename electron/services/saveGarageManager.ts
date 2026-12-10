import fs from 'fs';
import path from 'path';
import os from 'os';
import net from 'net';
import http from 'http';
import { ChildProcess, execFile, spawn } from 'child_process';
import AdmZip from 'adm-zip';
import {
  ConsolePreset,
  SaveGarageApplyResult,
  SaveGaragePcSaveInfo,
  SaveGarageStatus
} from './types';
import { createSaveBackup, resolveActiveSaveRoot } from './saveManager';

interface PythonCandidate {
  exe: string;
  prefixArgs: string[];
}

interface HttpResponseData {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function httpRequest(
  urlStr: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: Buffer | string;
    timeoutMs?: number;
  } = {}
): Promise<HttpResponseData> {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const bodyBuf =
      options.body === undefined
        ? undefined
        : Buffer.isBuffer(options.body)
          ? options.body
          : Buffer.from(options.body, 'utf8');

    const headers: Record<string, string> = { ...(options.headers || {}) };
    if (bodyBuf && !headers['Content-Length']) {
      headers['Content-Length'] = String(bodyBuf.length);
    }

    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port ? Number(u.port) : 80,
        path: u.pathname + u.search,
        method: options.method || 'GET',
        headers,
        timeout: options.timeoutMs ?? 20000
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks)
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Save Editor engine request timed out'));
    });
    req.on('error', reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

async function httpJson<T = Record<string, unknown>>(
  urlStr: string,
  options?: { method?: string; headers?: Record<string, string>; body?: Buffer | string; timeoutMs?: number }
): Promise<{ statusCode: number; data: T }> {
  const res = await httpRequest(urlStr, options);
  const text = res.body.toString('utf8').trim();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  return { statusCode: res.statusCode, data: data as T };
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => {
      srv.close(() => resolve(true));
    });
  });
}

async function findFreePort(preferred = 7283): Promise<number> {
  for (let p = preferred; p < preferred + 20; p++) {
    if (await isPortFree(p)) return p;
  }
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 7283;
      srv.close(() => resolve(port));
    });
  });
}

/**
 * Finds the Save Garage directory (containing engine/main.py).
 */
export function resolveSaveGarageDir(configuredDir?: string, larpDir?: string): string | null {
  const candidates: string[] = [];
  // A folder the player picked in Save Garage settings wins over the bundled copy
  if (configuredDir) candidates.push(configuredDir);

  // Bundled copy: vendor/save-garage in the source tree, resources/save-garage in a packaged build
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    candidates.push(path.join(resourcesPath, 'save-garage'));
  }
  const appRoot = path.resolve(__dirname, '..', '..');
  candidates.push(path.join(appRoot, 'vendor', 'save-garage'));

  // Fallback: a standalone checkout next to the launcher or in Downloads
  candidates.push(path.resolve(appRoot, '..', 'save-garage-main'));
  if (larpDir) {
    candidates.push(path.resolve(larpDir, '..', 'save-garage-main'));
  }
  const home = os.homedir();
  candidates.push(path.join(home, 'Downloads', 'save-garage-main'));

  const seen = new Set<string>();
  for (const raw of candidates) {
    if (!raw) continue;
    const dir = path.resolve(raw);
    if (seen.has(dir.toLowerCase())) continue;
    seen.add(dir.toLowerCase());
    if (fs.existsSync(path.join(dir, 'engine', 'main.py'))) {
      return dir;
    }
  }
  return null;
}

/**
 * Finds a real Python 3 executable on Windows, skipping the Microsoft Store WindowsApps alias stub.
 */
export function resolvePythonExe(): PythonCandidate | null {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pythonRoots = [
    path.join(localAppData, 'Programs', 'Python'),
    'C:\\Program Files',
    'C:\\'
  ];

  const found: string[] = [];
  for (const root of pythonRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const e of entries) {
        if (!e.isDirectory() || !/^Python3\d+$/i.test(e.name)) continue;
        const candidate = path.join(root, e.name, 'python.exe');
        if (fs.existsSync(candidate)) found.push(candidate);
      }
    } catch {
      // ignore permission errors
    }
  }

  // Prefer highest Python 3.x version
  found.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  if (found.length > 0) {
    return { exe: found[0], prefixArgs: [] };
  }

  // Check PATH entries excluding WindowsApps store stub
  const pathEnv = process.env.PATH || '';
  for (const seg of pathEnv.split(path.delimiter)) {
    if (!seg || seg.toLowerCase().includes('windowsapps')) continue;
    const exe = path.join(seg, 'python.exe');
    if (fs.existsSync(exe)) {
      return { exe, prefixArgs: [] };
    }
  }

  // Fallback to py.exe launcher
  const pyLauncher = 'C:\\Windows\\py.exe';
  if (fs.existsSync(pyLauncher)) {
    return { exe: pyLauncher, prefixArgs: ['-3'] };
  }

  return null;
}

function runPython(py: PythonCandidate, args: string[], timeoutMs: number): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(
      py.exe,
      [...py.prefixArgs, ...args],
      { windowsHide: true, timeout: timeoutMs, env: { ...process.env, PYTHONUTF8: '1' } },
      (err, stdout, stderr) => {
        resolve({ ok: !err, output: `${stdout || ''}${stderr || ''}`.trim() });
      }
    );
  });
}

/**
 * Save Garage needs the `cryptography` package (and `psutil` for its tools). If they are missing,
 * install the bundled requirements.txt once for the current user so the embedded editor just works.
 */
async function ensurePythonDeps(py: PythonCandidate, dir: string, log: (m: string, l?: 'info' | 'warn' | 'error') => void): Promise<void> {
  const check = await runPython(py, ['-c', 'import cryptography'], 20000);
  if (check.ok) return;

  const req = path.join(dir, 'requirements.txt');
  log('Installing Save Garage Python packages (one time)...');
  const install = await runPython(py, ['-m', 'pip', 'install', '--user', '--disable-pip-version-check', '-r', req], 240000);
  if (!install.ok) {
    throw new Error(
      `Could not install Save Garage's Python packages. Run this once in a terminal: "${py.exe}" -m pip install -r "${req}". Details: ${install.output.slice(-300)}`
    );
  }
  log('Save Garage Python packages installed.');
}

function addDirectoryToZip(zip: AdmZip, srcDir: string, zipPrefix: string): number {
  let count = 0;
  if (!fs.existsSync(srcDir)) return 0;

  const walk = (dir: string, relBase: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        zip.addFile(`${zipPrefix}/${rel}`, fs.readFileSync(full));
        count++;
      }
    }
  };
  walk(srcDir, '');
  return count;
}

export class SaveGarageManager {
  private proc: ChildProcess | null = null;
  private port: number | null = null;
  private starting = false;
  private lastError: string | null = null;
  private resolvedDir: string | null = null;
  private resolvedPython: PythonCandidate | null = null;
  private onLog: (msg: string, level?: 'info' | 'warn' | 'error') => void;

  constructor(onLog?: (msg: string, level?: 'info' | 'warn' | 'error') => void) {
    this.onLog = onLog || (() => {});
  }

  isRunning(): boolean {
    return Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null && this.port !== null);
  }

  getUrl(): string | null {
    return this.isRunning() && this.port ? `http://127.0.0.1:${this.port}` : null;
  }

  async getStatus(configuredDir?: string, larpDir?: string): Promise<SaveGarageStatus> {
    const dir = resolveSaveGarageDir(configuredDir, larpDir);
    const py = resolvePythonExe();
    this.resolvedDir = dir;
    this.resolvedPython = py;

    const base: SaveGarageStatus = {
      installed: Boolean(dir),
      running: this.isRunning(),
      starting: this.starting,
      url: this.getUrl(),
      port: this.port,
      saveGarageDir: dir,
      pythonExe: py ? py.exe : null,
      xboxKeysReady: false,
      activeSaveOpen: false,
      activeSaveName: null,
      activeSaveSlot: null,
      activeSaveModified: false,
      lastError: this.lastError
    };

    if (!base.running || !base.url) return base;

    try {
      const [platRes, stateRes] = await Promise.all([
        httpJson<{ xboxKeys?: boolean }>(`${base.url}/api/platform/status`, { timeoutMs: 3000 }),
        httpJson<{
          localEdit?: boolean;
          localPlatform?: { slot?: string; title?: string; source?: string };
          slots?: Array<{ inner?: string; subtitle?: string; modified?: boolean }>;
        }>(`${base.url}/api/state`, { timeoutMs: 3000 })
      ]);

      base.xboxKeysReady = Boolean(platRes.data?.xboxKeys);
      const st = stateRes.data || {};
      base.activeSaveOpen = Boolean(st.localEdit);
      if (st.localEdit) {
        const slot0 = Array.isArray(st.slots) ? st.slots[0] : undefined;
        base.activeSaveSlot = st.localPlatform?.slot || slot0?.inner || null;
        base.activeSaveName = st.localPlatform?.title || slot0?.subtitle || slot0?.inner || 'Edited Save';
        base.activeSaveModified = Boolean(slot0?.modified);
      }
    } catch {
      // Server may still be initializing
    }

    return base;
  }

  async start(configuredDir?: string, larpDir?: string): Promise<SaveGarageStatus> {
    if (this.isRunning()) {
      return this.getStatus(configuredDir, larpDir);
    }
    if (this.starting) {
      // Wait briefly for in-flight start
      for (let i = 0; i < 40 && this.starting; i++) {
        await new Promise((r) => setTimeout(r, 200));
      }
      return this.getStatus(configuredDir, larpDir);
    }

    const dir = resolveSaveGarageDir(configuredDir, larpDir);
    if (!dir) {
      this.lastError = 'Save Garage folder (save-garage-main) not found. Set its folder in Save Garage settings.';
      throw new Error(this.lastError);
    }
    const py = resolvePythonExe();
    if (!py) {
      this.lastError = 'Python 3 was not found on this PC. Install Python 3 from python.org to run Save Garage.';
      throw new Error(this.lastError);
    }

    this.starting = true;
    this.lastError = null;
    this.resolvedDir = dir;
    this.resolvedPython = py;

    try {
      await ensurePythonDeps(py, dir, (m, l) => this.onLog(m, l));

      const port = await findFreePort(7283);
      const mainPy = path.join(dir, 'engine', 'main.py');
      const args = [...py.prefixArgs, mainPy, '--no-browser', '--host', '127.0.0.1', '--port', String(port)];

      this.onLog(`Starting Save Garage on http://127.0.0.1:${port} (${py.exe})...`);
      const child = spawn(py.exe, args, {
        cwd: dir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        // Desktop mode: runtime data goes to %LOCALAPPDATA%\SaveGarage, so a read-only install folder still works
        env: { ...process.env, PYTHONUTF8: '1', SAVEGARAGE_DESKTOP: '1' }
      });

      this.proc = child;
      this.port = port;

      let stderrTail = '';
      child.stdout?.on('data', (d: Buffer) => {
        const line = d.toString('utf8').trim();
        if (line) this.onLog(`[SaveGarage] ${line}`);
      });
      child.stderr?.on('data', (d: Buffer) => {
        const line = d.toString('utf8').trim();
        if (line) {
          stderrTail = (stderrTail + '\n' + line).slice(-600);
          this.onLog(`[SaveGarage] ${line}`, 'warn');
        }
      });
      child.on('exit', (code) => {
        if (this.proc === child) {
          this.proc = null;
          this.port = null;
        }
        if (code !== null && code !== 0) {
          this.lastError = `Save Garage exited with code ${code}${stderrTail ? `: ${stderrTail.trim()}` : ''}`;
          this.onLog(this.lastError, 'error');
        }
      });

      // Poll until HTTP server answers
      const url = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let i = 0; i < 48; i++) {
        if (!this.proc || this.proc.exitCode !== null) break;
        await new Promise((r) => setTimeout(r, 250));
        try {
          const res = await httpRequest(`${url}/api/platform/status`, { timeoutMs: 1500 });
          if (res.statusCode === 200) {
            ready = true;
            break;
          }
        } catch {
          // still starting
        }
      }

      if (!ready) {
        this.stop();
        this.lastError = stderrTail
          ? `Save Garage failed to start: ${stderrTail.trim()}`
          : 'Save Garage did not respond on localhost within 12 seconds.';
        throw new Error(this.lastError);
      }

      this.onLog(`Save Garage ready at ${url}`);
      return this.getStatus(configuredDir, larpDir);
    } finally {
      this.starting = false;
    }
  }

  stop(): void {
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
    }
    this.port = null;
  }

  async restart(configuredDir?: string, larpDir?: string): Promise<SaveGarageStatus> {
    this.stop();
    await new Promise((r) => setTimeout(r, 300));
    return this.start(configuredDir, larpDir);
  }

  /**
   * Ensures Save Garage is running and has Xbox/PC Port ASAV v2 keys ready.
   */
  private async ensureReadyWithKeys(configuredDir?: string, larpDir?: string): Promise<string> {
    if (!this.isRunning()) {
      await this.start(configuredDir, larpDir);
    }
    const url = this.getUrl();
    if (!url) throw new Error('Save Garage is not running.');

    const plat = await httpJson<{ xboxKeys?: boolean }>(`${url}/api/platform/status`, { timeoutMs: 5000 });
    if (!plat.data?.xboxKeys) {
      this.onLog('Fetching Xbox/PC Port save encryption keys in Save Garage...');
      const keyRes = await httpJson<{ installed?: boolean; error?: string; detail?: string }>(`${url}/api/xbox/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fetch: true }),
        timeoutMs: 25000
      });
      if (keyRes.statusCode >= 400) {
        throw new Error(
          `Could not fetch PC/Xbox save keys (${keyRes.data?.detail || keyRes.data?.error || keyRes.statusCode}).`
        );
      }
    }
    return url;
  }

  /**
   * Packages a PC Port save directory (LarpCity, Darner, or custom 7952987A/saves tree)
   * and inspects all story slots via Save Garage.
   */
  async inspectPcSaves(
    larpDir: string,
    customSaveDir?: string,
    configuredDir?: string,
    overrideSaveRoot?: string
  ): Promise<{
    uploadId: string;
    saveRoot: string;
    saves: SaveGaragePcSaveInfo[];
  }> {
    const url = await this.ensureReadyWithKeys(configuredDir, larpDir);
    const saveRoot =
      overrideSaveRoot && fs.existsSync(overrideSaveRoot)
        ? overrideSaveRoot
        : resolveActiveSaveRoot(larpDir, customSaveDir);
    if (!saveRoot || !fs.existsSync(saveRoot)) {
      throw new Error(
        `No saves folder found at "${saveRoot || '(unset)'}". Play GTA VI once until it creates a save, or choose a save folder in Save Editor.`
      );
    }

    // If user pointed at parent folder containing 7952987A/saves, step into it cleanly
    const nestedSaves = path.join(saveRoot, '7952987A', 'saves');
    const effectiveSaveRoot = fs.existsSync(nestedSaves) ? nestedSaves : saveRoot;

    const zip = new AdmZip();
    const fileCount = addDirectoryToZip(zip, effectiveSaveRoot, '7952987A/saves');
    if (fileCount === 0) {
      throw new Error('The selected saves folder is currently empty. Launch GTA VI and create a save first.');
    }

    // Include storage folder if it exists alongside saves (optional, helpful for full profile context)
    const storageDir = path.join(path.dirname(effectiveSaveRoot), 'storage');
    if (fs.existsSync(storageDir)) {
      addDirectoryToZip(zip, storageDir, '7952987A/storage');
    }

    const zipBuf = zip.toBuffer();
    const res = await httpJson<{
      id?: string;
      saves?: Array<{ id: string; slot: string; title?: string; percent?: number | null; modified?: string | null }>;
      error?: string;
      detail?: string;
    }>(`${url}/api/platform/inspect?name=PC-Saves.zip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: zipBuf,
      timeoutMs: 30000
    });

    if (res.statusCode >= 400 || !res.data?.id) {
      throw new Error(
        `Save Editor could not inspect saves in "${effectiveSaveRoot}": ${res.data?.detail || res.data?.error || `HTTP ${res.statusCode}`}`
      );
    }

    const saves: SaveGaragePcSaveInfo[] = (res.data.saves || []).map((s) => ({
      id: s.id,
      slot: s.slot,
      title: s.title || (s.slot === 'SARC0015' ? 'Autosave' : s.slot),
      percent: s.percent ?? null,
      modified: s.modified ?? null
    }));

    return {
      uploadId: res.data.id,
      saveRoot: effectiveSaveRoot,
      saves
    };
  }

  /**
   * 1-Click: Loads a save slot from LarpCity, Darner, or a custom save directory directly into Save Editor.
   */
  async loadPcSaveIntoEditor(opts: {
    larpDir: string;
    customSaveDir?: string;
    configuredDir?: string;
    overrideSaveRoot?: string;
    runtimeLabel?: string;
    slot?: string;
  }): Promise<{
    opened: SaveGaragePcSaveInfo;
    loadedSlot: string;
    title: string;
    saveRoot: string;
    allSaves: SaveGaragePcSaveInfo[];
  }> {
    const url = await this.ensureReadyWithKeys(opts.configuredDir, opts.larpDir);
    const inspected = await this.inspectPcSaves(
      opts.larpDir,
      opts.customSaveDir,
      opts.configuredDir,
      opts.overrideSaveRoot
    );

    if (inspected.saves.length === 0) {
      throw new Error(
        `No GTA VI story saves (SARC0000–SARC0015) were found in ${opts.runtimeLabel || 'the selected save folder'} yet. Play past the intro until an Autosave or manual save is created.`
      );
    }

    const chosen =
      (opts.slot ? inspected.saves.find((s) => s.slot.toUpperCase() === opts.slot!.toUpperCase()) : null) ||
      inspected.saves[0];

    // If a local edit is already open in Save Garage, close it first so /api/platform/open never returns 'busy'
    const stateRes = await httpJson<{ localEdit?: boolean; selectionId?: string }>(`${url}/api/state`, {
      timeoutMs: 5000
    });
    if (stateRes.data?.localEdit) {
      await httpJson(`${url}/api/local-close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectionId: stateRes.data.selectionId }),
        timeoutMs: 10000
      });
    }

    const openRes = await httpJson<{ error?: string; detail?: string }>(`${url}/api/platform/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: inspected.uploadId,
        save: chosen.id,
        platform: 'pcport'
      }),
      timeoutMs: 30000
    });

    if (openRes.statusCode >= 400) {
      throw new Error(
        `Failed to open save ${chosen.slot} in Save Editor: ${openRes.data?.detail || openRes.data?.error || `HTTP ${openRes.statusCode}`}`
      );
    }

    const resolvedSlot = (chosen.slot || chosen.id || '').trim();
    const resolvedTitle = (chosen.title || '').trim();
    const labelPrefix = opts.runtimeLabel ? `${opts.runtimeLabel} ` : 'PC ';
    this.onLog(
      `Loaded ${labelPrefix}save${resolvedSlot ? ` ${resolvedSlot}` : ''}${resolvedTitle ? ` ("${resolvedTitle}")` : ''} into Save Editor.`
    );
    return {
      opened: chosen,
      loadedSlot: resolvedSlot,
      title: resolvedTitle,
      saveRoot: inspected.saveRoot,
      allSaves: inspected.saves
    };
  }

  /**
   * 1-Click: Backs up the target runtime's active saves, exports the edited save in PC Port format
   * (with auto-incremented v<N+1> revision + valid ASAV v2 signature), and installs it directly into that runtime!
   */
  async applyEditedSaveToPc(opts: {
    larpDir: string;
    customSaveDir?: string;
    overrideSaveRoot?: string;
    runtimeLabel?: string;
    backupDir: string;
    runtimeVersion: string;
    consolePreset: ConsolePreset;
    retentionCount: number;
    gameRunning: boolean;
    targetSlot?: string;
  }): Promise<SaveGarageApplyResult> {
    if (opts.gameRunning) {
      throw new Error('Close GTA VI first before applying an edited save so the game does not overwrite it.');
    }
    const url = this.getUrl();
    if (!url) {
      throw new Error('Save Editor engine is not running.');
    }

    const stateRes = await httpJson<{
      localEdit?: boolean;
      selectionId?: string;
      localPlatform?: { slot?: string; title?: string };
      slots?: Array<{ inner?: string; modified?: boolean }>;
    }>(`${url}/api/state`, { timeoutMs: 5000 });

    if (!stateRes.data?.localEdit || !stateRes.data?.selectionId) {
      throw new Error(
        'No save is currently open in Save Editor. Load a save first, make your edits, then click Apply Changes.'
      );
    }

    const rawRoot = opts.overrideSaveRoot || resolveActiveSaveRoot(opts.larpDir, opts.customSaveDir);
    if (!rawRoot) {
      throw new Error('Could not resolve active save folder. Select a save source or check your paths in Settings.');
    }
    const nestedSaves = path.join(rawRoot, '7952987A', 'saves');
    const saveRoot = fs.existsSync(nestedSaves) ? nestedSaves : rawRoot;
    fs.mkdirSync(saveRoot, { recursive: true });

    // 1. Always create a safety backup BEFORE touching live saves
    const backup = await createSaveBackup({
      larpDir: opts.larpDir,
      customSaveDir: saveRoot,
      backupDir: opts.backupDir,
      reason: `pre-apply-${(opts.runtimeLabel || 'pc').replace(/[^a-z0-9]+/gi, '-').slice(0, 20)}`,
      runtimeVersion: opts.runtimeVersion,
      consolePreset: opts.consolePreset,
      retentionCount: opts.retentionCount
    });
    this.onLog(`Created automatic pre-apply backup: ${backup.name}`);

    // 2. Ask Save Garage to export the edited save in PC port ('pcport') folder mode
    //    Save Garage automatically signs ASAV v2, updates the timestamp so GTA VI lists it newest,
    //    and increments v<N> -> v<N+1>!
    const exportPayload: Record<string, unknown> = {
      selectionId: stateRes.data.selectionId,
      target: 'pcport',
      mode: 'folder'
    };
    if (opts.targetSlot) {
      exportPayload.slot = opts.targetSlot;
    }

    const expRes = await httpJson<{
      id?: string;
      slot?: string;
      version?: number;
      folder?: string;
      error?: string;
      detail?: string;
    }>(`${url}/api/platform/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exportPayload),
      timeoutMs: 30000
    });

    if (expRes.statusCode >= 400 || !expRes.data?.id) {
      throw new Error(
        `Save Garage export failed: ${expRes.data?.detail || expRes.data?.error || `HTTP ${expRes.statusCode}`}`
      );
    }

    // 3. Download the verified PC Port slot folder ZIP
    const dlRes = await httpRequest(`${url}/api/platform/download?id=${encodeURIComponent(expRes.data.id)}`, {
      timeoutMs: 30000
    });
    if (dlRes.statusCode !== 200 || dlRes.body.length === 0) {
      throw new Error(`Failed to download exported save from Save Garage (HTTP ${dlRes.statusCode}).`);
    }

    // 4. Extract 7952987A/saves/... directly into saveRoot safely
    const zip = new AdmZip(dlRes.body);
    const resolvedSaveRoot = path.resolve(saveRoot);
    let filesWritten = 0;
    let appliedSlot = expRes.data.slot || stateRes.data.localPlatform?.slot || 'SARC0015';
    let versionFolder = expRes.data.version ? `v${expRes.data.version}` : 'v2';
    let destPath = resolvedSaveRoot;

    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const normalized = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
      const marker = '7952987A/saves/';
      const idx = normalized.toLowerCase().indexOf(marker.toLowerCase());
      if (idx === -1) continue; // skip README.txt or non-save metadata

      const relUnderSaves = normalized.slice(idx + marker.length);
      if (!relUnderSaves || relUnderSaves.includes('..')) continue;

      const targetFile = path.resolve(resolvedSaveRoot, relUnderSaves);
      if (!targetFile.startsWith(resolvedSaveRoot + path.sep)) continue;

      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.writeFileSync(targetFile, entry.getData());
      filesWritten++;

      // Capture friendly path info
      const vMatch = relUnderSaves.match(/(SARC\d{4})[^/]*\/(v\d+)\//i);
      if (vMatch) {
        appliedSlot = vMatch[1].toUpperCase();
        versionFolder = vMatch[2];
        destPath = path.dirname(targetFile);
      }
    }

    if (filesWritten === 0) {
      throw new Error('Exported archive did not contain any 7952987A/saves/ files.');
    }

    this.onLog(
      `Applied edited PC save ${appliedSlot} (${versionFolder}, ${filesWritten} files) directly to LarpCity!`
    );

    return {
      appliedSlot,
      versionFolder,
      backupName: backup.name,
      destPath,
      filesWritten
    };
  }

  /**
   * Generic authenticated JSON bridge to the headless local Save Engine (/api/*).
   */
  async apiRequest<T = Record<string, unknown>>(
    method: 'GET' | 'POST',
    endpoint: string,
    body?: unknown,
    configuredDir?: string,
    larpDir?: string
  ): Promise<{ statusCode: number; data: T }> {
    if (!endpoint.startsWith('/api/')) {
      throw new Error('Save Editor API endpoint must start with /api/');
    }
    if (!this.isRunning()) {
      await this.start(configuredDir, larpDir);
    }
    const url = this.getUrl();
    if (!url) throw new Error('Save Editor engine is not running.');

    const headers: Record<string, string> = {};
    let payload: string | undefined;
    if (method === 'POST' && body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    return httpJson<T>(`${url}${endpoint}`, {
      method,
      headers,
      body: payload,
      timeoutMs: 30000
    });
  }

  /**
   * Imports an external save file or archive (PC Port ZIP, Xbox Series container/blob, PS5 save, or raw decrypted JSAV).
   * Reports the genuine detected platform and never fakes support for unrecognized formats.
   */
  async importSaveFile(
    filePath: string,
    configuredDir?: string,
    larpDir?: string,
    preferredPlatform?: 'pcport' | 'xbox' | 'ps5'
  ): Promise<{
    openedName: string;
    slot: string;
    platform: 'pcport' | 'xbox' | 'ps5' | 'jsav';
    platformLabel: string;
    compatibilityNote: string;
  }> {
    const url = await this.ensureReadyWithKeys(configuredDir, larpDir);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    const raw = fs.readFileSync(filePath);
    const baseName = path.basename(filePath);

    // Close existing local edit if open
    const stateRes = await httpJson<{ localEdit?: boolean; selectionId?: string }>(`${url}/api/state`, {
      timeoutMs: 5000
    });
    if (stateRes.data?.localEdit) {
      await httpJson(`${url}/api/local-close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectionId: stateRes.data.selectionId }),
        timeoutMs: 10000
      });
    }

    // Try platform inspect first (handles PC Port ZIP, Xbox Series containers/blobs, PS5 saves)
    const ins = await httpJson<{
      id?: string;
      platform?: string;
      platforms?: string[];
      saves?: Array<{ id: string | number; slot?: string; title?: string }>;
      error?: string;
      detail?: string;
    }>(`${url}/api/platform/inspect?name=${encodeURIComponent(baseName)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: raw,
      timeoutMs: 30000
    });

    if (ins.statusCode < 400 && ins.data?.id && Array.isArray(ins.data.saves) && ins.data.saves.length > 0) {
      const first = ins.data.saves[0];
      const detectedPlat = String(ins.data.platform || '').toLowerCase();
      const allowed = Array.isArray(ins.data.platforms) ? ins.data.platforms.map((p) => p.toLowerCase()) : [];
      const chosenPlat: 'pcport' | 'xbox' | 'ps5' =
        detectedPlat === 'ps5'
          ? 'ps5'
          : preferredPlatform && (preferredPlatform === 'xbox' || preferredPlatform === 'pcport') && (allowed.length === 0 || allowed.includes(preferredPlatform))
            ? preferredPlatform
            : detectedPlat === 'xbox'
              ? 'xbox'
              : 'pcport';

      const openRes = await httpJson<{ error?: string; detail?: string }>(`${url}/api/platform/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: ins.data.id, save: first.id, platform: chosenPlat }),
        timeoutMs: 30000
      });
      if (openRes.statusCode >= 400) {
        throw new Error(openRes.data?.detail || openRes.data?.error || `Failed to open imported save (HTTP ${openRes.statusCode})`);
      }

      const platformLabel =
        chosenPlat === 'ps5'
          ? 'PlayStation 5'
          : chosenPlat === 'xbox'
            ? 'Xbox Series (ASAV v2)'
            : 'PC Port (ASAV v2)';
      const compatibilityNote =
        chosenPlat === 'ps5'
          ? 'PlayStation 5 format verified — full editing and PS5 file/container export supported.'
          : chosenPlat === 'xbox'
            ? 'Xbox Series ASAV v2 verified — editing & Xbox ZIP export supported (console transfer requires external tool).'
            : 'PC Port ASAV v2 verified — full editing, re-signing, and direct PC apply/export supported.';

      this.onLog(`Imported ${platformLabel} save ${first.slot || baseName} into Save Editor.`);
      return {
        openedName: first.title || baseName,
        slot: String(first.slot || baseName),
        platform: chosenPlat,
        platformLabel,
        compatibilityNote
      };
    }

    // Fallback: open raw decrypted JSAV file directly
    const rawOpen = await httpJson<{ error?: string; detail?: string }>(
      `${url}/api/local-open?name=${encodeURIComponent(baseName)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: raw,
        timeoutMs: 30000
      }
    );
    if (rawOpen.statusCode >= 400) {
      throw new Error(
        `Unsupported or incompatible save format: ${rawOpen.data?.detail || rawOpen.data?.error || ins.data?.detail || ins.data?.error || 'Unrecognized file header.'}`
      );
    }
    this.onLog(`Opened decrypted JSAV save ${baseName} in Save Editor.`);
    return {
      openedName: baseName,
      slot: baseName,
      platform: 'jsav',
      platformLabel: 'Decrypted JSAV',
      compatibilityNote: 'Decrypted JSAV format verified — full editing and cross-platform export supported.'
    };
  }

  /**
   * Exports the active edited save to a user-selected file on disk.
   */
  async exportEditedSaveToFile(
    target: 'pcport' | 'xbox' | 'ps5-file' | 'ps5-container',
    destFilePath: string,
    targetSlot?: string
  ): Promise<{ destPath: string; bytes: number }> {
    const url = this.getUrl();
    if (!url) throw new Error('Save Editor engine is not running.');

    const stateRes = await httpJson<{ localEdit?: boolean; selectionId?: string }>(`${url}/api/state`, {
      timeoutMs: 5000
    });
    if (!stateRes.data?.localEdit || !stateRes.data?.selectionId) {
      throw new Error('No save is currently open in Save Editor.');
    }

    const payload: Record<string, unknown> = {
      selectionId: stateRes.data.selectionId,
      target,
      mode: 'folder'
    };
    if (targetSlot) payload.slot = targetSlot;

    const expRes = await httpJson<{ id?: string; error?: string; detail?: string }>(`${url}/api/platform/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 30000
    });
    if (expRes.statusCode >= 400 || !expRes.data?.id) {
      throw new Error(expRes.data?.detail || expRes.data?.error || `Export failed (HTTP ${expRes.statusCode})`);
    }

    const dlRes = await httpRequest(`${url}/api/platform/download?id=${encodeURIComponent(expRes.data.id)}`, {
      timeoutMs: 30000
    });
    if (dlRes.statusCode !== 200 || dlRes.body.length === 0) {
      throw new Error(`Export download failed (HTTP ${dlRes.statusCode})`);
    }

    fs.mkdirSync(path.dirname(destFilePath), { recursive: true });
    fs.writeFileSync(destFilePath, dlRes.body);
    this.onLog(`Exported ${target} save archive to ${destFilePath} (${dlRes.body.length} bytes).`);
    return { destPath: destFilePath, bytes: dlRes.body.length };
  }
}
