// Read-only CRM lookups for CRM Questions. The live path uses the signed-in
// user's JWT and the publishable key, so database policies decide which rows
// come back. A database secret is never read here.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { jsonSchema, tool } from 'ai';

export const HELP_ROW_CAP = 20;
export const HELP_DETAIL_CAP = 10;
const QUERY_MS = 8000;
const OUTPUT_CAP = 4000;

// Tables and columns this feature may read. Anything else is out of scope.
export const HELP_TABLES = {
  crm_accounts: ['id', 'display_name', 'city', 'county', 'status', 'account_stage', 'assigned_rep', 'last_touch_at'],
  crm_contacts: ['id', 'account_id', 'name', 'title', 'phone'],
  crm_activity: ['id', 'account_id', 'kind', 'summary', 'created_at'],
  crm_account_field: ['account_id', 'store_phone', 'website'],
  crm_portal_contacts: ['id', 'account_id', 'name', 'title', 'phone'],
  crm_field_activity: ['id', 'account_id', 'kind', 'summary', 'happened_on'],
} as const;

export type HelpTable = keyof typeof HELP_TABLES;

export type HelpAccount = {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
  status: string | null;
  owner: string | null;
  lastActivity: string | null;
  phone: string | null;
  website: string | null;
};

export type HelpContact = { id: string; name: string; title: string | null; phone: string | null };
export type HelpActivity = { id: string; kind: string; summary: string; when: string | null };

type Stored = HelpAccount & {
  contacts: HelpContact[];
  activity: HelpActivity[];
};

export type HelpCrm = {
  searchAccounts(query: string, limit: number): Promise<unknown>;
  getAccount(id: string): Promise<unknown>;
  listMyRecentActivity(limit: number): Promise<unknown>;
  counts(): Promise<unknown>;
};

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return clean ? clean.slice(0, 200) : null;
}

function capOutput(value: unknown): unknown {
  const encoded = JSON.stringify(value);
  if (encoded.length <= OUTPUT_CAP) return value;
  return { truncated: true, note: 'The lookup was shortened.', preview: encoded.slice(0, OUTPUT_CAP) };
}

function clamp(limit: unknown, max: number): number {
  const n = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : max;
  return Math.min(max, Math.max(1, n));
}

