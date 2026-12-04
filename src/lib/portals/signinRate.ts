// Portal sign-in rate limit shared across server instances (A9).
// The shared count lives in crm_signin_attempts (migration 0153) behind
// crm_signin_rate_hit, keyed by a SHA-256 digest of the client address, so no
// address is stored. Every instance also keeps its own in-memory count. A
// request is refused when either says so; when the database cannot be reached
// (0153 not applied, no service client, an error) the in-memory count alone
// decides, which is the behaviour before this change.

import { createHash } from 'node:crypto';
import { pruneSigninAttempts, signinRateAllowed } from '@/lib/crm/engine';

export const SIGNIN_WINDOW_MS = 10 * 60 * 1000;
export const SIGNIN_LIMIT = 8;
const MEMORY_KEYS_MAX = 5000;

export type SharedRateHit = (bucket: string, windowSeconds: number, limit: number) => Promise<boolean | null>;

// Optional SIGNIN_RATE_SALT (any random string, set in the host env) makes the
// stored digest harder to reverse. Without it a fixed prefix is used.
export function signinBucket(clientKey: string, env: Record<string, string | undefined> = process.env): string {
  const salt = env.SIGNIN_RATE_SALT && env.SIGNIN_RATE_SALT.length >= 16 ? env.SIGNIN_RATE_SALT : 'cedargrowth-portal-signin-v1';
  return createHash('sha256').update(`${salt}:${clientKey}`, 'utf8').digest('hex');
}

export class SigninLimiter {
  private readonly memory: Map<string, number[]>;
  private readonly shared: SharedRateHit | null;
  private readonly windowMs: number;
  private readonly limit: number;

  constructor(shared: SharedRateHit | null, windowMs = SIGNIN_WINDOW_MS, limit = SIGNIN_LIMIT) {
    this.memory = new Map();
    this.shared = shared;
    this.windowMs = windowMs;
    this.limit = limit;
  }

  // Returns whether this attempt may go ahead, and which count decided.
  async hit(clientKey: string, now: number = Date.now()): Promise<{ allowed: boolean; source: 'shared' | 'memory' }> {
    const bucket = signinBucket(clientKey);
    const recent = pruneSigninAttempts(this.memory.get(bucket) ?? [], now, this.windowMs);
    const memoryAllowed = signinRateAllowed(recent, this.limit);
    if (memoryAllowed) recent.push(now);
    this.memory.set(bucket, recent);
    if (this.memory.size > MEMORY_KEYS_MAX) {
      for (const [key, stamps] of this.memory) {
        if (pruneSigninAttempts(stamps, now, this.windowMs).length === 0) this.memory.delete(key);
        if (this.memory.size <= MEMORY_KEYS_MAX / 2) break;
      }
    }
    if (!memoryAllowed) return { allowed: false, source: 'memory' };
    if (!this.shared) return { allowed: true, source: 'memory' };
    let shared: boolean | null = null;
    try {
      shared = await this.shared(bucket, Math.round(this.windowMs / 1000), this.limit);
    } catch {
      shared = null;
    }
    if (shared === null) return { allowed: true, source: 'memory' };
    return { allowed: shared, source: 'shared' };
  }
}

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

export function supabaseRateHit(getClient: () => RpcClient | null): SharedRateHit {
  return async (bucket, windowSeconds, limit) => {
    const client = getClient();
    if (!client) return null;
    const { data, error } = await client.rpc('crm_signin_rate_hit', { p_bucket: bucket, p_window_seconds: windowSeconds, p_limit: limit });
    if (error || typeof data !== 'boolean') return null;
    return data;
  };
}
