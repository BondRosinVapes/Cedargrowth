// Shared in-memory stand-in for the paged CrmStore reads (listAccountsPaged,
// listScoped, readById, readAccount). Used by the handler self-tests. It mirrors
// the contract: brand rows only, a rep filter is an exact trim+lowercase match
// on assignedRep, child rows follow their accounts, caps are reported.
// Synthetic rows only.

type Row = Record<string, unknown>;
export type PagedData = Partial<Record<'accounts' | 'opportunities' | 'tasks' | 'contacts' | 'notes' | 'visits' | 'samples' | 'media', Row[]>>;

const ok = <T,>(value: T) => Promise.resolve({ state: 'ok' as const, value });

export function pagedMethods(data: () => PagedData) {
  const rowsOf = (kind: string): Row[] => (data() as Record<string, Row[] | undefined>)[kind] ?? [];
  return {
    listAccountsPaged: (brand: string, filter: { reps: readonly string[] | null }, cap: number) => {
      const keys = filter.reps === null ? null : new Set(filter.reps.map((r) => r.trim().toLowerCase()).filter(Boolean));
      const all = rowsOf('accounts').filter((r) => r.brand === brand && (keys === null || (typeof r.assignedRep === 'string' && keys.has(r.assignedRep.trim().toLowerCase()))));
      return ok({ rows: all.slice(0, cap), total: all.length, truncated: all.length > cap });
    },
    listScoped: (brand: string, kind: string, filter: { accountIds: readonly string[] | null; ownerActors?: readonly string[]; status?: string | null; cap: number }) => {
      const ids = filter.accountIds === null ? null : new Set(filter.accountIds);
      const all = rowsOf(kind).filter((r) => r.brand === brand
        && (kind !== 'tasks' || !filter.status || r.status === filter.status)
        && (ids === null || (typeof r.accountId === 'string' && ids.has(r.accountId)) || (kind === 'tasks' && r.accountId == null && !!filter.ownerActors && filter.ownerActors.includes(String(r.ownerActor)))));
      return ok({ rows: all.slice(0, filter.cap), total: all.length, truncated: all.length > filter.cap });
    },
    readById: (brand: string, kind: string, id: string) => ok(rowsOf(kind).find((r) => r.id === id && r.brand === brand) ?? null),
    readAccount: (brand: string, id: string) => ok(rowsOf('accounts').find((r) => r.id === id && r.brand === brand) ?? null),
  };
}
