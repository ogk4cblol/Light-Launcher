/**
 * Embedded Ed25519 public verification key for Light Launcher signed updates.
 * ONLY the public key is ever embedded in distributed clients or committed to git.
 * The corresponding private key is stored offline/in protected CI secrets.
 */
export const LAUNCHER_UPDATE_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA84qNDUmqmb3r/8BbhFZysWv/ySMdhOVJ9i23GSHK5Rc=
-----END PUBLIC KEY-----`;

export const DEFAULT_UPDATE_SERVER_URL = 'https://srv1693341.hstgr.cloud';
