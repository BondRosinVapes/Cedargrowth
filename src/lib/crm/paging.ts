// Explicit paging for list reads. Pure.
//
// The PostgREST API has a server-side row cap (Supabase's default is 1,000
// rows per request; the project setting is not in this repo, so it is treated
// as unknown). A request for more rows than the cap quietly returns only the
// cap. So the pager never assumes a short page means "end of data": it asks
// for the exact total on the first page, advances by the rows it actually
// received, and stops only when it has the total, gets an empty page, reaches
// the caller's cap, or runs out of its page budget. Anything short of the full
// set is reported as `truncated` with the real total when known, never dropped
// silently.

export const PAGE_SIZE = 1000;
// Upper bound on requests for one read, so a misbehaving server cannot loop us.
export const MAX_PAGES = 200;
// Ids per `in (...)` filter. 100 UUIDs is about 4 KB of URL.
export const ID_CHUNK = 100;

export type PageFetch<T> = (from: number, to: number) => Promise<{ rows: T[]; count: number | null; error: unknown }>;

export type Paged<T> = { rows: T[]; total: number | null; truncated: boolean };

export async function pageAll<T>(fetchPage: PageFetch<T>, cap: number, pageSize: number = PAGE_SIZE): Promise<{ ok: true; value: Paged<T> } | { ok: false; error: unknown }> {
  const limit = Math.max(0, Math.floor(cap));
  const rows: T[] = [];
  let total: number | null = null;
  let offset = 0;
  let pages = 0;
  let exhausted = false;
  while (rows.length < limit && pages < MAX_PAGES) {
    const want = Math.min(pageSize, limit - rows.length);
    const page = await fetchPage(offset, offset + want - 1);
    pages += 1;
    if (page.error) return { ok: false, error: page.error };
    if (typeof page.count === 'number') total = page.count;
    if (page.rows.length === 0) { exhausted = true; break; }
    // A server cap lower than `want` hands back fewer rows than asked. Keep the
    // rows we got and continue from where they ended.
    const room = limit - rows.length;
    rows.push(...(page.rows.length > room ? page.rows.slice(0, room) : page.rows));
    offset += page.rows.length;
    if (total !== null && offset >= total) { exhausted = true; break; }
  }
  const truncated = total !== null ? rows.length < total : !exhausted;
  return { ok: true, value: { rows, total: total !== null ? total : exhausted ? rows.length : null, truncated } };
}

export function chunk<T>(items: readonly T[], size: number = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Merge several paged reads (one per id chunk) into one.
export function mergePaged<T>(parts: readonly Paged<T>[], cap: number): Paged<T> {
  const rows = parts.flatMap((part) => part.rows);
  const anyUnknown = parts.some((part) => part.total === null);
  const total = anyUnknown ? null : parts.reduce((sum, part) => sum + (part.total ?? 0), 0);
  const capped = rows.length > cap;
  return { rows: capped ? rows.slice(0, cap) : rows, total, truncated: capped || parts.some((part) => part.truncated) };
}

// A database-side prefilter for `assigned_rep`. It must never miss a row the
// exact rule would match, so it is a superset: wildcard characters in the
// address are neutralised with `_` (which matches any one character), and the
// match is case-insensitive and tolerant of padding. The exact rule (trim,
// lowercase, whole-value equality) is applied afterwards in code and is the
// only thing that decides ownership.
export function repPrefilterPattern(email: string): string {
  const safe = email.trim().toLowerCase().replace(/[%*\\,()"']/g, '_');
  return `*${safe}*`;
}

export function exactRepMatch(assigned: string | null | undefined, keys: ReadonlySet<string>): boolean {
  if (typeof assigned !== 'string') return false;
  const v = assigned.trim().toLowerCase();
  return v.length > 0 && keys.has(v);
}
