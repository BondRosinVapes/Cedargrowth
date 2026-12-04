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
import { AlertTriangle, ChevronRight, CircleCheck, ClipboardList, FileText, Filter, MessageSquareQuote, Package, Plus, RefreshCw, Search, X } from 'lucide-react';
import { BTN_BASE, BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, MODERN_LOOK, TYPE } from '@/components/sales/look';
import { BENTO_TILE, BENTO_TILE_HOVER, Chip, EmptyState, NOTICE, SkeletonBlock, Spinner, StatTile, type Tone } from '@/components/sales/ui';

const btn = BTN_BASE;
const input = MODERN_LOOK.input;
const card = MODERN_LOOK.card;
const h2 = TYPE.title;
const lbl = `flex flex-col gap-1.5 ${TYPE.label}`;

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

const STATUS_TONE: Record<InquiryStatus, Tone> = { new: 'cedar', contacted: 'neutral', quoted: 'attention', sampling: 'cedar', accepted: 'pass', declined: 'fail', closed: 'neutral' };

function Title({ icon: Icon, children }: { icon: typeof Package; children: React.ReactNode }) {
  return (
    <h2 className={`flex items-center gap-3 ${h2}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile bg-cedar/10 text-cedar"><Icon aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} /></span>
      {children}
    </h2>
  );
}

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
  const catBtn = (active: boolean) => `flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-tile px-4 py-2 text-left text-body-s font-medium active:translate-y-px motion-safe:transition motion-safe:duration-hover ${active ? 'bg-ink text-inverse shadow-card hover:bg-cedar' : 'text-primary hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20'}`;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <section className={`${BENTO_TILE} flex flex-col gap-3 p-4 md:p-5 lg:sticky lg:top-4 lg:col-span-4 lg:self-start xl:col-span-3 2xl:col-span-2`} aria-label="Categories">
        <Title icon={Package}>Categories</Title>
        <ul className="flex flex-col gap-1">
          <li>
            <button type="button" aria-pressed={filter.category === 'all'} onClick={() => setFilter({ ...filter, category: 'all' })} className={catBtn(filter.category === 'all')}>All ({rows.length})</button>
          </li>
          {PURCHASING_CATEGORIES.map((c) => (
            <li key={c}>
              <button type="button" aria-pressed={filter.category === c} onClick={() => setFilter({ ...filter, category: c })} className={catBtn(filter.category === c)}>
                {CATEGORY_LABEL[c]} ({counts[c]})
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex min-w-0 flex-col gap-4 lg:col-span-8 xl:col-span-9 2xl:col-span-10">
        {message ? <p role="status" className={NOTICE}>{message}</p> : null}
        {!data ? <SkeletonBlock label="Loading supplier inquiries." rows={3} /> : !data.ok ? (
          <section className={card}>
            <Title icon={AlertTriangle}>{data.reason ?? 'Purchasing could not be read.'}</Title>
            {data.detail === 'schema_absent' ? <p className={TYPE.body}>The supplier inquiry storage is not set up on this site yet. The category list is ready.</p> : null}
            <div><button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => { setData(null); void load(); }}><RefreshCw aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Try again</button></div>
          </section>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Inquiry summary">
              <StatTile icon={ClipboardList} label="All inquiries" value={rows.length} />
              <StatTile icon={MessageSquareQuote} label="Open" value={open} tone="attention" />
              <StatTile icon={FileText} label="Quoted" value={statusCounts.quoted} />
              <StatTile icon={CircleCheck} label="Accepted" value={statusCounts.accepted} tone="pass" />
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
              ) : <div><button type="button" className={`${btn} ${BTN_PRIMARY}`} onClick={() => setCreating(true)}><Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Add supplier inquiry</button></div>
            ) : <p className={TYPE.meta}>View only. Purchasing staff and admins add and change inquiries.</p>}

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
              <Title icon={ClipboardList}>Supplier inquiries{filter.category === 'all' ? '' : `: ${CATEGORY_LABEL[filter.category]}`}</Title>
              <div className="flex flex-wrap items-end gap-3 rounded-tile bg-parchment/70 p-4">
                <label className={`min-w-[12rem] flex-1 ${lbl}`}>Search
                  <span className="relative block">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tertiary" />
                    <input className={`${input} w-full pl-9`} placeholder="Supplier, category or notes" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} />
                  </span>
                </label>
                <label className={lbl}>Status
                  <select className={input} value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as InquiryFilter['status'] })}>
                    <option value="all">All statuses</option>
                    <option value="open">Open (new to sampling)</option>
                    {INQUIRY_STATUSES.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]} ({statusCounts[st]})</option>)}
                  </select>
                </label>
                <label className={lbl}>Sort
                  <select className={input} value={sort} onChange={(e) => setSort(e.target.value as InquirySort)}>
                    {(Object.keys(SORT_LABEL) as InquirySort[]).map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
                  </select>
                </label>
                {filtered ? <button type="button" className={`${btn} ${BTN_GHOST}`} onClick={() => setFilter({ category: 'all', status: 'all', query: '' })}><X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Clear filters</button> : null}
                <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => void load()}><RefreshCw aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Refresh</button>
              </div>
              {ranges.length > 0 ? (
                <div className="flex flex-col gap-1 rounded-tile bg-cedar/5 p-4">
                  <p className={TYPE.meta}>Quoted prices in this category (declined left out; compared only within the same unit)</p>
                  {ranges.map((r) => <p key={r.basis} className={TYPE.bodyStrong}>{formatRange(r)}</p>)}
                </div>
              ) : null}
              <p className={TYPE.meta}>Showing {shown.length} of {rows.length}.</p>
              {shown.length === 0 ? <EmptyState icon={rows.length === 0 ? ClipboardList : Filter}>{rows.length === 0 ? 'No supplier inquiries yet.' : 'No inquiries match these filters.'}</EmptyState> : (
                <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                  {shown.map((r) => (
                    <li key={r.id} className={`${BENTO_TILE} ${BENTO_TILE_HOVER} flex flex-col gap-4 p-5 hover:border-cedar/40 ${r.id === selected ? 'border-cedar ring-2 ring-cedar/30' : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <p className={`min-w-0 break-words ${TYPE.title}`}>{r.supplierName}</p>
                        <Chip tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Chip>
                      </div>
                      <div><Chip tone="neutral" dot={false}>{categoryLabel(r)}</Chip></div>
                      <dl className="grid grid-cols-2 gap-3">
                        <div className="rounded-tile bg-parchment/70 p-3"><dt className={TYPE.meta}>Quantity</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{qty(r)}</dd></div>
                        <div className="rounded-tile bg-parchment/70 p-3"><dt className={TYPE.meta}>Quoted price</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{formatPrice(r.quotedPriceCents, r.priceBasis)}</dd></div>
                      </dl>
                      <div className="mt-auto flex items-center justify-between gap-3">
                        <p className={TYPE.meta}>Updated <span className="tabular-nums">{r.updatedAt.slice(0, 10)}</span></p>
                        <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => setSelected(r.id)}>Open<ChevronRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} /></button>
                      </div>
                    </li>
                  ))}
                </ul>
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
  const [busy, setBusy] = useState<InquiryStatus | null>(null);
  if (editing) {
    return <InquiryForm initial={inquiry} defaultCategory={inquiry.category} onCancel={() => setEditing(false)} onSave={async (fields) => { if (await onSave(fields)) setEditing(false); }} />;
  }
  return (
    <section className={`${card} border-cedar/30`} aria-label="Inquiry detail">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Title icon={ClipboardList}>Inquiry</Title>
          <p className={TYPE.title}>{inquiry.supplierName}</p>
          <p className="flex flex-wrap items-center gap-2"><Chip tone="neutral" dot={false}>{categoryLabel(inquiry)}</Chip><Chip tone={STATUS_TONE[inquiry.status]}>{STATUS_LABEL[inquiry.status]}</Chip></p>
        </div>
        <div className="flex gap-2">
          {canEdit ? <button type="button" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setEditing(true)}>Edit</button> : null}
          <button type="button" className={`${btn} ${BTN_GHOST}`} onClick={onClose}><X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Close</button>
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-tile bg-parchment/70 p-4"><dt className={TYPE.meta}>Quantity</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{qty(inquiry)}</dd></div>
        <div className="rounded-tile bg-parchment/70 p-4"><dt className={TYPE.meta}>Quoted price</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{formatPrice(inquiry.quotedPriceCents, inquiry.priceBasis)}</dd></div>
        <div className="rounded-tile bg-parchment/70 p-4"><dt className={TYPE.meta}>Added</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{inquiry.createdAt.slice(0, 10)} by {inquiry.createdBy}</dd></div>
        <div className="rounded-tile bg-parchment/70 p-4"><dt className={TYPE.meta}>Last change</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{inquiry.updatedAt.slice(0, 10)} by {inquiry.updatedBy}</dd></div>
      </dl>
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Change status">
          <span className={TYPE.label}>Move to</span>
          {INQUIRY_STATUSES.filter((st) => st !== inquiry.status).map((st: InquiryStatus) => (
            <button key={st} type="button" disabled={busy !== null} className={`${btn} ${BTN_QUIET} rounded-pill`} onClick={async () => { setBusy(st); await onSave({ status: st }); setBusy(null); }}>{busy === st ? <Spinner /> : null}{STATUS_LABEL[st]}</button>
          ))}
        </div>
      ) : null}
      <div className="rounded-tile bg-parchment/70 p-4"><p className={TYPE.meta}>Notes</p><p className={`whitespace-pre-wrap ${TYPE.bodyStrong} font-normal`}>{inquiry.notes || 'No notes.'}</p></div>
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
      className={`${card} w-full max-w-editorial border-cedar/30`}
      onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave(f); setBusy(false); }}
    >
      <Title icon={initial ? FileText : Plus}>{initial ? 'Edit inquiry' : 'New supplier inquiry'}</Title>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={lbl}>Supplier<input className={input} required maxLength={160} value={f.supplierName} onChange={set('supplierName')} /></label>
        <label className={lbl}>Category
          <select className={input} value={f.category} onChange={set('category')}>
            {PURCHASING_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        {f.category === 'other' ? <label className={lbl}>Describe the category<input className={input} required maxLength={120} value={f.categoryOther} onChange={set('categoryOther')} /></label> : null}
        <label className={lbl}>Status
          <select className={input} value={f.status} onChange={set('status')}>
            {INQUIRY_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <div className="flex gap-3">
          <label className={`flex-1 ${lbl}`}>Quantity<input className={input} inputMode="decimal" value={f.quantity} onChange={set('quantity')} /></label>
          <label className={lbl}>Unit
            <select className={input} value={f.quantityUnit} onChange={set('quantityUnit')}>
              <option value="">–</option>
              {QUANTITY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        </div>
        <div className="flex gap-3">
          <label className={`flex-1 ${lbl}`}>Quoted price ($)<input className={input} inputMode="decimal" value={f.quotedPrice} onChange={set('quotedPrice')} /></label>
          <label className={lbl}>Per
            <select className={input} value={f.priceBasis} onChange={set('priceBasis')}>
              <option value="">–</option>
              {PRICE_BASES.map((b) => <option key={b} value={b}>{PRICE_BASIS_LABEL[b]}</option>)}
            </select>
          </label>
        </div>
      </div>
      <label className={lbl}>Notes<textarea className={input} rows={4} maxLength={4000} value={f.notes} onChange={set('notes')} /></label>
      <p className={TYPE.meta}>Quoted prices are visible to everyone signed in to the portals. Nothing is sent to the supplier.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${btn} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : null}Save</button>
        <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
