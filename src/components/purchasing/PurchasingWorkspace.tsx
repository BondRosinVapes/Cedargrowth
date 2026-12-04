'use client';

// Purchasing portal: supplier inquiries by category. List with category,
// status and text filters, sorting, status counts and quoted-price ranges per
// category; detail with quick status change; add and edit through the 0152
// functions. Reads and writes /api/purchasing/inquiries. Nothing is sent to
// suppliers and there are no orders (Nabis handles orders and collections).

import { useCallback, useEffect, useState } from 'react';
import {
  CATEGORY_LABEL,
  INQUIRY_STATUSES,
  PRICE_BASES,
  PRICE_BASIS_LABEL,
  PURCHASING_CATEGORIES,
  QUANTITY_UNITS,
  STATUS_LABEL,
  OPEN_STATUSES,
  categoryLabel,
  countByCategory,
  countByStatus,
  filterInquiries,
  formatPrice,
  formatRange,
  quoteRanges,
  sortInquiries,
  type Inquiry,
  type InquiryFilter,
  type InquirySort,
  type InquiryStatus,
  type PurchasingCategory,
} from '@/lib/purchasing/model';

const btn = 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase';
const input = 'min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';
const card = 'flex flex-col gap-3 border border-hairline bg-clinical p-4';
const h2 = 'font-mono text-specimen uppercase tracking-specimen text-tertiary';
const meta = 'font-mono text-specimen uppercase text-tertiary';
const big = 'font-display text-heading-m-m md:text-heading-m text-primary';

type ListBody = { ok: boolean; reason?: string; detail?: string; inquiries?: Inquiry[]; canEdit?: boolean };

// Every request settles: a hung or failed one becomes a message, never an
// endless "Loading".
const TIMEOUT_MS = 20000;
async function call(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, { ...init, signal: controller.signal });
    return (await res.json().catch(() => ({ ok: false, reason: `The reply could not be read (HTTP ${res.status}).` }))) as Record<string, unknown>;
  } catch (error) {
    return { ok: false, reason: error instanceof Error && error.name === 'AbortError' ? 'Purchasing did not answer in time. Try again.' : 'Purchasing could not be reached. Try again.' };
  } finally {
    clearTimeout(timer);
  }
}

async function post(body: Record<string, unknown>) {
  return (await call('/api/purchasing/inquiries', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) })) as { ok: boolean; reason?: string; inquiry?: Inquiry };
}

function qty(i: Inquiry): string {
  return i.quantity !== null && i.quantityUnit ? `${i.quantity.toLocaleString('en-US')} ${i.quantityUnit}` : 'No quantity';
}

const SORT_LABEL: Record<InquirySort, string> = { updated: 'Last changed', supplier: 'Supplier A to Z', status: 'Status' };

