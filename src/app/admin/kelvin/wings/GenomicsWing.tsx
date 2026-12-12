'use client';

import { useCallback, useEffect, useState } from 'react';
import type { KelvinGenomicsBody } from '@/lib/admin/kelvinGenomics';

// Counts by status only. The wing never renders a kit, subject, consent,
// laboratory, delivery, or result, and it does not mark a kit shipped.

type Props = { view: string };

const PRIVACY = 'Genomics displays counts and status only. Individual genetic results are unreadable from any administrative context, including this one, and there is no owner override. This is a property of how the wing is built, not a permission that can be granted.';

const VIEW_LEAD: Record<string, string> = {
  kits: 'DNA test kits by lifecycle status. Counts only. No kit, subject, consent, or result is listed.',
  fulfillment: 'Fulfillment counts by status. Individual kits are not listed, and nothing is marked shipped from here.',
  'lab-status': 'Laboratory progress as a count by status. No laboratory, kit, or result is shown.',
  consent: 'Consent is not shown per person. This view is the same status counts as the rest of the wing.',
  delivery: 'Delivery is not shown per person. This view is the same status counts as the rest of the wing.',
  metrics: 'Aggregate metrics. Counts by status only. Nothing here can be traced to a person.',
};

export function GenomicsCounts({ total, byStatus }: KelvinGenomicsBody) {
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <div className="k">Kits total</div>
          <div className="v">{String(total).padStart(2, '0')}</div>
          <div className="m">all statuses</div>
        </div>
        <div className="kpi">
          <div className="k">Statuses</div>
          <div className="v">{String(byStatus.length).padStart(2, '0')}</div>
          <div className="m">distinct status words</div>
        </div>
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">Status</th>
              <th scope="col">Count</th>
            </tr>
          </thead>
          <tbody>
            {byStatus.length === 0 ? (
              <tr>
                <td colSpan={2}>No kits.</td>
              </tr>
            ) : byStatus.map((row) => (
              <tr key={row.status}>
                <td>{row.status}</td>
                <td className="mono">{String(row.count).padStart(2, '0')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function GenomicsWing({ view }: Props) {
  const [data, setData] = useState<KelvinGenomicsBody | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/kelvin/genomics');
      if (!r.ok) {
        setFailed(true);
        return;
      }
      const body: unknown = await r.json();
      if (!body || typeof body !== 'object' || !('total' in body) || !('byStatus' in body)) {
        setFailed(true);
        return;
      }
      const total = (body as { total: unknown }).total;
      const byStatus = (body as { byStatus: unknown }).byStatus;
      if (typeof total !== 'number' || !Array.isArray(byStatus)) {
        setFailed(true);
        return;
      }
      const rows = byStatus.flatMap((row) => {
        if (!row || typeof row !== 'object') return [];
        const status = (row as { status?: unknown }).status;
        const count = (row as { count?: unknown }).count;
        if (typeof status !== 'string' || typeof count !== 'number') return [];
        return [{ status, count }];
      });
      setData({ total, byStatus: rows });
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="privacy" style={{ marginTop: 0, marginBottom: 24 }}>{PRIVACY}</div>
      <p className="lead">{VIEW_LEAD[view] ?? VIEW_LEAD.kits}</p>
      {failed ? <div className="empty">Genomics counts could not be read.</div> : null}
      {!failed && !data ? <div className="empty">Loading Genomics data.</div> : null}
      {data ? <GenomicsCounts total={data.total} byStatus={data.byStatus} /> : null}
    </>
  );
}
