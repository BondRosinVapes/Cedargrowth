// Temporary Sales Portal passwords. The plaintext exists only in memory and in
// the invite email. At rest this module stores a scrypt hash. Nothing here
// logs the password, and nothing here sends mail or talks to Supabase.

import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

export const TEMP_PASSWORD_DAYS = 7;
export const TEMP_PASSWORD_LENGTH = 16;
export const SET_OWN_PASSWORD_PATH = '/sales/signin/set-password';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGIT = '23456789';
const ALPHABET = `${LOWER}${UPPER}${DIGIT}`;

const HASH_RE = /^scrypt\$16384\$8\$1\$([A-Za-z0-9_-]{20,})\$([A-Za-z0-9_-]{40,})$/;

function scryptKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (err, derived) => {
      if (err) reject(err);
      else resolve(derived as Buffer);
    });
  });
}

export type StoredTempPassword = {
  userId: string;
  email: string;
  passwordHash: string;
  expiresAt: string;
};

export type SignInDecision =
  | { kind: 'ok'; next: string; mustChangePassword: false }
  | { kind: 'must_change'; next: string; mustChangePassword: true }
  | { kind: 'expired'; error: string };

function pick(alphabet: string): string {
  return alphabet[randomInt(alphabet.length)] ?? '';
}

// 16 characters from a cryptographic generator. At least one lowercase letter,
// one uppercase letter and one digit, with look-alike characters left out so
// the password can be typed from the email.
export function generateTemporaryPassword(): string {
  const chars = Array.from({ length: TEMP_PASSWORD_LENGTH }, () => pick(ALPHABET));
  const required = [pick(LOWER), pick(UPPER), pick(DIGIT)];
  for (let i = 0; i < required.length; i += 1) chars[i] = required[i] ?? chars[i] ?? 'a';
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const swap = chars[i];
    chars[i] = chars[j] ?? '';
    chars[j] = swap ?? '';
  }
  return chars.join('');
}

export async function hashTemporaryPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function temporaryPasswordMatches(password: string, passwordHash: string): Promise<boolean> {
  const match = HASH_RE.exec(passwordHash);
  if (!match) return false;
  const salt = Buffer.from(match[1] ?? '', 'base64url');
  const expected = Buffer.from(match[2] ?? '', 'base64url');
  if (salt.length < 16 || expected.length !== SCRYPT_KEYLEN) return false;
  const derived = await scryptKey(password, salt);
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function tempPasswordExpiresAt(now: Date): string {
  return new Date(now.getTime() + TEMP_PASSWORD_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function formatTempPasswordExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return `${TEMP_PASSWORD_DAYS} days after it was sent`;
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
  return `${formatted} ET`;
}

// A missing row is an existing account: sign-in is unchanged. A live row must
// change the password before any portal page. An expired row cannot sign in.
export function decidePortalSignIn(input: { row: StoredTempPassword | null; now: Date; next: string }): SignInDecision {
  if (!input.row) return { kind: 'ok', next: input.next, mustChangePassword: false };
  const expires = Date.parse(input.row.expiresAt);
  if (!Number.isFinite(expires) || expires <= input.now.getTime()) {
    return { kind: 'expired', error: 'That temporary password has expired. Ask an admin to send a new invite.' };
  }
  return { kind: 'must_change', next: SET_OWN_PASSWORD_PATH, mustChangePassword: true };
}
