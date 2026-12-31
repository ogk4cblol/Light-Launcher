# Changelog

## [Unreleased]

### Added
- Servers page with the public servers of AmericasM, a separate multiplayer program. Join opens the AmericasM installed on the PC; Light Launcher does not bundle or download it.

## [1.6.6] - 2026-12-14

### Fixed
- Verify Installation now checks the active runtime, so an installed VODKA, LarpCity AMD, or Darner runtime is not reported as missing.
- Crash reports describe compatibility-layer faults without naming LarpCity when another runtime is active.
- The Play page names the active runtime instead of labeling VODKA and LarpCity AMD as LarpCity.

## [1.6.5] - 2026-12-14

### Fixed
- Removed the LarpCity-only runtime update checker from Settings. Runtime update checks stay on the main page and cover every runtime.
- Automatic runtime update install applies to VODKA, LarpCity, LarpCity AMD, and Darner, and waits while the game is running.

## [1.6.4] - 2026-12-14

### Fixed
- Settings dropdowns stay inside the window and scroll when the options do not fit, including NVIDIA Reflex and Texture Detail.
- The home menu scrolls when it is taller than the window.

## [1.6.3] - 2026-12-14

### Fixed
- Menyoo DX12 installs into VODKA, LarpCity, LarpCity AMD, and Darner instead of requiring LarpCity.
- Dropdown menus stay inside the window, and long labels wrap instead of being cut off.
- Graphics settings now include HDR, frame generator, panel scale, and upscaler sharpening, plus the remaining VODKA controls.

## [1.6.2] - 2026-12-14

### Added
- VODKA runtime support, including install and update from the runtime manager without starting the game.
- Save Garage 1.61.0, with Missions and news read-state editing.
- Shared picture settings for VODKA, LarpCity, and LarpCity AMD.

### Fixed
- Runtime install and update no longer launch the game.
- Crash reports describe null-pointer faults that happen inside the game runtime.

## [1.6.1] - 2026-12-10

### Fixed
- **Fixed `Commit Failed: selection_changed` on Save Edits & 100% Checklist**:
  - Updated `saveEditorClient.commitPatch()`, `restoreOriginal()`, and `closeLocalEdit()` to send the live `selectionId` and `slot` fields required by Save Garage v1.56+, and properly await background patch/restore jobs via `waitForJob()` before refreshing or applying changes.
- **Fixed `Cannot read properties of null (reading 'toLowerCase')` UI Crash in Wardrobe / Tattoos / Outfits**:
  - Guarded all `.toLowerCase()` filter/search operations across `CustomSelect`, `WardrobePanel`, `GaragePanel`, `ArsenalPanel`, `TrophiesPanel`, and `RawInspectorPanel` against `null` names returned by the Save Garage engine (85 tattoos and 186 outfits have `name: null`).
- **Fixed 100% Completion `compendium` & `collectibles` Payloads**:
  - Updated `compendium` (`unverified_ok: true` for vehicles) and `collectibles` (`watch_items: 'skip', card_character: 'lucia'`) so staging and committing all 12 Completion Boost Modules succeeds cleanly in one pass.
- **Full Saved Outfits, Barber Studio, & Tattoo Removal Support**:
  - Added a dedicated **Saved Outfits** tab inside **Wardrobe & Style** (248 Lucia outfits & 193 Jason outfits with verified filter and safe fallback names).
  - Fixed **Barber Studio** to read `items.barber.offer[charKey]` so all hairstyles, hair colors, beards, brows, and lashes populate and apply cleanly.
  - Fixed **Tattoo Parlor** ownership tracking (`items.tattoos.characters[charKey].have`) and added one-click **Remove Tattoo** support.
- **Clearer `0xC0000005` (`3221225477`) Crash Analysis**:
  - Added explicit detection in the Crash Analyzer for `game_scarlett_master` Access Violation / `BacktraceBreakpad` crashes so testers clearly see when a crash originated inside the game/runtime rather than Light Launcher.

## [1.6.0] - 2026-12-10

