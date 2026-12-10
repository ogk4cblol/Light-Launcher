import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { ConsolePreset, GpuInfo, GpuVendor, HardwareInfo } from './types';

const execFileAsync = promisify(execFile);

export function classifyGpuVendor(name: string): GpuVendor {
  const lower = name.toLowerCase();
  if (lower.includes('nvidia') || lower.includes('geforce') || lower.includes('rtx') || lower.includes('gtx')) {
    return 'nvidia';
  }
  if (lower.includes('amd') || lower.includes('radeon')) {
    return 'amd';
  }
  if (lower.includes('intel') || lower.includes('arc')) {
    return 'intel';
  }
  return 'unknown';
}

export function recommendConsolePreset(primaryGpu: GpuInfo, totalRamGB: number): {
  preset: ConsolePreset;
  reason: string;
} {
  // Upstream LarpCity README recommends Series S for 6-12 GB VRAM cards (stream budget 3977 MB vs 6236 MB on Series X)
  if (primaryGpu.vramMB > 0 && primaryGpu.vramMB <= 12288) {
    return {
      preset: 'series-s',
      reason: `Recommended for ${Math.round(primaryGpu.vramMB / 1024)} GB VRAM (LarpCity recommends Series S for 6–12 GB VRAM cards for stable streaming).`
    };
  }
  if (totalRamGB > 0 && totalRamGB < 24) {
    return {
      preset: 'series-s',
      reason: `Recommended for ${totalRamGB} GB system RAM to reduce memory pressure.`
    };
  }
  return {
    preset: 'series-x',
    reason: `Your ${primaryGpu.name} (${Math.round(primaryGpu.vramMB / 1024)} GB VRAM) has sufficient headroom for the full Xbox Series X preset.`
  };
}

export async function getDiskFreeBytes(targetPath: string): Promise<number> {
  if (process.platform !== 'win32') {
    return 100 * 1024 * 1024 * 1024;
  }
  try {
    const driveLetter = (targetPath.match(/^([A-Za-z]):/)?.[1] || 'C').toUpperCase();
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `(Get-PSDrive -Name '${driveLetter}' -ErrorAction SilentlyContinue).Free`
      ],
      { timeout: 6000 }
    );
    const parsed = Number(stdout.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function detectHardware(checkDrivePath = 'C:\\'): Promise<HardwareInfo> {
  const cpus = os.cpus();
  const cpuName = cpus[0]?.model?.trim() || 'Unknown CPU';
  const cpuCores = cpus.length || 1;
  const totalRamGB = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  let osVersion = `${os.type()} ${os.release()}`;
  let gpus: GpuInfo[] = [];

  if (process.platform === 'win32') {
    try {
      const psScript = `
$os = (Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue)
$osStr = if ($os) { "$($os.Caption) ($($os.Version))" } else { "Windows" }
$regVram = @{}
Get-ItemProperty "HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*" -ErrorAction SilentlyContinue | ForEach-Object {
  $desc = $_.DriverDesc
  $qw = $_.'HardwareInformation.qwMemorySize'
  if ($desc -and $qw) { $regVram[$desc] = [int64]$qw }
}
$cards = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object {
  $name = [string]$_.Name
  $bytes = if ($regVram.ContainsKey($name)) { $regVram[$name] } else { [int64]$_.AdapterRAM }
  [PSCustomObject]@{
    name = $name
    vramMB = [math]::Round($bytes / 1MB)
    driverVersion = [string]$_.DriverVersion
  }
}
[PSCustomObject]@{ os = $osStr; gpus = @($cards) } | ConvertTo-Json -Depth 4 -Compress
`;
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-Command', psScript],
        { timeout: 8000 }
      );
      const parsed = JSON.parse(stdout.trim());
      if (parsed.os) osVersion = parsed.os;
      if (Array.isArray(parsed.gpus)) {
        gpus = parsed.gpus
          .filter((g: { name?: string }) => g.name && !g.name.toLowerCase().includes('microsoft basic'))
          .map((g: { name: string; vramMB?: number; driverVersion?: string }) => ({
            name: g.name,
            vendor: classifyGpuVendor(g.name),
            vramMB: Number(g.vramMB) || 0,
            driverVersion: g.driverVersion || 'Unknown'
          }));
      }
    } catch {
      // Fallback below
    }
  }

  if (gpus.length === 0) {
    gpus = [{ name: 'Unknown GPU', vendor: 'unknown', vramMB: 0, driverVersion: 'Unknown' }];
  }

  // Prefer discrete NVIDIA/AMD/Intel Arc GPU with highest VRAM
  const sorted = [...gpus].sort((a, b) => {
    const score = (g: GpuInfo) =>
      (g.vendor === 'nvidia' ? 300000 : g.vendor === 'amd' ? 200000 : g.vendor === 'intel' ? 100000 : 0) +
      g.vramMB;
    return score(b) - score(a);
  });
  const primaryGpu = sorted[0];

  const diskFreeBytes = await getDiskFreeBytes(checkDrivePath);
  const diskFreeGB = Math.round((diskFreeBytes / (1024 * 1024 * 1024)) * 10) / 10;
  const rec = recommendConsolePreset(primaryGpu, totalRamGB);

  return {
    gpus: sorted,
    primaryGpu,
    cpuName,
    cpuCores,
    totalRamGB,
    osVersion,
    diskFreeGB,
    recommendedConsole: rec.preset,
    recommendedReason: rec.reason,
    recommendedGpuBuild: primaryGpu.vendor === 'unknown' ? 'nvidia' : primaryGpu.vendor
  };
}
