// Explicit bounds for rep, manager and admin reads. A rep's own book is read
// in full up to a high bound; the full book (manager, admin, owner desk) is
// read up to a lower bound and says "showing N of M" when it is cut. A cut is
// always reported, never silent.

export const OWN_ACCOUNT_CAP = 5000;
export const OWN_ROW_CAP = 5000;
export const ALL_ACCOUNT_CAP = 2000;
export const ALL_ROW_CAP = 1000;

export type Shown = { shown: number; total: number | null; truncated: boolean };

export function shownOf(paged: { rows: readonly unknown[]; total: number | null; truncated: boolean }, visible: number = paged.rows.length): Shown {
  return { shown: visible, total: paged.total, truncated: paged.truncated };
}

// "Showing 2,000 of 3,412" or null when nothing was cut.
export function showingLabel(limit: Shown | null | undefined): string | null {
  if (!limit || !limit.truncated) return null;
  const n = (v: number) => v.toLocaleString('en-US');
  return limit.total !== null ? `Showing ${n(limit.shown)} of ${n(limit.total)}` : `Showing the first ${n(limit.shown)}; more exist`;
}
