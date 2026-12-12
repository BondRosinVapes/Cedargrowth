// KELVIN genomics read. Counts by status only. Rows may contain other columns;
// this function reads `status` and drops everything else, then rebuilds the
// reply from the same status-word rules as the Admin bento tile.

import { genomicsCounts, type GenomicsStatusCount } from '@/lib/admin/genomics';

export type KelvinGenomicsBody = {
  total: number;
  byStatus: GenomicsStatusCount[];
};

export function kelvinGenomicsBody(rows: readonly unknown[]): KelvinGenomicsBody {
  const statuses = rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    return (row as { status?: unknown }).status;
  });
  const tile = genomicsCounts(statuses);
  return {
    total: tile.total,
    byStatus: tile.byStatus.map((row) => ({ status: row.status, count: row.count })),
  };
}
