import fs from 'fs';
import path from 'path';
import os from 'os';
import { GameValidationResult } from './types';

export const REQUIRED_GAME_FILES = [
  'game_scarlett_master.exe',
  'MicrosoftGame.Config',
  'common.rpf',
  'data.rpf',
  'levels.rpf',
  'script.rpf',
  'shaders.rpf',
  'textures.rpf'
];

export const OPTIONAL_GAME_FILES = [
  'audio.rpf',
  'anim.rpf',
  'movies.rpf',
  'navmeshes.rpf',
  'packs.rpf',
  'appdata0.rpf',
  'Bink2Scarlett.dll'
];

export function validateGameDirectory(gameDir: string): GameValidationResult {
  const result: GameValidationResult = {
    valid: false,
    gameDir: gameDir || '',
    executablePath: gameDir ? path.join(gameDir, 'game_scarlett_master.exe') : '',
    missingRequired: [],
    missingOptional: [],
    totalSizeBytes: 0,
    rpfCount: 0,
    splashPath: null,
    logoPath: null,
    iconPath: null,
    warnings: []
  };

  if (!gameDir || !fs.existsSync(gameDir) || !fs.statSync(gameDir).isDirectory()) {
    result.missingRequired = [...REQUIRED_GAME_FILES];
    return result;
  }

  for (const file of REQUIRED_GAME_FILES) {
    const full = path.join(gameDir, file);
    if (!fs.existsSync(full)) {
      result.missingRequired.push(file);
    } else {
      try {
        const st = fs.statSync(full);
        if (st.size === 0) {
          result.warnings.push(`${file} is 0 bytes (possibly corrupted).`);
        }
        result.totalSizeBytes += st.size;
      } catch {
        result.warnings.push(`Could not read metadata for ${file}.`);
      }
    }
  }

  for (const file of OPTIONAL_GAME_FILES) {
    const full = path.join(gameDir, file);
    if (!fs.existsSync(full)) {
      result.missingOptional.push(file);
    } else {
      try {
        result.totalSizeBytes += fs.statSync(full).size;
      } catch {
        // ignore
      }
    }
  }

  try {
    const entries = fs.readdirSync(gameDir);
    result.rpfCount = entries.filter((e) => e.toLowerCase().endsWith('.rpf')).length;
  } catch {
    // ignore
  }

  const splash = path.join(gameDir, 'xbs_splash.png');
  const logo = path.join(gameDir, 'xbs_logo_480.png');
  const icon = path.join(gameDir, 'xbs_logo_44.png');
  if (fs.existsSync(splash)) result.splashPath = splash;
  if (fs.existsSync(logo)) result.logoPath = logo;
  if (fs.existsSync(icon)) result.iconPath = icon;

  result.valid = result.missingRequired.length === 0;
  return result;
}

/**
 * Auto-detects GTA VI game directories and existing LarpCity directories
 * using generic user-agnostic locations (never hardcoded personal usernames).
 */
export function autoDetectDirectories(): { gameDirs: string[]; larpDirs: string[] } {
  const home = os.homedir();
  const candidates = [
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    path.join(home, 'Games'),
    'C:\\Games',
    'D:\\Games',
    'E:\\Games',
    'G:\\Games',
    'D:\\',
    'E:\\',
    'G:\\'
  ];

  const gameDirs = new Set<string>();
  const larpDirs = new Set<string>();

  for (const base of candidates) {
    if (!fs.existsSync(base)) continue;
    try {
      const entries = fs.readdirSync(base, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const full = path.join(base, entry.name);
        if (fs.existsSync(path.join(full, 'game_scarlett_master.exe'))) {
          gameDirs.add(full);
        }
        if (fs.existsSync(path.join(full, 'bin', 'larp.exe'))) {
          larpDirs.add(full);
          // Also inspect its game-dir.txt if present
          const gdTxt = path.join(full, 'game-dir.txt');
          if (fs.existsSync(gdTxt)) {
            try {
              const linked = fs.readFileSync(gdTxt, 'utf8').split(/\r?\n/)[0]?.trim();
              if (linked && fs.existsSync(path.join(linked, 'game_scarlett_master.exe'))) {
                gameDirs.add(linked);
              }
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // ignore permission errors on system roots
    }
  }

  return {
    gameDirs: Array.from(gameDirs),
    larpDirs: Array.from(larpDirs)
  };
}
