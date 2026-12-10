import fs from 'fs';
import path from 'path';
import os from 'os';
import { CrashReport, HardwareInfo, LauncherSettings, LogEntry } from './types';

export class DiagnosticsService {
  private logs: LogEntry[] = [];
  private crashes: CrashReport[] = [];
  private readonly logFilePath: string;
  private readonly crashesFilePath: string;
  private onLogPush?: (entry: LogEntry) => void;

  constructor(appDataDir: string, onLogPush?: (entry: LogEntry) => void) {
    this.logFilePath = path.join(appDataDir, 'launcher.log');
    this.crashesFilePath = path.join(appDataDir, 'crashes.json');
    this.onLogPush = onLogPush;
    this.loadCrashes();
  }

  private loadCrashes(): void {
    try {
      if (fs.existsSync(this.crashesFilePath)) {
        this.crashes = JSON.parse(fs.readFileSync(this.crashesFilePath, 'utf8')) as CrashReport[];
      }
    } catch {
      this.crashes = [];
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

  recordCrash(report: CrashReport): void {
    this.crashes.unshift(report);
    if (this.crashes.length > 50) {
      this.crashes = this.crashes.slice(0, 50);
    }
    try {
      fs.writeFileSync(this.crashesFilePath, JSON.stringify(this.crashes, null, 2), 'utf8');
    } catch {
      // ignore
    }
  }

  getCrashes(): CrashReport[] {
    return [...this.crashes];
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
    return out;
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