### Major Overhaul — Save Editor v2
- **Real Binary ASAV Header Parsing (`electron/services/asavParser.ts`)**:
  - Reads the real GTA VI ASAV v1/v2 `0x170`-byte unencrypted header directly from every discovered save file (`0x20` timestamp, `0x28` UTF-16LE mission title, `0x128` slot identifier, `0x150` autosave flag, `0x158` float32 story completion %, `0x15C` slot index, `0x160` Jenkins OAT checksum).
  - Displays saves cleanly in the same readable format as the in-game Load menu (e.g. `(Autosave) Checking Out (37.6%)`, `Caught Slipping (63.4%)`) instead of raw internal container IDs like `SARC0015 - v58`.
  - Automatically skips non-story files (`SettingsProfileSettings`, `Player`) and caches parsed headers by mtime & file size for instant re-scans.
- **Complete Multi-Slot & Multi-Platform Save Discovery**:
  - Scans up to 5 directory levels across LarpCity, LarpCity AMD, Darner (all profiles), downloaded Xbox Live Cloud batches, and custom save directories so every valid manual save and autosave slot is discovered.
- **Redesigned In-Game Style Save Browser (`My Saves`)**:
  - Clean split-pane layout with Platform tabs (`All`, `PC Port`, `Xbox Series`, `PlayStation 5`), Build/Profile selector, Search by mission name, Sort by date / completion / mission name / slot, Refresh, Add Folder, Import Save, Duplicate Save (allocates next free slot), Safe Delete (auto-creates ZIP backup + confirmation), Open Folder, and collapsible Advanced Technical Details.
- **Reorganized Save Editor Navigation & Backups Manager**:
  - Logical categories (`My Saves`, `Overview`, `Money & Stats`, `Player & World`, `Weapons & Inventory`, `Vehicles`, `Wardrobe & Style`, `Story Progress`, `Missions & Trophies`, `Xbox & PS5 Sync`, `Backups & Recovery`, `Advanced Inspector`).
  - Added Backup Deletion with confirmation in `Backups & Recovery`, removed unrelated crash log cleanup from the Save Editor, and added an honest Format Support matrix.
- **Near-Instant Launcher Update Detection**:
  - Upgraded `LauncherUpdater` to query both the Light Launcher VPS API and GitHub Releases API in parallel (`5s` timeout, `Cache-Control: no-cache`, mandatory Ed25519 signature verification), eliminating the previous 5-minute VPS sync lag.
  - Reduced VPS backend sync interval (`server/server.mjs`) from 5 minutes to 60 seconds.
- **Regression Tests**:
  - Added unit & round-trip tests in `tests/asavAndSaveDiscovery.test.ts` verifying ASAV header parsing, checksum validation, multi-slot detection, byte-for-byte duplication, safe backup-before-delete, and game-running protection.

## [1.5.6] - 2026-12-10

### Fixed
- **Xbox Cloud "Open in Editor" Error Unpacking & Local-Edit Reset**:
  - Fixed `waitForJob()` and `formatConsoleError()` to properly unpack `{ code, detail }` error objects returned by Save Garage's `JOB['error']` (previously turned into `[object Object]` → `"Action completed."`).
  - Always closes any active PC local-edit session (`POST /api/local-close`) before opening Xbox Cloud saves into Save Editor, even if UI state was stale.

## [1.5.5] - 2026-12-09

### Improved
- **Per-Save Open Button for Xbox Cloud Saves**: Added an **Open in Editor** button directly on every downloaded Xbox Cloud save card so you can choose the exact save slot to open (e.g. Autosave vs Manual save).
- **Strict Platform Isolation in Save Sources & Platforms**:
  - **PC Port** tab now shows only PC Port runtimes/directories (`LarpCity`, `LarpCity AMD`, `Darner`) and PC Port import options.
  - **Xbox Series** tab hides PC Port & PS5 directories, shows only Xbox Series sources/import options, and provides a one-click **Open Xbox Live Cloud Sync** button.
  - **PlayStation 5** tab hides PC Port & Xbox directories, shows only PS5 sources/import options, and provides a one-click **Open PS5 Data Transfer / GarlicSaves** button.

## [1.5.4] - 2026-12-09

### Fixed
- **Open Downloaded Xbox Cloud Saves in Save Editor**: Automatically closes any active PC local-edit session (`POST /api/local-close`) before opening downloaded Xbox Cloud saves (`POST /api/xbox-cloud/editor`), fixing the `"busy"` / `"Action completed."` error when switching from a PC save to an Xbox Cloud save.

## [1.5.3] - 2026-12-09

