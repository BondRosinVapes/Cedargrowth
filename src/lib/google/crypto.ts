// AES-256-GCM for Google refresh tokens at rest and for the short-lived OAuth
// state cookie. Key from GOOGLE_TOKEN_ENC_KEY; each purpose gets its own
// HKDF-derived subkey, and the owner's address is bound in as associated data
// so a ciphertext cannot be moved to another row. Plaintext never leaves the
// server and is never logged.

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';

export type Purpose = 'refresh_token' | 'oauth_state';

function subkey(key: Buffer, purpose: Purpose): Buffer {
  return Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), `cedargrowth-google-${purpose}`, 32));
}

function b64u(buf: Buffer): string {
  return buf.toString('base64url');
}

export function seal(key: Buffer, purpose: Purpose, aad: string, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', subkey(key, purpose), iv);
  cipher.setAAD(Buffer.from(`${purpose}:${aad}`, 'utf8'));
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [VERSION, b64u(iv), b64u(body), b64u(cipher.getAuthTag())].join('.');
}

// Returns null for anything that does not decrypt and authenticate.
export function open(key: Buffer, purpose: Purpose, aad: string, sealed: string): string | null {
  const parts = typeof sealed === 'string' ? sealed.split('.') : [];
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const body = Buffer.from(parts[2], 'base64url');
    const tag = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv('aes-256-gcm', subkey(key, purpose), iv);
    decipher.setAAD(Buffer.from(`${purpose}:${aad}`, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
