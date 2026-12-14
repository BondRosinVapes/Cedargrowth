'use client';

// Farms for a product (Gary, Dec 10 2026). The stored farm list is never shown
// as a whole: pick the product you need and only farms whose license can
// supply it appear. Admins also see the state-list load, count check first.

import { useState } from 'react';
import { BTN_BASE, BTN_OUTLINE, BTN_PRIMARY, MODERN_LOOK, TYPE } from '@/components/sales/look';
import { CATEGORY_LABEL, PURCHASING_CATEGORIES } from '@/lib/purchasing/model';

type Farm = { id: string; name: string; licenseNumber: string; type: string; county: string | null; address: string | null };
type FinderBody = { ok?: boolean; reason?: string; message?: string | null; types?: string[]; total?: number; shown?: number; counties?: string[]; farms?: Farm[] };

export function FarmFinder() {
  const [product, setProduct] = useState('');
  const [county, setCounty] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState<FinderBody | null>(null);
  const [busy, setBusy] = useState(false);

  async function find(next: { product: string; county: string; q: string }) {
    if (!next.product) return;
    setBusy(true);
    try {
      const params = new URLSearchParams({ product: next.product, ...(next.county ? { county: next.county } : {}), ...(next.q.trim() ? { q: next.q.trim() } : {}) });
      const res = await fetch(`/api/purchasing/farms?${params.toString()}`, { cache: 'no-store' });
      setData((await res.json().catch(() => ({ ok: false, reason: 'The farms could not be read.' }))) as FinderBody);
    } catch {
      setData({ ok: false, reason: 'The farms could not be read.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-card border border-hairline bg-clinical p-4" aria-label="Find farms for a product">
      <h2 className={TYPE.title}>Find farms for a product</h2>
      <p className={TYPE.meta}>Pick the product you need. Only farms and producers whose state license can supply it are shown.</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void find({ product, county, q }); }}>
        <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>
          Product
          <select className={MODERN_LOOK.input} value={product} onChange={(event) => { setProduct(event.target.value); setCounty(''); setData(null); if (event.target.value) void find({ product: event.target.value, county: '', q }); }}>
            <option value="">Choose a product</option>
            {PURCHASING_CATEGORIES.map((id) => <option key={id} value={id}>{CATEGORY_LABEL[id]}</option>)}
          </select>
        </label>
        {data?.counties?.length ? (
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>
            County
            <select className={MODERN_LOOK.input} value={county} onChange={(event) => { setCounty(event.target.value); void find({ product, county: event.target.value, q }); }}>
              <option value="">All counties</option>
              {data.counties.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        ) : null}
        {product ? (
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>
            Name or license
            <input className={MODERN_LOOK.input} value={q} onChange={(event) => setQ(event.target.value)} />
          </label>
        ) : null}
        {product ? <button type="submit" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={busy}>{busy ? 'Finding' : 'Find'}</button> : null}
      </form>
      {data && !data.ok ? <p role="status" className={TYPE.body}>{data.reason ?? 'The farms could not be read.'}</p> : null}
      {data?.ok && data.message ? <p role="status" className={TYPE.body}>{data.message}</p> : null}
      {data?.ok && !data.message ? (
        <div className="flex flex-col gap-2">
          <p className={TYPE.meta}>{data.total} license{data.total === 1 ? '' : 's'} ({data.types?.join(', ')}){data.total !== data.shown ? `, first ${data.shown} shown. Pick a county or search by name to narrow it.` : ''}. One business can hold more than one license.</p>
          <ul className="flex flex-col gap-1">
            {(data.farms ?? []).map((farm) => (
              <li key={farm.id} className="border-t border-hairline pt-1">
                <span className={TYPE.bodyStrong}>{farm.name}</span>
                <span className={TYPE.meta}> {farm.type}, {farm.county ? `${farm.county} County` : 'county not listed'}, {farm.licenseNumber}{farm.address ? `, ${farm.address}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

type LoadBody = { ok?: boolean; reason?: string; dryRun?: boolean; loaded?: number; fetched?: number; byType?: Record<string, number>; added?: number; changed?: number; unchanged?: number; noLongerActive?: number; written?: number; markedNotListed?: number; total?: number | null; verified?: boolean };
const TYPE_NAME: Record<string, string> = { cultivator: 'Cultivators', processor: 'Processors', microbusiness: 'Microbusinesses', processor_branding: 'Processor Type 3 Branding' };

// Admins only: check the state list, then load it. Addresses Purchasing has
// added are kept.
export function FarmListLoad() {
  const [check, setCheck] = useState<LoadBody | null>(null);
  const [done, setDone] = useState<LoadBody | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(method: 'GET' | 'POST') {
    setBusy(true);
    try {
      const res = await fetch('/api/purchasing/farms/load', method === 'GET' ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify({ expect: check?.fetched }) });
      const body = (await res.json().catch(() => ({ ok: false, reason: 'No answer.' }))) as LoadBody;
      if (method === 'GET') {
        setCheck(body);
        setDone(null);
      } else setDone(body);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 rounded-card border border-hairline p-4" aria-label="Farm list from the state">
      <h2 className={TYPE.title}>Farm list from the state (admins)</h2>
      <p className={TYPE.meta}>Active cultivator, processor, microbusiness and processor type 3 branding licenses from the state&apos;s public license list. Run the count check first; nothing changes until you load.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${BTN_BASE} ${BTN_OUTLINE}`} disabled={busy} onClick={() => void run('GET')}>Count check</button>
        {check?.ok && check.dryRun ? <button type="button" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={busy} onClick={() => void run('POST')}>Load {check.fetched} licenses</button> : null}
      </div>
      {check && !check.ok ? <p className={TYPE.body}>{check.reason}</p> : null}
      {check?.ok ? (
        <p className={TYPE.meta}>
          State list: {check.fetched} active licenses ({Object.entries(check.byType ?? {}).map(([k, v]) => `${TYPE_NAME[k] ?? k} ${v}`).join(', ')}). Stored now: {check.loaded}. New {check.added}, changed {check.changed}, unchanged {check.unchanged}, no longer active {check.noLongerActive}.
        </p>
      ) : null}
      {done ? <p role="status" className={TYPE.body}>{done.ok ? `Loaded ${done.written} licenses. ${done.markedNotListed} marked no longer active. ${done.verified ? 'Counts check out.' : 'Counts did not match; check again.'}` : done.reason}</p> : null}
    </section>
  );
}