### Fixed
- **Xbox Live Cloud Sign-In Blackscreen Crash & CMD Popup**:
  - Fixed a React crash in `ConsoleTransferPanel` where background job log entries (`{ t, m }` objects returned by the Save Garage engine) were rendered directly as React children, causing the entire app to blackscreen immediately upon clicking **Sign In with Xbox** (or starting any PS5 transfer job).
  - Updated `launch_xbox_app_broker.ps1` to launch the Windows Xbox app sign-in broker via `conhost.exe --headless` (with automatic fallback), eliminating the brief CMD/PowerShell console popup.
  - Added `waitForJob()` completion handling and clear human-readable diagnostics for every Xbox error code (`xbox_signed_out`, `xbox_app_missing`, `xbox_gaming_services`, `xbox_signin_expired`, `xbox_broker_timeout`, `xbox_cloud_locked`, etc.).
- **PlayStation 5 Sync Fixes**:
  - Fixed PS5 **Paired** badge, **Re-Pair**, and **Forget Pairing** state to read the engine's top-level `state.paired` flag accurately.
  - Fixed the optional **Own Jailbroken PS5 Worker** configuration to send `jobPort` (default `9022` / `9023`) matching the Save Garage backend API.
- **PC Save Discovery & Runtime Shortcuts**:
  - Added automatic PC save discovery for **LarpCity AMD** (`iceboerg00/larp-amd`) installations in Save Editor alongside LarpCity and Darner.
  - Fixed `logs\play.log` and `options.ini` shortcuts to resolve `LarpCity AMD`'s install directory when `larp-amd` is active.
- **Global React `ErrorBoundary`**:
  - Wrapped the application root in a dark-themed `ErrorBoundary` with **Try Again** and **Reload Launcher** recovery controls so an unexpected UI error can never blackscreen the launcher.

## [1.5.2] - 2026-12-09

### Added
- **First-Class `LarpCity AMD` Port Support (`github.com/iceboerg00/larp-amd`)**:
  - Added **LarpCity AMD** alongside **LarpCity** and **Darner** in both the `PLAY` page Runtime selector and the **Runtime Manager** modal.
  - Supports one-click Install, Update, Repair/Reinstall, Launch (`PLAY (LARP-AMD)`), Folder shortcut, Release Notes, and safe Uninstall that preserves game files, saves, and other runtimes.
  - Handles mixed calendar and semantic tags on `iceboerg00/larp-amd` (e.g. `amd-4.6.1` over `v2026.12.06-amd-4.5.1`).
- **Strict Latest-Stable Auto-Updates + Per-Port Version Selector (All Ports)**:
  - Automatic updates and default installs for **LarpCity**, **LarpCity AMD**, and **Darner** now **always target the Latest Stable release** and **never** pull Pre-Releases / Experimental builds automatically (e.g. `v1.3.0` on LarpCity, `amd-4.6.1` on LarpCity AMD).
  - Added a **Version Selector** dropdown on every runtime card in **Runtime Manager** letting you explicitly pick **Latest Stable (Recommended)**, **Latest Pre-Release** (e.g. `v1.3.1-rc.3` or `v2026.12.06-amd-4.3-test1`), or **any previous release** and install it on demand.

### Fixed
- **Multi-Platform Release Classification (`v1.3.0`)**: Fixed `classifyReleases()` and `detectAssetGpuVendor()` so multi-platform releases like `LarpCity v1.3.0 - NVIDIA, AMD and Linux` are never skipped or misclassified by vendor title, cleanly selecting the exact Windows NVIDIA or AMD ZIP asset.

## [1.5.1] - 2026-12-09

### Added
- **Full Native Xbox Live Cloud & PlayStation 5 Sign-In / Pull / Send-Back (`Xbox & PS5 Sync`)**:
  - **Xbox Series X|S (Xbox Live Cloud Connected Storage)**: Guided 4-step workflow inside Save Editor — Sign in with Xbox (Windows Microsoft broker + Open Xbox App helper), confirm account & connect to GTA VI Cloud Storage, download cloud saves and open directly in Save Editor (with automatic `xbox_sync()`), and send edited saves back to Xbox Cloud (with pre-upload backup & restore).
  - **PlayStation 5 (GarlicSaves + PS5 Data Transfer + Own Jailbroken PS5 Worker)**: Guided 4-step workflow — GarlicSaves device-code sign-in (with browser launch, code copy, countdown & optional jailbroken PS5 worker settings), LAN PS5 discovery / Connect Last PS5 / manual IP + Windows Firewall helper, PS5 Data Transfer pairing & save download/decrypt, and re-signed Send Back to PS5 (with optional account transfer & IPv4/IPv6 toggles).
  - Clicking **`Xbox`** or **`PS5`** in the Save Editor top bar now jumps straight into the corresponding console sign-in & transfer flow, and **`Apply Changes`** adapts dynamically to **`Send to Xbox`** / **`Send to PS5`** during active console sessions.

