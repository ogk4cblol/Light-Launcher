# Security Policy

## Supported Versions

Only the latest release of **Light Launcher** receives security updates.

## Security Guarantees

- **HTTPS-only downloads** restricted to official GitHub release hosts (`github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com`, `api.github.com`).
- **Archive extraction safety**: Every ZIP entry is checked for path traversal (`..`), absolute paths, and drive-letter escapes before writing to disk.
- **No command execution from release notes**: Release descriptions are parsed strictly as text.
- **Strict Electron sandboxing**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, minimal typed IPC bridge.
- **No hidden telemetry or credential storage**: Light Launcher never uploads personal files, game saves, or analytics.
- **Sanitized diagnostic exports**: Exported diagnostic logs automatically redact your Windows username and home directory path.

## Reporting a Vulnerability

Please report security issues privately through GitHub Security Advisories on the repository rather than opening a public issue.