function cleanQuery(query: string): string {
  return query.replace(/[%_,()*\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function memoryHelpCrm(input: { scope: 'own' | 'all'; email: string; accounts: Stored[] }): HelpCrm {
  const visible = (row: Stored) => input.scope === 'all' || row.owner === input.email;
  const mine = () => input.accounts.filter(visible);
  return {
    async searchAccounts(query, limit) {
      const needle = cleanQuery(query).toLowerCase();
      const rows = mine().filter((row) => !needle || `${row.name} ${row.city ?? ''} ${row.region ?? ''}`.toLowerCase().includes(needle));
      return { accounts: rows.slice(0, clamp(limit, HELP_ROW_CAP)).map(publicAccount) };
    },
    async getAccount(id) {
      const row = mine().find((item) => item.id === id);
      if (!row) return { found: false };
      return {
        found: true,
        account: publicAccount(row),
        contacts: row.contacts.slice(0, HELP_DETAIL_CAP),
        activity: row.activity.slice(0, HELP_DETAIL_CAP),
      };
    },
    async listMyRecentActivity(limit) {
      const rows = mine().flatMap((row) => row.activity.map((item) => ({ ...item, account: row.name })));
      return { activity: rows.slice(0, clamp(limit, HELP_ROW_CAP)) };
    },
    async counts() {
      const rows = mine();
      return {
        accounts: rows.length,
        contacts: rows.reduce((sum, row) => sum + row.contacts.length, 0),
        activity: rows.reduce((sum, row) => sum + row.activity.length, 0),
      };
    },
  };
}

function publicAccount(row: Stored): HelpAccount {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    region: row.region,
    status: row.status,
    owner: row.owner,
    lastActivity: row.lastActivity,
    phone: row.phone,
    website: row.website,
  };
}

function unavailable(table: string): { rows: never[]; unavailable: true; table: string } {
  return { rows: [], unavailable: true, table };
}

async function timed<T>(run: () => PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(run()),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { statusCode: 504 })), QUERY_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function userClient(token: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !token) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function readRows(client: SupabaseClient, table: HelpTable, run: (columns: string) => PromiseLike<{ data: unknown; error: unknown }>): Promise<{ rows: Record<string, unknown>[]; unavailable?: boolean }> {
  try {
    const { data, error } = await timed(() => run(HELP_TABLES[table].join(',')));
    if (error || !Array.isArray(data)) return { rows: [], unavailable: true };
    return { rows: data as Record<string, unknown>[] };
  } catch {
    return { rows: [], unavailable: true };
  }
}

function asAccount(row: Record<string, unknown>, field: Record<string, unknown> | undefined): HelpAccount {
  return {
    id: String(row.id ?? ''),
    name: text(row.display_name) ?? '',
    city: text(row.city),
    region: text(row.county),
    status: text(row.account_stage) ?? text(row.status),
    owner: text(row.assigned_rep),
    lastActivity: text(row.last_touch_at),
    phone: text(field?.store_phone),
    website: text(field?.website),
  };
}

export function userJwtHelpCrm(token: string | null | undefined): HelpCrm {
  const client = token ? userClient(token) : null;
  if (!client) {
    const missing = async () => ({ unavailable: true, reason: 'No database session for this sign-in.' });
    return { searchAccounts: missing, getAccount: missing, listMyRecentActivity: missing, counts: missing };
  }
  return {
    async searchAccounts(query, limit) {
      const needle = cleanQuery(query);
      const size = clamp(limit, HELP_ROW_CAP);
      const accounts = await readRows(client, 'crm_accounts', (columns) => {
        const scoped = client.from('crm_accounts').select(columns).eq('brand', 'cedargrowth').limit(size);
        return needle ? scoped.or(`display_name.ilike.%${needle}%,city.ilike.%${needle}%`) : scoped;
      });
      if (accounts.unavailable) return unavailable('crm_accounts');
      const fields = await readRows(client, 'crm_account_field', (columns) => client.from('crm_account_field').select(columns).limit(size));
      const byAccount = new Map(fields.rows.map((row) => [String(row.account_id), row]));
      return { accounts: accounts.rows.map((row) => asAccount(row, byAccount.get(String(row.id)))) };
    },
    async getAccount(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return { found: false };
      const accounts = await readRows(client, 'crm_accounts', (columns) => client.from('crm_accounts').select(columns).eq('id', id).limit(1));
      if (accounts.unavailable) return unavailable('crm_accounts');
      const row = accounts.rows[0];
      if (!row) return { found: false };
      const [fields, contacts, portalContacts, activity, fieldActivity] = await Promise.all([
        readRows(client, 'crm_account_field', (columns) => client.from('crm_account_field').select(columns).eq('account_id', id).limit(1)),
        readRows(client, 'crm_contacts', (columns) => client.from('crm_contacts').select(columns).eq('account_id', id).limit(HELP_DETAIL_CAP)),
        readRows(client, 'crm_portal_contacts', (columns) => client.from('crm_portal_contacts').select(columns).eq('account_id', id).limit(HELP_DETAIL_CAP)),
        readRows(client, 'crm_activity', (columns) => client.from('crm_activity').select(columns).eq('account_id', id).limit(HELP_DETAIL_CAP)),
        readRows(client, 'crm_field_activity', (columns) => client.from('crm_field_activity').select(columns).eq('account_id', id).limit(HELP_DETAIL_CAP)),
      ]);
      const people = [...contacts.rows, ...portalContacts.rows].slice(0, HELP_DETAIL_CAP).map((item) => ({
        id: String(item.id ?? ''),
        name: text(item.name) ?? '',
        title: text(item.title),
        phone: text(item.phone),
      }));
      const events = [
        ...activity.rows.map((item) => ({ id: String(item.id ?? ''), kind: text(item.kind) ?? '', summary: text(item.summary) ?? '', when: text(item.created_at) })),
        ...fieldActivity.rows.map((item) => ({ id: String(item.id ?? ''), kind: text(item.kind) ?? '', summary: text(item.summary) ?? '', when: text(item.happened_on) })),
      ].slice(0, HELP_DETAIL_CAP);
      return { found: true, account: asAccount(row, fields.rows[0]), contacts: people, activity: events };
    },
    async listMyRecentActivity(limit) {
      const size = clamp(limit, HELP_ROW_CAP);
      const rows = await readRows(client, 'crm_field_activity', (columns) => client.from('crm_field_activity').select(columns).limit(size));
      if (rows.unavailable) return unavailable('crm_field_activity');
      return {
        activity: rows.rows.map((item) => ({
          id: String(item.id ?? ''),
          kind: text(item.kind) ?? '',
          summary: text(item.summary) ?? '',
          when: text(item.happened_on),
          accountId: text(item.account_id),
        })),
      };
    },
    async counts() {
      const tables = ['crm_accounts', 'crm_contacts', 'crm_field_activity'] as const;
      const totals: Record<string, number | null> = {};
      for (const table of tables) {
        try {
          const result = await timed(() => client.from(table).select('id', { count: 'exact', head: true }));
          totals[table] = result.error ? null : result.count ?? 0;
        } catch {
          totals[table] = null;
        }
      }
      return {
        accounts: totals.crm_accounts,
        contacts: totals.crm_contacts,
        activity: totals.crm_field_activity,
      };
    },
  };
}

const searchSchema = jsonSchema<{ query: string; limit?: number }>({
  type: 'object',
  additionalProperties: false,
  required: ['query'],
  properties: {
    query: { type: 'string', description: 'Store name or city' },
    limit: { type: 'integer', minimum: 1, maximum: HELP_ROW_CAP },
  },
});
const idSchema = jsonSchema<{ id: string }>({
  type: 'object',
  additionalProperties: false,
  required: ['id'],
  properties: { id: { type: 'string', description: 'Account id' } },
});
const limitSchema = jsonSchema<{ limit?: number }>({
  type: 'object',
  additionalProperties: false,
  properties: { limit: { type: 'integer', minimum: 1, maximum: HELP_ROW_CAP } },
});
const emptySchema = jsonSchema<Record<string, never>>({ type: 'object', additionalProperties: false, properties: {} });

export function helpTools(crm: HelpCrm) {
  return {
    search_accounts: tool({
      description: 'Search CedarGrowth accounts this person is allowed to see. Read only. At most 20 rows.',
      inputSchema: searchSchema,
      execute: async ({ query, limit }) => capOutput(await crm.searchAccounts(String(query ?? ''), clamp(limit, HELP_ROW_CAP))),
    }),
    get_account: tool({
      description: 'Read one account this person is allowed to see, with its contacts and recent activity. Read only.',
      inputSchema: idSchema,
      execute: async ({ id }) => capOutput(await crm.getAccount(String(id ?? ''))),
    }),
    list_my_recent_activity: tool({
      description: 'List this person\'s recent sales activity. Read only. At most 20 rows.',
      inputSchema: limitSchema,
      execute: async ({ limit }) => capOutput(await crm.listMyRecentActivity(clamp(limit, HELP_ROW_CAP))),
    }),
    crm_counts: tool({
      description: 'Count the accounts, contacts, and activity rows this person is allowed to see. Read only.',
      inputSchema: emptySchema,
      execute: async () => capOutput(await crm.counts()),
    }),
  };
}