## [1.5.0] - 2026-12-09

### Fixed & Upgraded
- **Direct GitHub LarpCity Release Resolution (`github.com/larpcity/larp`)**: Fixed LarpCity falling back to manual ZIP prompts by adding a 3-tier resilient release discovery pipeline (`/releases`, `/releases/latest`, `releases.atom`, `/releases/tags/<tag>`, and `expanded_assets` HTML fallback) with 90-second response caching, automatic GPU vendor matching (NVIDIA / AMD / Intel Arc), Linux filtering, and native SHA-256 digest extraction. Install, Update, and Repair/Reinstall now pull directly from GitHub.
- **`@larpc` Local Folder Priority**: Prioritized `Downloads\larpc` for automatic LarpCity detection and startup migration from legacy `Downloads\Larp`.
- **Portal-Rendered Dropdowns, Modals & Toasts (Zero Z-Index Clipping)**: Rebuilt `CustomSelect`, `ConfirmDialog`, `RuntimeManagerPanel`, `LauncherUpdateModal`, `UpdateModal`, `VersionsModal`, `OnboardingWizard`, Save Editor modals, and `ToastCenter` using React Portals into `document.body` (`z-index: 9500–9999`) so dropdowns and popups can never disappear underneath sibling glass panels.
- **Redesigned Update System**: Added `LauncherUpdateModal` with clear **Required vs Optional** badges, Installed → Latest version strip, changelog viewer, live download progress bar (%, MB/MB, speed, ETA, Ed25519 + SHA-256 verification), error retry button, and toast deduplication.
- **Privacy & Infrastructure Scrub**: Removed all exposed private update hostnames (`hstgr.cloud`) from Settings UI, renderer IPC state, error messages, toast notifications, and exported crash diagnostics.
- **Menyoo Hotkey Normalization**: Mapped Windows VK codes (`115–121` → `F4–F10`, `45` → `Insert`) so `open_key = 118` cleanly displays `F7` instead of "Select an option...".
- **Save Editor Overhaul & Platform Switcher**: Added persistent **`PC` · `Xbox` · `PS5`** platform switcher tabs directly in the Save Editor toolbar, sidebar quick-search filter, dedicated **Backups & Tools** section (backup restore + crash log cleanup + platform compatibility matrix), custom dark `-`/`+` numeric steppers with zero native white spinbox arrows or double focus borders, and sleek arrow-free WebKit scrollbars.
- **Debloating & Startup Branding**: Removed dead iframe header hooks & unused CSP `frame-src`, added instant-frame `LIGHT LAUNCHER` boot splash in `index.html`, and preserved crisp runtime status indicators (`Ready` / `Update` / `Repair` / `Missing`) right on the main `PLAY` page.

## [1.4.0] - 2026-12-09

### Added
- **PLAY Page Runtime Selector & Management Panel**: Moved LarpCity and Darner installation, updating, repairing, verification, release notes, optional Darner dependencies (`get-fsr`, `get-d3d12`), and safe manifest-tracked uninstallation out of Save Editor and directly into the main `PLAY` page. The primary launch button automatically adapts (`PLAY`, `PLAY (DARNER)`, `INSTALL LARPCITY`, `INSTALL DARNER`, `UPDATE`, `REPAIR`, `LOCATE GAME`, `RUNNING`).
- **Complete Multi-Runtime & Multi-Platform Save Discovery**: Added real save source detection across LarpCity installations, Darner installations & profiles (`data`, `data-profile2`, etc.), different installed builds, PC Port (ASAV v2), Xbox Series (ASAV v2), PlayStation 5 (`chives.dat` / Slayer), Decrypted JSAV, manually imported archives, and user-picked custom save directories. Honest format sniffing displays compatibility and prevents editing unsupported files.
- **Polished Save Source Browser & Preference Persistence**: Browse detected runtimes/builds, filter by platform, refresh detected saves, pick or open save directories, import external console/PC saves, export compatible archives (`pcport`, `xbox`, `ps5-file`, `ps5-container`), and apply edits directly to the selected runtime's save folder with automatic backups.
- **Full Crash Log Management (`CRASH` Tab)**: Added Refresh, Clear All (with confirmation modal & optional verified runtime `crashes.log` removal that never touches game files or saves), Delete individual crash reports, Copy, Export individual report, Open Crash Folder, Search & Filter, instant TopBar crash badge clearing, and a clean empty state.

