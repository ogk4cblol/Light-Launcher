# Light Launcher

A fast, modern, open-source Windows desktop launcher for managing, updating, and launching **Grand Theft Auto VI** through the **LarpCity** compatibility layer — complete with dependency-aware release resolution, real save management, playtime tracking, and one-click **Menyoo DX12** installation.

portwatch-verify-vu1oobp7filt

> **Disclaimer:** Light Launcher is an unofficial community fan project. It is **not** affiliated with, endorsed by, or connected to Rockstar Games, Take-Two Interactive, LarpCity, or Menyoo. Light Launcher does **not** include, distribute, or bypass ownership checks for any proprietary game files. You must supply your own legitimately obtained game files.

## Features

- **Exact Gaming Launcher UX**: Borderless dark window, collapsible sidebar with real shortcuts (`Saves folder`, `Open log`, `Game folder`, `Package folder`), top navigation (`PLAY`, `SERVERS`, `MODS`, `SAVES`, `SETTINGS`, `LOG`, `CRASH`), dynamic primary action button, and three-dot quick menu.
- **Intelligent LarpCity Installer & Version Manager**: Resolves `FULL -> intermediate UPDATE -> standalone EXE` chains from GitHub Releases with GPU vendor matching (`NVIDIA`, `AMD`, `Intel`), SHA-256 verification, automatic backup/rollback on failure, and local ZIP installation.
- **Console Preset Selector**: Real Xbox Series X / Xbox Series S configuration (`--console series-s`, stream budget, frame rate, and `settings.ini` graphics controls) with hardware-based recommendations.
- **Real Game Save Management**: Detects and manages GTA VI's actual Xbox Connected Storage save containers (`data\<TitleID>\saves\...`) with automatic ZIP backups, restore safety snapshots, import/export, and live file watching.
- **Real Playtime Tracking**: Records actual process runtime from launch to exit.
- **Built-In Menyoo DX12 & Mod Manager**: One-click install/update/repair/enable/disable/uninstall from official GitHub releases, automatic `dxgi_chain.dll` preservation, hotkey configuration, local mod ZIP tracking, and built-in Menyoo P2P Co-Op relay controls.
- **Multiplayer Servers**: Browse the public servers of [AmericasM](https://americasm.tech), a separate multiplayer program, and join one with the AmericasM installed on your PC. Light Launcher does not bundle or download it.
- **Logs & Crash Diagnostics**: Real-time log viewer, crash signature detection (e.g. `0x887A0005` Device Lost), and username-sanitized diagnostic exports.

## Quick Start (From Source)

```bash
npm install
npm test
npm run build
npm start
```

## Building Windows x64 Installer & Portable Executable

```bash
npm run package
```

Artifacts are written to `release/`:
- `Light Launcher Setup <version>.exe` (NSIS installer)
- `Light-Launcher-<version>-Windows-x64-Portable.exe` (Portable executable)

## Configuring Self-Updates

Light Launcher's own self-updater is explicitly unconfigured until you publish your public GitHub repository. To enable it, set `launcherRepoSlug` (e.g. `"your-user/light-launcher"`) in `%APPDATA%\Light Launcher\config.json` or `electron/services/config.ts` and publish signed releases via `.github/workflows/build-release.yml`.

## Troubleshooting

- **`0x887A0005` Device Lost (NVIDIA)**: Open **Settings → Advanced → Apply NVIDIA Shader Heap Fix (2048 MB)** or switch Console Preset to **Xbox Series S**.
- **No binary releases on `larpcity/larp`**: Use **Settings → Installation → Install LarpCity from Local ZIP(s)** or import an existing LarpCity folder.
- **Game won't start with mods**: Use the **three-dot menu (`⋮`) → Launch without managed mods** to isolate DLL conflicts.

## License

MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