export function PurchasingWorkspace() {
  const [data, setData] = useState<ListBody | null>(null);
  const [filter, setFilter] = useState<InquiryFilter>({ category: 'all', status: 'all', query: '' });
  const [sort, setSort] = useState<InquirySort>('updated');
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setData((await call('/api/purchasing/inquiries', { cache: 'no-store' })) as ListBody);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = data?.inquiries ?? [];
  const counts = countByCategory(rows);
  const statusCounts = countByStatus(rows);
  const open = OPEN_STATUSES.reduce((n, s) => n + statusCounts[s], 0);
  const shown = sortInquiries(filterInquiries(rows, filter), sort);
  const current = rows.find((r) => r.id === selected) ?? null;
  const ranges = filter.category === 'all' ? [] : quoteRanges(rows, filter.category);
  const filtered = filter.category !== 'all' || filter.status !== 'all' || filter.query.trim() !== '';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
      <section className={`${card} lg:col-span-1`} aria-label="Categories">
        <h2 className={h2}>Categories</h2>
        <ul className="flex flex-col gap-1">
          <li>
            <button type="button" aria-pressed={filter.category === 'all'} onClick={() => setFilter({ ...filter, category: 'all' })} className={`w-full text-left ${btn} ${filter.category === 'all' ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>All ({rows.length})</button>
          </li>
          {PURCHASING_CATEGORIES.map((c) => (
            <li key={c}>
              <button type="button" aria-pressed={filter.category === c} onClick={() => setFilter({ ...filter, category: c })} className={`w-full text-left ${btn} ${filter.category === c ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>
                {CATEGORY_LABEL[c]} ({counts[c]})
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-col gap-4 lg:col-span-3 xl:col-span-4 2xl:col-span-5">
        {message ? <p role="status" className="border border-hairline bg-clinical p-3 text-body-s text-primary">{message}</p> : null}
        {!data ? <p className="text-body-m text-secondary">Loading supplier inquiries.</p> : !data.ok ? (
          <section className={card}>
            <p className="text-body-m text-primary">{data.reason ?? 'Purchasing could not be read.'}</p>
            {data.detail === 'schema_absent' ? <p className="text-caption text-secondary">The supplier inquiry storage is not set up on this site yet. The category list is ready.</p> : null}
            <div><button type="button" className={`${btn} border-hairline text-primary`} onClick={() => { setData(null); void load(); }}>Try again</button></div>
          </section>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-4 md:grid-cols-4" aria-label="Inquiry summary">
              <div className={card}><p className={meta}>All inquiries</p><p className={big}>{rows.length}</p></div>
              <div className={card}><p className={meta}>Open</p><p className={big}>{open}</p></div>
              <div className={card}><p className={meta}>Quoted</p><p className={big}>{statusCounts.quoted}</p></div>
              <div className={card}><p className={meta}>Accepted</p><p className={big}>{statusCounts.accepted}</p></div>
            </section>

            {data.canEdit ? (
              creating ? (
                <InquiryForm
                  initial={null}
                  defaultCategory={filter.category === 'all' ? 'fresh_frozen' : filter.category}
                  onCancel={() => setCreating(false)}
                  onSave={async (fields) => {
                    const res = await post({ action: 'create', ...fields });
                    setMessage(res.ok ? 'Inquiry saved.' : res.reason ?? 'The inquiry could not be saved.');
                    if (res.ok) { setCreating(false); setSelected(res.inquiry?.id ?? null); await load(); }
                  }}
                />
              ) : <div><button type="button" className={`${btn} border-ink text-primary`} onClick={() => setCreating(true)}>Add supplier inquiry</button></div>
            ) : <p className="text-caption text-tertiary">View only. Purchasing staff and admins add and change inquiries.</p>}

            {current ? (
              <InquiryDetail
                key={current.id}
                inquiry={current}
                canEdit={!!data.canEdit}
                onClose={() => setSelected(null)}
                onSave={async (fields) => {
                  const res = await post({ action: 'update', id: current.id, ...fields });
                  setMessage(res.ok ? 'Inquiry updated.' : res.reason ?? 'The inquiry could not be updated.');
                  if (res.ok) await load();
                  return res.ok;
                }}
              />
            ) : null}

            <section className={card}>
              <h2 className={h2}>Supplier inquiries{filter.category === 'all' ? '' : `: ${CATEGORY_LABEL[filter.category]}`}</h2>
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-caption text-secondary">Search
                  <input className={input} placeholder="Supplier, category or notes" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1 text-caption text-secondary">Status
                  <select className={input} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as InquiryFilter['status'] })}>
                    <option value="all">All statuses</option>
                    <option value="open">Open (new to sampling)</option>
                    {INQUIRY_STATUSES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]} ({statusCounts[st]})</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-caption text-secondary">Sort
                  <select className={input} value={sort} onChange={(e) => setSort(e.target.value as InquirySort)}>
                    {(Object.keys(SORT_LABEL) as InquirySort[]).map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
                  </select>
                </label>
                {filtered ? <button type="button" className={`${btn} border-hairline text-primary`} onClick={() => setFilter({ category: 'all', status: 'all', query: '' })}>Clear filters</button> : null}
                <button type="button" className={`${btn} border-hairline text-primary`} onClick={() => void load()}>Refresh</button>
              </div>
              {ranges.length > 0 ? (
                <div className="border-t border-hairline pt-2">
                  <p className={meta}>Quoted prices in this category (declined left out; compared only within the same unit)</p>
                  {ranges.map((r) => <p key={r.basis} className="text-body-s text-primary">{formatRange(r)}</p>)}
                </div>
              ) : null}
              <p className="text-caption text-tertiary">Showing {shown.length} of {rows.length}.</p>
              {shown.length === 0 ? <p className="text-body-s text-secondary">{rows.length === 0 ? 'No supplier inquiries yet.' : 'No inquiries match these filters.'}</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-caption">
                    <thead className="font-mono uppercase text-tertiary"><tr><th className="p-2">Supplier</th><th className="p-2">Category</th><th className="p-2">Status</th><th className="p-2">Quantity</th><th className="p-2">Quoted price</th><th className="p-2">Updated</th><th className="p-2"><span className="sr-only">Open</span></th></tr></thead>
                    <tbody>
                      {shown.map((r) => (
                        <tr key={r.id} className={`border-t border-hairline align-top ${r.id === selected ? 'bg-bone' : ''}`}>
                          <td className="p-2 text-primary">{r.supplierName}</td>
                          <td className="p-2">{categoryLabel(r)}</td>
                          <td className="p-2">{STATUS_LABEL[r.status]}</td>
                          <td className="p-2">{qty(r)}</td>
                          <td className="p-2">{formatPrice(r.quotedPriceCents, r.priceBasis)}</td>
                          <td className="p-2">{r.updatedAt.slice(0, 10)}</td>
                          <td className="p-2"><button type="button" className={`${btn} border-hairline text-primary`} onClick={() => setSelected(r.id)}>Open</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function InquiryDetail({ inquiry, canEdit, onClose, onSave }: { inquiry: Inquiry; canEdit: boolean; onClose: () => void; onSave: (fields: Record<string, unknown>) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (editing) {
    return <InquiryForm initial={inquiry} defaultCategory={inquiry.category} onCancel={() => setEditing(false)} onSave={async (fields) => { if (await onSave(fields)) setEditing(false); }} />;
  }
  return (
    <section className={card} aria-label="Inquiry detail">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className={h2}>Inquiry</h2>
          <p className="text-body-m text-primary">{inquiry.supplierName}</p>
          <p className={meta}>{categoryLabel(inquiry)} · {STATUS_LABEL[inquiry.status]}</p>
        </div>
        <div className="flex gap-2">
          {canEdit ? <button type="button" className={`${btn} border-ink text-primary`} onClick={() => setEditing(true)}>Edit</button> : null}
          <button type="button" className={`${btn} border-hairline text-primary`} onClick={onClose}>Close</button>
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-2 text-caption sm:grid-cols-2">
        <div><dt className={meta}>Quantity</dt><dd className="text-primary">{qty(inquiry)}</dd></div>
        <div><dt className={meta}>Quoted price</dt><dd className="text-primary">{formatPrice(inquiry.quotedPriceCents, inquiry.priceBasis)}</dd></div>
        <div><dt className={meta}>Added</dt><dd className="text-primary">{inquiry.createdAt.slice(0, 10)} by {inquiry.createdBy}</dd></div>
        <div><dt className={meta}>Last change</dt><dd className="text-primary">{inquiry.updatedAt.slice(0, 10)} by {inquiry.updatedBy}</dd></div>
      </dl>
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Change status">
          <span className={meta}>Move to</span>
          {INQUIRY_STATUSES.filter((st) => st !== inquiry.status).map((st: InquiryStatus) => (
            <button key={st} type="button" disabled={busy} className={`${btn} border-hairline text-primary`} onClick={async () => { setBusy(true); await onSave({ status: st }); setBusy(false); }}>{STATUS_LABEL[st]}</button>
          ))}
        </div>
      ) : null}
      <div><p className={meta}>Notes</p><p className="whitespace-pre-wrap text-body-s text-primary">{inquiry.notes || 'No notes.'}</p></div>
    </section>
  );
}

function InquiryForm({ initial, defaultCategory, onCancel, onSave }: { initial: Inquiry | null; defaultCategory: PurchasingCategory; onCancel: () => void; onSave: (fields: Record<string, unknown>) => Promise<void> }) {
  const [f, setF] = useState<Record<string, string>>({
    category: initial?.category ?? defaultCategory,
    categoryOther: initial?.categoryOther ?? '',
    supplierName: initial?.supplierName ?? '',
    status: initial?.status ?? 'new',
    quantity: initial?.quantity !== null && initial?.quantity !== undefined ? String(initial.quantity) : '',
    quantityUnit: initial?.quantityUnit ?? '',
    quotedPrice: initial?.quotedPriceCents !== null && initial?.quotedPriceCents !== undefined ? (initial.quotedPriceCents / 100).toFixed(2) : '',
    priceBasis: initial?.priceBasis ?? '',
    notes: initial?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form
      className={`${card} w-full max-w-editorial`}
      onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave(f); setBusy(false); }}
    >
      <h2 className={h2}>{initial ? 'Edit inquiry' : 'New supplier inquiry'}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-caption text-secondary">Supplier<input className={input} required maxLength={160} value={f.supplierName} onChange={set('supplierName')} /></label>
        <label className="flex flex-col gap-1 text-caption text-secondary">Category
          <select className={input} value={f.category} onChange={set('category')}>
            {PURCHASING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        {f.category === 'other' ? <label className="flex flex-col gap-1 text-caption text-secondary">Describe the category<input className={input} required maxLength={120} value={f.categoryOther} onChange={set('categoryOther')} /></label> : null}
        <label className="flex flex-col gap-1 text-caption text-secondary">Status
          <select className={input} value={f.status} onChange={set('status')}>
            {INQUIRY_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-caption text-secondary">Quantity<input className={input} inputMode="decimal" value={f.quantity} onChange={set('quantity')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Unit
            <select className={input} value={f.quantityUnit} onChange={set('quantityUnit')}>
              <option value="">–</option>
              {QUANTITY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        </div>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-caption text-secondary">Quoted price ($)<input className={input} inputMode="decimal" value={f.quotedPrice} onChange={set('quotedPrice')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Per
            <select className={input} value={f.priceBasis} onChange={set('priceBasis')}>
              <option value="">–</option>
              {PRICE_BASES.map((b) => <option key={b} value={b}>{PRICE_BASIS_LABEL[b]}</option>)}
            </select>
          </label>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-caption text-secondary">Notes<textarea className={input} rows={4} maxLength={4000} value={f.notes} onChange={set('notes')} /></label>
      <p className="text-caption text-tertiary">Quoted prices are visible to everyone signed in to the portals. Nothing is sent to the supplier.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-inverse`}>Save</button>
        <button type="button" className={`${btn} border-hairline text-primary`} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
