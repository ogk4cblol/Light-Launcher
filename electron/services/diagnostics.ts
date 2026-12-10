import fs from 'fs';
import path from 'path';
import os from 'os';
import { CrashReport, HardwareInfo, LauncherSettings, LogEntry } from './types';

export class DiagnosticsService {
  private logs: LogEntry[] = [];
  private crashes: CrashReport[] = [];
  private readonly appDataDir: string;
  private readonly logFilePath: string;
  private readonly crashesFilePath: string;
  private onLogPush?: (entry: LogEntry) => void;

  constructor(appDataDir: string, onLogPush?: (entry: LogEntry) => void) {
    this.appDataDir = appDataDir;
    this.logFilePath = path.join(appDataDir, 'launcher.log');
    this.crashesFilePath = path.join(appDataDir, 'crashes.json');
    this.onLogPush = onLogPush;
    this.loadCrashes();
  }

  private loadCrashes(): void {
    try {
      if (fs.existsSync(this.crashesFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.crashesFilePath, 'utf8'));
        this.crashes = Array.isArray(parsed) ? (parsed as CrashReport[]) : [];
      } else {
        this.crashes = [];
      }
    } catch {
      this.crashes = [];
    }
  }

  private saveCrashes(): void {
    try {
      const tmp = `${this.crashesFilePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.crashes, null, 2), 'utf8');
      fs.renameSync(tmp, this.crashesFilePath);
    } catch {
      // ignore disk write failures
    }
  }

  log(
    category: LogEntry['category'],
    message: string,
    level: LogEntry['level'] = 'info'
  ): LogEntry {
    const entry: LogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      level,
      category,
      message
    };
    this.logs.push(entry);
    if (this.logs.length > 2000) {
      this.logs = this.logs.slice(-1500);
    }
    try {
      fs.appendFileSync(
        this.logFilePath,
        `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.category}] ${entry.message}\r\n`,
        'utf8'
      );
    } catch {
      // ignore disk write failures
    }
    this.onLogPush?.(entry);
    return entry;
  }

  getLogs(): LogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
  }

  getLogFilePath(): string {
    return this.logFilePath;
  }

  getCrashDirectory(): string {
    return this.appDataDir;
  }

  recordCrash(report: CrashReport): void {
    this.crashes.unshift(report);
    if (this.crashes.length > 50) {
      this.crashes = this.crashes.slice(0, 50);
    }
    this.saveCrashes();
  }

  getCrashes(): CrashReport[] {
    return [...this.crashes];
  }

  refreshCrashes(): CrashReport[] {
    this.loadCrashes();
    return this.getCrashes();
  }

  deleteCrash(id: string): { deleted: boolean; remaining: CrashReport[] } {
    const before = this.crashes.length;
    this.crashes = this.crashes.filter((c) => c.id !== id);
    const deleted = this.crashes.length !== before;
    if (deleted) {
      this.saveCrashes();
    }
    return { deleted, remaining: this.getCrashes() };
  }

  /**
   * Returns verified runtime crash log file paths (strictly named crashes.log or crash-*.log)
   * inside authorized LarpCity/Darner runtime log directories. Never returns game files or saves.
   */
  findVerifiedRuntimeCrashLogs(opts?: { larpDir?: string; darnerDir?: string }): string[] {
    const found: string[] = [];
    const seen = new Set<string>();
    const addIfVerifiedCrashLog = (candidate: string) => {
      try {
        const resolved = path.resolve(candidate);
        const key = resolved.toLowerCase();
        if (seen.has(key) || !fs.existsSync(resolved)) return;
        const st = fs.statSync(resolved);
        if (!st.isFile()) return;
        const base = path.basename(resolved).toLowerCase();
        // Strictly match verified crash log filenames ONLY
        if (base === 'crashes.log' || /^crash[-_].+\.log$/i.test(base) || /^crash[-_].+\.txt$/i.test(base)) {
          seen.add(key);
          found.push(resolved);
        }
      } catch {
        // ignore unreadable entries
      }
    };

    if (opts?.larpDir && fs.existsSync(opts.larpDir)) {
      addIfVerifiedCrashLog(path.join(opts.larpDir, 'data', '7952987A', 'crashes.log'));
      addIfVerifiedCrashLog(path.join(opts.larpDir, 'logs', 'crashes.log'));
    }

    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const darnerLogsDir = path.join(localAppData, 'darner', 'logs');
    if (fs.existsSync(darnerLogsDir)) {
      try {
        for (const entry of fs.readdirSync(darnerLogsDir)) {
          addIfVerifiedCrashLog(path.join(darnerLogsDir, entry));
        }
      } catch {
        // ignore
      }
    }

    for (const c of this.crashes) {
      if (c.crashLogPath) addIfVerifiedCrashLog(c.crashLogPath);
    }

    return found;
  }

  /**
   * Clears all recorded launcher crash reports and optionally deletes strictly verified runtime crash log files.
   * Never touches game files, saves, configs, or unrelated files.
   */
  clearAllCrashes(opts?: {
    clearRuntimeCrashLogs?: boolean;
    larpDir?: string;
    darnerDir?: string;
  }): { clearedCount: number; removedLogFiles: string[] } {
    const clearedCount = this.crashes.length;
    const removedLogFiles: string[] = [];

    if (opts?.clearRuntimeCrashLogs) {
      const verifiedLogs = this.findVerifiedRuntimeCrashLogs({
        larpDir: opts.larpDir,
        darnerDir: opts.darnerDir
      });
      for (const filePath of verifiedLogs) {
        try {
          fs.unlinkSync(filePath);
          removedLogFiles.push(filePath);
        } catch {
          // ignore locked files
        }
      }
    }

    this.crashes = [];
    this.saveCrashes();
    return { clearedCount, removedLogFiles };
  }

  /**
   * Redacts the current Windows username and home directory paths from exported diagnostics.
   */
  sanitizeText(text: string): string {
    const username = os.userInfo().username;
    const home = os.homedir();
    let out = text;
    if (home) {
      out = out.split(home).join('<USER_HOME>');
    }
    if (username && username.length >= 2) {
      const rx = new RegExp(`\\\\Users\\\\${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gi');
      out = out.replace(rx, '\\Users\\<REDACTED>');
    }
    // Redact private update service hostnames and raw IPv4 addresses
    out = out.replace(/https?:\/\/[a-z0-9.-]*hstgr\.cloud(?::\d+)?[^\s)"']*/gi, '<OFFICIAL_UPDATE_SERVICE>');
    out = out.replace(/\b(?!(?:127\.0\.0\.1|0\.0\.0\.0)\b)(?:\d{1,3}\.){3}\d{1,3}\b/g, '<REDACTED_IP>');
    return out;
  }

  exportSingleCrashReport(id: string, destPath: string): string {
    const report = this.crashes.find((c) => c.id === id);
    if (!report) {
      throw new Error('Selected crash report was not found.');
    }
    const lines = [
      '=== Light Launcher Crash Report (Sanitized) ===',
      `Report ID: ${report.id}`,
      `Timestamp: ${report.timestamp}`,
      `Runtime Version: ${report.runtimeVersion}`,
      `Console Preset: ${report.consolePreset}`,
      `GPU: ${report.gpuName}`,
      `Exit Code: ${report.exitCode ?? 'Unknown'}`,
      '',
      '--- Confirmed Errors ---',
      ...(report.confirmedErrors.length > 0 ? report.confirmedErrors.map((e) => `• ${e}`) : ['None recorded']),
      '',
      '--- Possible Causes ---',
      ...(report.possibleCauses.length > 0 ? report.possibleCauses.map((e) => `• ${e}`) : ['None recorded']),
      '',
      '--- Suggested Fixes ---',
      ...(report.suggestions.length > 0 ? report.suggestions.map((e) => `• ${e}`) : ['None recorded']),
      '',
      '--- Log Excerpt ---',
      report.logExcerpt || '(No log excerpt captured)'
    ];
    const sanitized = this.sanitizeText(lines.join('\r\n'));
    fs.writeFileSync(destPath, sanitized, 'utf8');
    return destPath;
  }

  exportSanitizedDiagnostics(
    destPath: string,
    settings: LauncherSettings,
    hardware: HardwareInfo
  ): string {
    const sections = [
      '=== Light Launcher Diagnostics (Sanitized) ===',
      `Generated: ${new Date().toISOString()}`,
      `OS: ${hardware.osVersion}`,
      `CPU: ${hardware.cpuName} (${hardware.cpuCores} threads)`,
      `RAM: ${hardware.totalRamGB} GB`,
      `Primary GPU: ${hardware.primaryGpu.name} (${hardware.primaryGpu.vramMB} MB VRAM, driver ${hardware.primaryGpu.driverVersion})`,
      `Active Runtime: ${settings.activeRuntime || 'larpcity'}`,
      `Console Preset: ${settings.consolePreset}`,
      `Frame Rate: ${settings.frameRate} fps | Stream Budget: ${settings.streamBudget}`,
      `Release Channel: ${settings.releaseChannel}`,
      '',
      '=== Recent Launcher Logs ===',
      ...this.logs.slice(-200).map((l) => `[${l.timestamp}] [${l.level}] [${l.category}] ${l.message}`),
      '',
      '=== Recent Crash Reports ===',
      JSON.stringify(this.crashes.slice(0, 5), null, 2)
    ];

    const sanitized = this.sanitizeText(sections.join('\r\n'));
    fs.writeFileSync(destPath, sanitized, 'utf8');
    return destPath;
  }
}
