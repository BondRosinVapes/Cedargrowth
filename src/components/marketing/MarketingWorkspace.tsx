'use client';

// Marketing portal, slice M1: Home, Target search, Notes and Checklists.
// Reads /api/marketing/*. The only writes are a store contact and a marketing
// note (POST /api/marketing/account). It cannot change a store's assigned rep,
// wave, priority or stage, and there are no events yet: those arrive in a
// later slice. No market dollar figures are fetched or shown, only the tier,
// rank, trend and the short reason.

import { useCallback, useEffect, useState } from 'react';
import { CHECKLISTS } from '@/lib/marketing/checklists';
import { ACCOUNT_STAGE_LABEL, ACCOUNT_STAGES } from '@/lib/sales/stages';
import type { Facets, HomeSummary, TargetRow } from '@/lib/marketing/model';

const btn = 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase';
const input = 'min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';
const card = 'flex flex-col gap-3 border border-hairline bg-clinical p-4';
const h2 = 'font-mono text-specimen uppercase tracking-specimen text-tertiary';
const meta = 'font-mono text-specimen uppercase text-tertiary';
const big = 'font-display text-heading-m-m md:text-heading-m text-primary';

const TABS = [
  ['home', 'Home'],
  ['search', 'Target search'],
  ['notes', 'Notes'],
  ['checklists', 'Checklists'],
] as const;
type Tab = (typeof TABS)[number][0];

const TIMEOUT_MS = 20000;
async function call(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, { ...init, signal: controller.signal });
    return (await res.json().catch(() => ({ ok: false, reason: `The reply could not be read (HTTP ${res.status}).` }))) as Record<string, unknown>;
  } catch (error) {
    return { ok: false, reason: error instanceof Error && error.name === 'AbortError' ? 'Marketing did not answer in time. Try again.' : 'Marketing could not be reached. Try again.' };
  } finally {
    clearTimeout(timer);
  }
}

async function post(body: Record<string, unknown>) {
  return (await call('/api/marketing/account', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) })) as { ok: boolean; reason?: string };
}

type HomeBody = { ok: boolean; reason?: string; marketReviewed?: boolean; home?: HomeSummary; schedule?: { configured: boolean; reason: string } };
type SearchBody = { ok: boolean; reason?: string; marketReviewed?: boolean; total?: number; matched?: number; shown?: number; rows?: TargetRow[]; facets?: Facets };
type Detail = {
  ok: boolean;
  reason?: string;
  account?: TargetRow;
  contacts?: { id: string; name: string; title: string | null; email: string | null; phone: string | null; preference: string }[];
  notes?: { id: string; body: string; actor: string; createdAt: string }[];
};
type NotesBody = { ok: boolean; reason?: string; rows?: { id: string; accountId: string; accountName: string; city: string | null; body: string; actor: string; createdAt: string }[] };

const PRIORITY_LABEL: Record<string, string> = { A: 'A', B: 'B', C: 'C', verify_open: 'Verify open' };
const IN_CONTACT_LABEL: Record<string, string> = { two_reps: 'Two reps active', recent_touch: 'A rep touched this in the last 30 days' };

function Failure({ reason, onRetry }: { reason?: string; onRetry: () => void }) {
  return (
    <div className={card}>
      <p className="text-body-s text-primary">{reason ?? 'This could not be read.'}</p>
      <div><button type="button" className={`${btn} border-hairline text-primary`} onClick={onRetry}>Try again</button></div>
    </div>
  );
}

