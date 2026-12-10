# Changelog

## [1.0.0] - 2026-12-09

### Added
- Custom frameless dark desktop UI inspired by modern gaming launchers with collapsible sidebar, top navigation (`PLAY`, `MODS`, `SAVES`, `SETTINGS`, `LOG`, `CRASH`), and remembered window bounds.
- Intelligent dependency-aware LarpCity GitHub release resolver (pagination, FULL/UPDATE/EXE chain resolution, GPU vendor matching, SHA-256 verification, rollback safety, and multi-version management).
- Real GTA VI game directory validation and auto-detection.
- Complete real Xbox Connected Storage save integration (auto-discovery, live directory watcher, ZIP backups with SHA-256 manifests, restore with safety backup, import/export, rename, delete).
- Real process-tracked playtime recording and session history.
- Automated Menyoo DX12 installer with `dxgi_chain.dll` compatibility preservation, config preservation, hotkey editor, enable/disable/uninstall, local mod ZIP manager, and built-in P2P Co-Op relay controls.
- Real-time log viewer, crash report analyzer, and username-sanitized diagnostics export.
- Windows x64 NSIS installer and portable `.exe` build configuration + GitHub Actions CI workflow.
