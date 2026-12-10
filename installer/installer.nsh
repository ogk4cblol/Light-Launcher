; Light Launcher + Save Editor — Custom NSIS Installer Macros
; Supports clean in-place upgrades (preserving all settings, saves, and backups)
; plus optional online update check against https://srv1693341.hstgr.cloud/api/v1/updates
; with /NOUPDATECHECK loop protection and automatic offline fallback.

!macro customInit
  ; Check if /NOUPDATECHECK was passed to prevent recursive installer loops
  ${GetParameters} $R0
  ${GetOptions} $R0 "/NOUPDATECHECK" $R1
  IfErrors 0 skipOnlineUpdateCheck

  ; Quick non-blocking HTTPS check against official Light Launcher Update API (5s timeout)
  ; If offline or up to date, exits 0 silently and continues the bundled installer.
  nsExec::ExecToStack 'powershell.exe -NoProfile -WindowStyle Hidden -Command "try { $$r = Invoke-RestMethod -Uri \"https://srv1693341.hstgr.cloud/api/v1/updates?current=${VERSION}&channel=stable&os=win32&arch=x64\" -TimeoutSec 5; if ($$r -and $$r.version -and $$r.installerUrl -and $$r.sha256) { Write-Output ($$r.version + \"|\" + $$r.installerUrl + \"|\" + $$r.sha256) } } catch {}"'
  Pop $0
  Pop $1
  StrCmp $1 "" skipOnlineUpdateCheck

  ; Parse version|url|sha256
  MessageBox MB_YESNO|MB_ICONINFORMATION "A newer version of Light Launcher is available!$\r$\n$\r$\nThis installer: v${VERSION}$\r$\nLatest release available online.$\r$\n$\r$\nClick YES to download, verify SHA-256, and launch the latest installer.$\r$\nClick NO to continue installing v${VERSION}." IDYES downloadNewer IDNO skipOnlineUpdateCheck

  downloadNewer:
    nsExec::ExecToStack 'powershell.exe -NoProfile -WindowStyle Hidden -Command "try { $$r = Invoke-RestMethod -Uri \"https://srv1693341.hstgr.cloud/api/v1/updates?current=${VERSION}&channel=stable&os=win32&arch=x64\" -TimeoutSec 10; $$out = Join-Path $$env:TEMP (\"Light-Launcher-Setup-\" + $$r.version + \".exe\"); Invoke-WebRequest -Uri $$r.installerUrl -OutFile $$out -UseBasicParsing -TimeoutSec 120; $$h = (Get-FileHash -Path $$out -Algorithm SHA256).Hash.ToLower(); if ($$h -ne $$r.sha256.ToLower()) { Remove-Item $$out -Force; exit 2 }; Start-Process -FilePath $$out -ArgumentList \"/NOUPDATECHECK\"; exit 0 } catch { exit 1 }"'
    Pop $2
    StrCmp $2 "0" 0 updateFailed
    Quit

  updateFailed:
    MessageBox MB_OK|MB_ICONEXCLAMATION "Could not download or verify the newer installer. Continuing with bundled v${VERSION}."

  skipOnlineUpdateCheck:
!macroend
