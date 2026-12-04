// A small stand-in for the Supabase/PostgREST client, enough for the paged CRM
// reads. It behaves like the real API where it matters here: a server max-rows
// cap that quietly shortens any page, an exact count, `*` as the ilike wildcard,
// `in`, `is null`, `or`, order with an id tiebreak, range offsets, and the
// PGRST103 error for an offset past the end. Synthetic rows only.

type Row = Record<string, unknown>;
export type Request = { table: string; from: number | null; to: number | null; returned: number; filters: string[] };

export function fakePostgrest(tables: Record<string, Row[]>, opts: { maxRows: number }) {
  const requests: Request[] = [];
  function likeToRegExp(pattern: string): RegExp {
    const body = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*').replace(/_/g, '.');
    return new RegExp(`^${body}$`, 'i');
  }
  class Query implements PromiseLike<{ data: unknown; error: unknown; count: number | null }> {
    private preds: ((row: Row) => boolean)[] = [];
    private filters: string[] = [];
    private orders: { col: string; asc: boolean }[] = [];
    private rangeFrom: number | null = null;
    private rangeTo: number | null = null;
    private limitN: number | null = null;
    private wantCount = false;
    private single = false;
    private readonly table: string;
    constructor(table: string) { this.table = table; }
    select(_cols: string, o?: { count?: string }) { this.wantCount = o?.count === 'exact'; return this; }
    eq(col: string, value: unknown) { this.filters.push(`eq.${col}`); this.preds.push((r) => r[col] === value); return this; }
    ilike(col: string, pattern: string) { this.filters.push(`ilike.${col}.${pattern}`); const re = likeToRegExp(pattern); this.preds.push((r) => typeof r[col] === 'string' && re.test(r[col] as string)); return this; }
    in(col: string, values: unknown[]) {
      if (values.length > 100) throw new Error('fake postgrest: in() list too long for a URL');
      this.filters.push(`in.${col}`); const set = new Set(values); this.preds.push((r) => set.has(r[col])); return this;
    }
    is(col: string, value: null) { this.filters.push(`is.${col}`); this.preds.push((r) => (r[col] ?? null) === value); return this; }
    or(expr: string) {
      this.filters.push(`or.${expr}`);
      const parts = expr.split(',').map((part) => {
        const m = /^([a-z_]+)\.ilike\.(.*)$/.exec(part);
        if (!m) throw new Error(`fake postgrest: unsupported or() term ${part}`);
        const re = likeToRegExp(m[2]);
        return (r: Row) => typeof r[m[1]] === 'string' && re.test(r[m[1]] as string);
      });
      this.preds.push((r) => parts.some((p) => p(r)));
      return this;
    }
    order(col: string, o?: { ascending?: boolean }) { this.orders.push({ col, asc: o?.ascending !== false }); return this; }
    range(from: number, to: number) { this.rangeFrom = from; this.rangeTo = to; return this; }
    limit(n: number) { this.limitN = n; return this; }
    maybeSingle() { this.single = true; return this; }
    then<A, B>(onF?: ((v: { data: unknown; error: unknown; count: number | null }) => A | PromiseLike<A>) | null, onR?: ((e: unknown) => B | PromiseLike<B>) | null) {
      return Promise.resolve(this.run()).then(onF, onR);
    }
    private run() {
      const all = (tables[this.table] ?? []).filter((r) => this.preds.every((p) => p(r)));
      const total = all.length;
      const sorted = all.slice().sort((a, b) => {
        for (const { col, asc } of this.orders) {
          const x = a[col] ?? null; const y = b[col] ?? null;
          if (x === y) continue;
          if (x === null) return 1;
          if (y === null) return -1;
          return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
      if (this.single) {
        const first = sorted[0] ?? null;
        requests.push({ table: this.table, from: null, to: null, returned: first ? 1 : 0, filters: this.filters });
        return { data: first, error: null, count: null };
      }
      let from = 0;
      let want = this.limitN ?? Number.MAX_SAFE_INTEGER;
      if (this.rangeFrom !== null && this.rangeTo !== null) { from = this.rangeFrom; want = this.rangeTo - this.rangeFrom + 1; }
      if (from > 0 && from >= total) {
        requests.push({ table: this.table, from, to: this.rangeTo, returned: 0, filters: this.filters });
        return { data: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' }, count: null };
      }
      const page = sorted.slice(from, from + Math.min(want, opts.maxRows));
      requests.push({ table: this.table, from: this.rangeFrom, to: this.rangeTo, returned: page.length, filters: this.filters });
      return { data: page, error: null, count: this.wantCount ? total : null };
    }
  }
  return { client: { from: (table: string) => new Query(table) } as never, requests };
}