### Changed
- **Restored Light Launcher Branding Everywhere**: Restored the original **Light Launcher** startup loading screen with the gradient `L` + gold star emblem, window title (`Light Launcher`), installer artifact name (`Light-Launcher-Setup.exe`), Settings/About copy, and update banner. Save Editor remains strictly the name of the integrated save editing feature.
- **Strict 7-Tab Functional Separation**: `PLAY` (launching & runtimes), `MODS`, `SAVES`, `SAVE EDITOR`, `SETTINGS`, `LOG`, `CRASH`.

## [1.3.0] - 2026-12-09

### Added
- **Full Darner Runtime Support (`git.gtahub.st/TrustNo1/Darner`)**: Dynamic live Gitea release detection (no hardcoded URLs or versions), automatic detection of existing installations (including external installs), one-click install, update, repair, verification, optional verified dependency installers (`get-fsr` for AMD FSR 3 & `get-d3d12` for D3D12 Agility SDK), and manifest-tracked safe uninstallation.
- **Dedicated Runtime Management Section**: Side-by-side management cards for both Darner and LarpCity inside Save Editor with icons, installed vs. latest compatible versions, auto-detection badges, conflict detection, real-time download progress/speed/ETA, release notes modal, and safe uninstall confirmation previews.
- **Full Undo / Redo & Pending Changes Review**: Multi-step Undo/Redo history (`Ctrl+Z` / `Ctrl+Y`), per-field diff modal (`Original -> Modified`) with individual revert controls, and a non-overlapping sticky bottom action bar.
- **Immersive Compact Save Editor Dashboard**: Compact mission/completion/metadata header, Lucia Caminos & Jason Duval character panels with animated numerical counters, live vitals/garage/map telemetry strip, and compact hover-preview Quick Presets.

### Changed
- **Eliminated Double-Sidebar Clutter**: Outer launcher sidebar hides cleanly while Save Editor is open, leaving a single collapsible category rail with persisted selection and tooltips.
- **Restored Compact Default Window Size (`1280×800`)** and restored the original Light Launcher gradient `L` + gold star icon across app window, installer, and sidebar.
- **Redesigned Floating Notification Popups**: Bottom-right charcoal glass cards with status icon badges, upper-right close buttons, smooth slide/fade transitions, animated dismissal progress bars, and pause-on-hover behavior.
- **Unified Production Installer Name**: Output consolidated to `Save-Editor-Setup.exe` with Ed25519 signature verification and seamless in-place upgrade support.

### Fixed
- **Fixed `"Loaded PC save slot undefined successfully."` bug**: Returned structured slot metadata from `loadPcSaveIntoEditor`, added strict notification sanitization so `undefined`, `null`, `NaN`, or raw JS objects can never appear in user-facing notifications, and added graceful fallback (`"PC save loaded successfully."`).
- **Fixed contradictory wallet cap display** (`$250,000,000` vs `$20,000` soft cap) in Dashboard and Finances so edited balances above the game's normal in-game soft cap are explained accurately instead of silently capping or contradicting displayed totals.
- **Eliminated orange focus outlines** across all controls in favor of subtle purple `:focus-visible` rings and sleek thin custom scrollbars.
- **Fixed Save Import/Export cancel handling** when dismissing native file dialogs.

## [1.2.0] - 2026-12-09

### Changed
- Removed legacy Save Garage frontend code/assets while preserving only the headless Python binary save parsing engine and GPL-3.0 legal notices.
- Launched native React + TypeScript Save Editor workspace with custom controls, Finances, World & Stats, Arsenal, Garage, Wardrobe, 100% Checklist, Trophies, and Raw Inspector panels.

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
