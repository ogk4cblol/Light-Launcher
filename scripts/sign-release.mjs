#!/usr/bin/env node
/**
 * Signs a Light Launcher Windows installer with the local Ed25519 private key
 * and writes release/update-manifest.json + release/SHA256SUMS.txt.
 *
 * The private key lives OUTSIDE the repository (default: ~/.light-launcher-signing/ed25519-private.pem)
 * or is passed via LIGHT_LAUNCHER_SIGNING_KEY_PEM in CI secrets.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const releaseDir = path.join(root, 'release');

const version = process.env.RELEASE_VERSION || pkg.version;
const channel = process.env.RELEASE_CHANNEL || (version.includes('-') ? 'beta' : 'stable');
const notesFile = process.env.RELEASE_NOTES_FILE || '';
const releaseNotes =
  process.env.RELEASE_NOTES ||
  (notesFile && fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8') : `Light Launcher v${version} with Save Editor`);

const preferredInstaller = 'Save-Editor-Setup.exe';
const legacyInstaller = `Light Launcher Setup ${version}.exe`;
const installerName = fs.existsSync(path.join(releaseDir, preferredInstaller))
  ? preferredInstaller
  : legacyInstaller;
const portableName = `Light-Launcher-${version}-Windows-x64-Portable.exe`;
const installerPath = path.join(releaseDir, installerName);
const portablePath = path.join(releaseDir, portableName);

if (!fs.existsSync(installerPath)) {
  console.error(`Installer not found: ${installerPath}`);
  process.exit(1);
}

const privKeyPem =
  process.env.LIGHT_LAUNCHER_SIGNING_KEY_PEM?.replace(/\\n/g, '\n') ||
  fs.readFileSync(path.join(os.homedir(), '.light-launcher-signing', 'ed25519-private.pem'), 'utf8');

function sha256File(filePath) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(filePath));
  return h.digest('hex').toLowerCase();
}

const installerSha = sha256File(installerPath);
const installerSize = fs.statSync(installerPath).size;
const hasPortable = fs.existsSync(portablePath);
const portableSha = hasPortable ? sha256File(portablePath) : null;

const signedPayload = JSON.stringify({
  app: 'Light Launcher',
  version,
  channel,
  sha256: installerSha,
  sizeBytes: installerSize,
  installerFileName: installerName
});

const signature = crypto.sign(null, Buffer.from(signedPayload, 'utf8'), privKeyPem).toString('base64');

const manifest = {
  app: 'Light Launcher',
  version,
  channel,
  publishedAt: new Date().toISOString(),
  releaseNotes,
  os: ['win32'],
  arch: ['x64'],
  minWindowsBuild: 19041,
  minVersion: '1.0.0',
  installerFileName: installerName,
  portableFileName: hasPortable ? portableName : null,
  sizeBytes: installerSize,
  sha256: installerSha,
  signature,
  signatureAlgorithm: 'ed25519'
};

fs.writeFileSync(path.join(releaseDir, 'update-manifest.json'), JSON.stringify(manifest, null, 2));

const sums = [`${installerSha}  ${installerName}`];
if (hasPortable && portableSha) sums.push(`${portableSha}  ${portableName}`);
fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n');

console.log(`Signed release v${version} (${channel}):`);
console.log(`  Installer: ${installerName} (${(installerSize / 1048576).toFixed(1)} MB)`);
console.log(`  SHA-256:   ${installerSha}`);
console.log(`  Manifest:  release/update-manifest.json`);