export function MarketingWorkspace() {
  const [tab, setTab] = useState<Tab>('home');
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <nav aria-label="Marketing sections" className="flex flex-wrap gap-2">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`${btn} ${tab === id ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'home' ? <Home onSearch={() => setTab('search')} onOpen={(id) => { setSelected(id); setTab('search'); }} /> : null}
      {tab === 'search' ? <Search selected={selected} onSelect={setSelected} /> : null}
      {tab === 'notes' ? <Notes onOpen={(id) => { setSelected(id); setTab('search'); }} /> : null}
      {tab === 'checklists' ? <Checklists /> : null}
    </section>
  );
}

function Home({ onSearch, onOpen }: { onSearch: () => void; onOpen: (id: string) => void }) {
  const [data, setData] = useState<HomeBody | null>(null);
  const load = useCallback(async () => {
    setData(null);
    setData((await call('/api/marketing/home', { cache: 'no-store' })) as HomeBody);
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!data) return <p role="status" className="text-body-s text-secondary">Loading</p>;
  if (!data.ok || !data.home) return <Failure reason={data.reason} onRetry={() => void load()} />;
  const h = data.home;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className={card}>
        <h2 className={h2}>Stores</h2>
        <p className={big}>{h.total.toLocaleString('en-US')}</p>
        <p className="text-body-s text-secondary">
          {h.byStatus.active} active, {h.byStatus.prospect} prospects, {h.byStatus.paused} paused, {h.byStatus.closed} closed. {h.withLicense} with a license on file. {h.unassigned} without an assigned rep.
        </p>
        <p className="text-body-s text-secondary">Wave 1: {h.byWave.w1}. Wave 2: {h.byWave.w2}. Wave 3: {h.byWave.w3}. No wave: {h.byWave.none}.</p>
        <p className="text-body-s text-secondary">Priority A: {h.byPriority.A}. B: {h.byPriority.B}. C: {h.byPriority.C}. Verify open: {h.byPriority.verifyOpen}. Not set: {h.byPriority.none}.</p>
        <div><button type="button" className={`${btn} border-ink bg-ink text-inverse`} onClick={onSearch}>Open target search</button></div>
      </div>
      <div className={card}>
        <h2 className={h2}>Schedule</h2>
        <p className="text-body-m text-primary">Nothing scheduled yet.</p>
        <p className="text-caption text-secondary">{data.schedule?.reason}</p>
      </div>
      <div className={`${card} md:col-span-2`}>
        <h2 className={h2}>Possible targets</h2>
        <p className="text-body-s text-secondary">
          {h.possibleTargets.total} Wave 1 or priority A stores that nobody has started on and no rep has touched in the last 30 days.
          {data.marketReviewed ? '' : ' Market ranking is not published yet, so no rank shows.'}
        </p>
        {h.possibleTargets.towns.length > 0 ? (
          <p className="text-body-s text-primary">By town: {h.possibleTargets.towns.map((t) => `${t.city} (${t.count})`).join(', ')}</p>
        ) : null}
        {h.possibleTargets.top.length === 0 ? <p className="text-body-s text-secondary">No matching stores yet.</p> : (
          <ul className="flex flex-col gap-2">
            {h.possibleTargets.top.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border border-hairline p-3">
                <span className="text-body-s text-primary">{t.displayName}{t.city ? `, ${t.city}` : ''}</span>
                <span className={meta}>{t.wave ? `Wave ${t.wave}` : 'No wave'} · {t.priority ? `Priority ${PRIORITY_LABEL[t.priority]}` : 'No priority'} · {t.assignedRep ?? 'No rep'}</span>
                <button type="button" className={`${btn} border-hairline text-primary`} onClick={() => onOpen(t.id)}>Open</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

type Filters = { q: string; city: string; county: string; wave: string; priority: string; status: string; stage: string; rep: string };
const EMPTY: Filters = { q: '', city: '', county: '', wave: 'all', priority: 'all', status: 'all', stage: 'all', rep: 'all' };

function Search({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [data, setData] = useState<SearchBody | null>(null);
  const [facets, setFacets] = useState<Facets | null>(null);
  const load = useCallback(async (f: Filters) => {
    setData(null);
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v && v !== 'all') params.set(k, v);
    const body = (await call(`/api/marketing/targets?${params.toString()}`, { cache: 'no-store' })) as SearchBody;
    setData(body);
    if (body.facets) setFacets(body.facets);
  }, []);
  useEffect(() => { void load(applied); }, [load, applied]);
  const set = (k: keyof Filters, v: string) => setFilters((prev) => ({ ...prev, [k]: v }));
  const apply = () => setApplied({ ...filters });
  return (
    <div className="flex flex-col gap-4">
      <form className={card} onSubmit={(e) => { e.preventDefault(); apply(); }}>
        <h2 className={h2}>Find stores</h2>
        <div className="grid gap-3 md:grid-cols-4 2xl:grid-cols-6">
          <label className="flex flex-col gap-1 text-caption text-secondary md:col-span-2">Store name or license number
            <input className={input} value={filters.q} onChange={(e) => set('q', e.target.value)} maxLength={80} />
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Town
            <select className={input} value={filters.city} onChange={(e) => set('city', e.target.value)}>
              <option value="">Any town</option>
              {(facets?.cities ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary">County
            <select className={input} value={filters.county} onChange={(e) => set('county', e.target.value)}>
              <option value="">Any county</option>
              {(facets?.counties ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Wave
            <select className={input} value={filters.wave} onChange={(e) => set('wave', e.target.value)}>
              <option value="all">Any wave</option><option value="1">Wave 1</option><option value="2">Wave 2</option><option value="3">Wave 3</option><option value="none">No wave</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Priority
            <select className={input} value={filters.priority} onChange={(e) => set('priority', e.target.value)}>
              <option value="all">Any priority</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="verify_open">Verify open</option><option value="none">Not set</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Status
            <select className={input} value={filters.status} onChange={(e) => set('status', e.target.value)}>
              <option value="all">Any status</option><option value="prospect">Prospect</option><option value="active">Active</option><option value="paused">Paused</option><option value="closed">Closed</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Account stage
            <select className={input} value={filters.stage} onChange={(e) => set('stage', e.target.value)}>
              <option value="all">Any stage</option><option value="none">Not set</option>
              {ACCOUNT_STAGES.map((s) => <option key={s} value={s}>{ACCOUNT_STAGE_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-caption text-secondary md:col-span-2">Assigned rep
            <select className={input} value={filters.rep} onChange={(e) => set('rep', e.target.value)}>
              <option value="all">Any rep</option><option value="unassigned">No rep assigned</option>
              {(facets?.reps ?? []).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${btn} border-ink bg-ink text-inverse`}>Search</button>
          <button type="button" className={`${btn} border-hairline text-primary`} onClick={() => { setFilters(EMPTY); setApplied(EMPTY); }}>Clear</button>
        </div>
      </form>
      {!data ? <p role="status" className="text-body-s text-secondary">Loading</p> : !data.ok ? <Failure reason={data.reason} onRetry={() => void load(applied)} /> : (
        <div className="flex flex-col gap-3">
          <p className={meta}>{data.matched} of {data.total} stores{(data.matched ?? 0) > (data.shown ?? 0) ? `, showing the first ${data.shown}` : ''}{data.marketReviewed ? '' : ' · market ranking not published yet'}</p>
          {(data.rows ?? []).length === 0 ? <p className="text-body-s text-secondary">No stores match.</p> : (
            <ul className="flex flex-col gap-2">
              {(data.rows ?? []).map((row) => (
                <li key={row.id} className="flex flex-col gap-2 border border-hairline bg-clinical p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-body-m text-primary">{row.displayName}</p>
                    <button type="button" aria-expanded={selected === row.id} className={`${btn} ${selected === row.id ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`} onClick={() => onSelect(selected === row.id ? null : row.id)}>
                      {selected === row.id ? 'Close' : 'Contacts and notes'}
                    </button>
                  </div>
                  <p className={meta}>
                    {[row.city, row.county ? `${row.county} county` : null].filter(Boolean).join(' · ') || 'No town'} · {row.license ? `License ${row.license}` : 'No license on file'}
                  </p>
                  <p className={meta}>
                    {row.wave ? `Wave ${row.wave}` : 'No wave'} · {row.priority ? `Priority ${PRIORITY_LABEL[row.priority]}` : 'No priority'} · {row.statusLabel} · {row.stageLabel} · Rep: {row.assignedRep ?? 'none'}
                  </p>
                  {row.inContact ? <p className="text-caption text-primary">Already in contact: {IN_CONTACT_LABEL[row.inContact]}. Check with the assigned rep first.</p> : null}
                  <p className="text-caption text-secondary">
                    {row.tier ? `Market tier ${row.tier}${row.rosinRank ? ` · rosin #${row.rosinRank} in NY` : ''}${row.vapeRank ? ` · vape #${row.vapeRank} in NY` : ''}${row.trend && row.trend !== 'unknown' ? ` · ${row.trend}` : ''}. ` : ''}{row.why}
                  </p>
                  {selected === row.id ? <AccountDetail id={row.id} /> : null}
                </li>
              ))}
            </ul>
          )}
          <p className="text-caption text-tertiary">Adding a store to an event arrives with the schedule slice.</p>
        </div>
      )}
    </div>
  );
}

