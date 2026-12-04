// C8: genomics tile for the Admin bento. Counts by kit status ONLY.
// The reader selects the status column and nothing else, so no result, kit id,
// subject id, consent, lab, date or delivery value ever leaves the database
// through this path. The output is rebuilt from scratch with fixed keys; free
// text that does not look like a status word is counted as "Other" so it cannot
// carry anything identifying. Individual results stay unreadable from any
// administrative context (see the KELVIN genomics wing).

import { crmStorageDetail } from '@/lib/crm/engine';
import { adminGate, type SalesCtx, type SalesResult } from '@/lib/sales/handlers';

export const GENOMICS_COLUMNS = 'status' as const;

export type GenomicsStatusCount = { status: string; count: number };
export type GenomicsTile = { total: number; byStatus: GenomicsStatusCount[] };
export type GenomicsRead = { state: 'ok'; statuses: unknown[] } | { state: 'absent' } | { state: 'unavailable' };
export type GenomicsReader = () => Promise<GenomicsRead>;

const STATUS_WORD = /^[A-Za-z][A-Za-z -]{0,39}$/;

export function statusLabel(value: unknown): string {
  if (typeof value !== 'string') return 'Other';
  const v = value.trim();
  return STATUS_WORD.test(v) ? v : 'Other';
}

// Takes the raw status values only (not rows).
export function genomicsCounts(statuses: readonly unknown[]): GenomicsTile {
  const counts = new Map<string, number>();
  for (const s of statuses) {
    const label = statusLabel(s);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const byStatus = [...counts.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
  return { total: statuses.length, byStatus };
}

type StatusClient = {
  from: (table: string) => { select: (cols: string) => { limit: (n: number) => PromiseLike<{ data: unknown; error: unknown }> } };
};

// Reads only the status column of kelvin_kits.
export function supabaseGenomicsReader(getClient: () => StatusClient | null): GenomicsReader {
  return async () => {
    const client = getClient();
    if (!client) return { state: 'unavailable' };
    const { data, error } = await client.from('kelvin_kits').select(GENOMICS_COLUMNS).limit(100000);
    if (error || !Array.isArray(data)) return crmStorageDetail(error as { code?: string; message?: string } | null) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
    return { state: 'ok', statuses: (data as Record<string, unknown>[]).map((row) => row?.status) };
  };
}

export type GenomicsCtx = SalesCtx & { genomics: GenomicsReader };

export async function handleGenomicsTile(ctx: GenomicsCtx): Promise<SalesResult> {
  const gate = adminGate(ctx);
  if (gate) return gate;
  const read = await ctx.genomics();
  const note = 'Counts by status only. Individual results, kits and subjects are never shown here.';
  if (read.state === 'absent') return { status: 200, body: { ok: true, available: false, reason: 'Genomics kit tracking is not set up in this database.', note } };
  if (read.state !== 'ok') return { status: 200, body: { ok: true, available: false, reason: 'Genomics status could not be read.', note } };
  const tile = genomicsCounts(read.statuses);
  return { status: 200, body: { ok: true, available: true, total: tile.total, byStatus: tile.byStatus.map((s) => ({ status: s.status, count: s.count })), note } };
}