function AccountDetail({ id }: { id: string }) {
  const [data, setData] = useState<Detail | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setData((await call(`/api/marketing/account?id=${encodeURIComponent(id)}`, { cache: 'no-store' })) as Detail);
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  if (!data) return <p role="status" className="text-body-s text-secondary">Loading</p>;
  if (!data.ok) return <Failure reason={data.reason} onRetry={() => void load()} />;

  async function addContact(form: HTMLFormElement) {
    const f = new FormData(form);
    setBusy(true);
    const res = await post({ action: 'add_contact', accountId: id, name: String(f.get('name') ?? ''), title: String(f.get('title') ?? ''), email: String(f.get('email') ?? ''), phone: String(f.get('phone') ?? '') });
    setBusy(false);
    setMessage(res.ok ? 'Contact saved.' : res.reason ?? 'The contact could not be saved.');
    if (res.ok) { form.reset(); await load(); }
  }
  async function addNote(form: HTMLFormElement) {
    const f = new FormData(form);
    setBusy(true);
    const res = await post({ action: 'add_note', accountId: id, text: String(f.get('text') ?? '') });
    setBusy(false);
    setMessage(res.ok ? 'Note saved.' : res.reason ?? 'The note could not be saved.');
    if (res.ok) { form.reset(); await load(); }
  }

  return (
    <div className="flex flex-col gap-4 border-t border-hairline pt-3">
      {message ? <p role="status" className="border border-hairline bg-clinical p-3 text-body-s text-primary">{message}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className={h2}>Store contacts</h3>
          {(data.contacts ?? []).length === 0 ? <p className="text-body-s text-secondary">No contacts yet.</p> : (
            <ul className="flex flex-col gap-2">
              {(data.contacts ?? []).map((c) => (
                <li key={c.id} className="border border-hairline p-2 text-body-s text-primary">
                  {c.name}{c.title ? `, ${c.title}` : ''}
                  <span className="block text-caption text-secondary">
                    {c.preference === 'do_not_contact' ? 'Do not contact' : [c.email, c.phone].filter(Boolean).join(' · ') || 'No email or phone'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form className="flex w-full max-w-editorial flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void addContact(e.currentTarget); }}>
            <label className="flex flex-col gap-1 text-caption text-secondary">Name<input name="name" required maxLength={160} className={input} /></label>
            <label className="flex flex-col gap-1 text-caption text-secondary">Role<input name="title" maxLength={120} className={input} /></label>
            <label className="flex flex-col gap-1 text-caption text-secondary">Email<input name="email" type="email" maxLength={200} className={input} /></label>
            <label className="flex flex-col gap-1 text-caption text-secondary">Phone<input name="phone" maxLength={40} className={input} /></label>
            <div><button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-inverse`}>Add contact</button></div>
          </form>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className={h2}>Marketing notes</h3>
          {(data.notes ?? []).length === 0 ? <p className="text-body-s text-secondary">No marketing notes yet.</p> : (
            <ul className="flex flex-col gap-2">
              {(data.notes ?? []).map((n) => (
                <li key={n.id} className="border border-hairline p-2 text-body-s text-primary">
                  {n.body}
                  <span className="block text-caption text-secondary">{n.actor} · {n.createdAt.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
          <form className="flex w-full max-w-editorial flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void addNote(e.currentTarget); }}>
            <label className="flex flex-col gap-1 text-caption text-secondary">Note<textarea name="text" required maxLength={2000} rows={3} className={input} /></label>
            <p className="text-caption text-tertiary">Sales can see notes added here on the store.</p>
            <div><button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-inverse`}>Add note</button></div>
          </form>
        </div>
      </div>
    </div>
  );
}

function Notes({ onOpen }: { onOpen: (id: string) => void }) {
  const [data, setData] = useState<NotesBody | null>(null);
  const load = useCallback(async () => {
    setData(null);
    setData((await call('/api/marketing/notes', { cache: 'no-store' })) as NotesBody);
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!data) return <p role="status" className="text-body-s text-secondary">Loading</p>;
  if (!data.ok) return <Failure reason={data.reason} onRetry={() => void load()} />;
  const rows = data.rows ?? [];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-s text-secondary">Recent notes written from Marketing. To add one, open a store in Target search.</p>
      {rows.length === 0 ? <p className="text-body-s text-secondary">No marketing notes yet.</p> : (
        <ul className="flex flex-col gap-2">
          {rows.map((n) => (
            <li key={n.id} className="flex flex-col gap-1 border border-hairline bg-clinical p-3">
              <p className="text-body-s text-primary">{n.body}</p>
              <p className="text-caption text-secondary">{n.accountName}{n.city ? `, ${n.city}` : ''} · {n.actor} · {n.createdAt.slice(0, 10)}</p>
              <div><button type="button" className={`${btn} border-hairline text-primary`} onClick={() => onOpen(n.accountId)}>Open store</button></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Checklists() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {CHECKLISTS.map((c) => (
        <div key={c.id} className={card}>
          <h2 className={h2}>{c.title}</h2>
          <p className="text-caption text-secondary">{c.when}</p>
          <ul className="flex flex-col gap-1">
            {c.items.map((item) => <li key={item} className="text-body-s text-primary">{item}</li>)}
          </ul>
        </div>
      ))}
      <p className="text-caption text-tertiary md:col-span-2 xl:col-span-4">Saved checklists per event arrive with the schedule slice.</p>
    </div>
  );
}
