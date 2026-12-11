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
import { AlertTriangle, CalendarDays, ExternalLink, Home as HomeIcon, ListChecks, MapPin, NotebookPen, RefreshCw, Search as SearchIcon, Store, Target, UserPlus, X } from 'lucide-react';
import { BTN_BASE, BTN_PRIMARY, BTN_QUIET, MODERN_LOOK, TYPE } from '@/components/sales/look';
import { PlanRoutes } from '@/components/portals/PlanRoutes';
import { Avatar, BENTO_GRID, BENTO_TILE, BENTO_TILE_HOVER, Chip, EmptyState, NOTICE, SkeletonBlock, Spinner, StatRow, TAB_BAR, priorityTone, stageTone, tabClass, tabSpanClass } from '@/components/sales/ui';

const btn = BTN_BASE;
const input = MODERN_LOOK.input;
const card = MODERN_LOOK.card;
const h2 = TYPE.title;
const lbl = `flex flex-col gap-1.5 ${TYPE.label}`;
const inner = 'rounded-tile bg-parchment/70 p-4';
const tile = `${card} hover:border-cedar/30 hover:shadow-lift motion-safe:transition motion-safe:duration-hover`;

function Title({ icon: Icon, level = 2, children }: { icon: typeof Store; level?: 2 | 3; children: React.ReactNode }) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <H className={`flex items-center gap-3 ${h2}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile bg-cedar/10 text-cedar"><Icon aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} /></span>
      {children}
    </H>
  );
}

const TAB_ICON: Record<string, typeof Store> = { home: HomeIcon, search: SearchIcon, notes: NotebookPen, checklists: ListChecks, routes: MapPin };

const TABS = [
  ['home', 'Home'],
  ['search', 'Target search'],
  ['notes', 'Notes'],
  ['checklists', 'Checklists'],
  ['routes', 'Routes'],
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
      <Title icon={AlertTriangle}>{reason ?? 'This could not be read.'}</Title>
      <div><button type="button" className={`${btn} ${BTN_QUIET}`} onClick={onRetry}><RefreshCw aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Try again</button></div>
    </div>
  );
}

function Meta({ children }: { children: React.ReactNode }) {
  return <p className={TYPE.meta}>{children}</p>;
}

export function MarketingWorkspace() {
  const [tab, setTab] = useState<Tab>('home');
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-6">
      <nav aria-label="Marketing sections" className={TAB_BAR}>
        {TABS.map(([id, label], index) => {
          const Icon = TAB_ICON[id];
          return (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`${tabClass(tab === id)}${tabSpanClass(index, TABS.length)}`}>
              <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${tab === id ? 'text-cedar' : 'text-tertiary'}`} strokeWidth={1.75} />
              {label}
            </button>
          );
        })}
        <a href="/marketing/bond-social" target="_blank" rel="noopener noreferrer" className={`${tabClass(false)} col-span-2 md:col-auto`}>
          <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0 text-tertiary" strokeWidth={1.75} />
          BOND Social Admin
        </a>
      </nav>
      <div key={tab} className="flex flex-col gap-4 motion-safe:animate-fade">
        {tab === 'home' ? <Home onSearch={() => setTab('search')} onOpen={(id) => { setSelected(id); setTab('search'); }} /> : null}
        {tab === 'search' ? <Search selected={selected} onSelect={setSelected} /> : null}
        {tab === 'notes' ? <Notes onOpen={(id) => { setSelected(id); setTab('search'); }} /> : null}
        {tab === 'checklists' ? <Checklists /> : null}
        {tab === 'routes' ? <PlanRoutes listUrl="/api/marketing/routes" planUrl="/api/marketing/routes/plan-file" stopWord="stores" order="best payers first (Prepaid, Net 15, Net 30, not set, COD), then highest sales first" showTerms /> : null}
      </div>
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
  if (!data) return <SkeletonBlock label="Loading" rows={3} />;
  if (!data.ok || !data.home) return <Failure reason={data.reason} onRetry={() => void load()} />;
  const h = data.home;
  const pct = (n: number) => (h.total > 0 ? (n / h.total) * 100 : 0);
  return (
    <div className={BENTO_GRID}>
      <section className={`${tile} md:col-span-6 xl:col-span-8`}>
        <Title icon={Store}>Stores</Title>
        <p className={TYPE.figure}>{h.total.toLocaleString('en-US')}</p>
        <div className="flex flex-wrap gap-2">
          <Chip tone="cedar" dot={false}>{h.withLicense} with a license on file</Chip>
          <Chip tone={h.unassigned > 0 ? 'attention' : 'neutral'}>{h.unassigned} without an assigned rep</Chip>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className={inner}>
            <p className={TYPE.label}>Status</p>
            <StatRow label="Active" value={h.byStatus.active} share={pct(h.byStatus.active)} />
            <StatRow label="Prospects" value={h.byStatus.prospect} share={pct(h.byStatus.prospect)} />
            <StatRow label="Paused" value={h.byStatus.paused} share={pct(h.byStatus.paused)} />
            <StatRow label="Closed" value={h.byStatus.closed} share={pct(h.byStatus.closed)} />
          </div>
          <div className={inner}>
            <p className={TYPE.label}>Wave</p>
            <StatRow label="Wave 1" value={h.byWave.w1} share={pct(h.byWave.w1)} />
            <StatRow label="Wave 2" value={h.byWave.w2} share={pct(h.byWave.w2)} />
            <StatRow label="Wave 3" value={h.byWave.w3} share={pct(h.byWave.w3)} />
            <StatRow label="No wave" value={h.byWave.none} share={pct(h.byWave.none)} />
          </div>
          <div className={inner}>
            <p className={TYPE.label}>Priority</p>
            <StatRow label="Priority A" value={h.byPriority.A} share={pct(h.byPriority.A)} />
            <StatRow label="B" value={h.byPriority.B} share={pct(h.byPriority.B)} />
            <StatRow label="C" value={h.byPriority.C} share={pct(h.byPriority.C)} />
            <StatRow label="Verify open" value={h.byPriority.verifyOpen} share={pct(h.byPriority.verifyOpen)} />
            <StatRow label="Not set" value={h.byPriority.none} share={pct(h.byPriority.none)} />
          </div>
        </div>
        <div><button type="button" className={`${btn} ${BTN_PRIMARY}`} onClick={onSearch}><SearchIcon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Open target search</button></div>
      </section>
      <section className={`${tile} md:col-span-6 xl:col-span-4`}>
        <Title icon={CalendarDays}>Schedule</Title>
        <div className="flex flex-1 flex-col justify-center gap-2 rounded-tile border border-dashed border-hairline bg-parchment/50 p-5">
          <p className={TYPE.bodyStrong}>Nothing scheduled yet.</p>
          <p className={TYPE.body}>{data.schedule?.reason}</p>
        </div>
      </section>
      <section className={`${tile} md:col-span-6 xl:col-span-12`}>
        <Title icon={Target}>Possible targets</Title>
        <p className={TYPE.body}>
          {h.possibleTargets.total} Wave 1 or priority A stores that nobody has started on and no rep has touched in the last 30 days.
          {data.marketReviewed ? '' : ' Market ranking is not published yet, so no rank shows.'}
        </p>
        {h.possibleTargets.towns.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className={TYPE.label}>By town:</span>
            {h.possibleTargets.towns.map((t) => <Chip key={t.city} tone="neutral" dot={false}>{`${t.city} (${t.count})`}</Chip>)}
          </div>
        ) : null}
        {h.possibleTargets.top.length === 0 ? <EmptyState icon={Target}>No matching stores yet.</EmptyState> : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {h.possibleTargets.top.map((t) => (
              <li key={t.id} className={`${inner} flex flex-col gap-3 hover:bg-bone/60 motion-safe:transition motion-safe:duration-hover`}>
                <span className={TYPE.bodyStrong}>{t.displayName}{t.city ? `, ${t.city}` : ''}</span>
                <span className="flex flex-wrap gap-1.5">
                  <Chip tone="cedar" dot={false}>{t.wave ? `Wave ${t.wave}` : 'No wave'}</Chip>
                  <Chip tone={t.priority ? priorityTone(t.priority) : 'neutral'}>{t.priority ? `Priority ${PRIORITY_LABEL[t.priority]}` : 'No priority'}</Chip>
                  <Chip tone="neutral" dot={false}>{t.assignedRep ?? 'No rep'}</Chip>
                </span>
                <div className="mt-auto"><button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => onOpen(t.id)}>Open</button></div>
              </li>
            ))}
          </ul>
        )}
      </section>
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
        <Title icon={SearchIcon}>Find stores</Title>
        <div className="grid gap-3 rounded-tile bg-parchment/70 p-4 md:grid-cols-4 2xl:grid-cols-6">
          <label className={`${lbl} md:col-span-2`}>Store name or license number
            <input className={input} value={filters.q} onChange={(e) => set('q', e.target.value)} maxLength={80} />
          </label>
          <label className={lbl}>Town
            <select className={input} value={filters.city} onChange={(e) => set('city', e.target.value)}>
              <option value="">Any town</option>
              {(facets?.cities ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={lbl}>County
            <select className={input} value={filters.county} onChange={(e) => set('county', e.target.value)}>
              <option value="">Any county</option>
              {(facets?.counties ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={lbl}>Wave
            <select className={input} value={filters.wave} onChange={(e) => set('wave', e.target.value)}>
              <option value="all">Any wave</option><option value="1">Wave 1</option><option value="2">Wave 2</option><option value="3">Wave 3</option><option value="none">No wave</option>
            </select>
          </label>
          <label className={lbl}>Priority
            <select className={input} value={filters.priority} onChange={(e) => set('priority', e.target.value)}>
              <option value="all">Any priority</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="verify_open">Verify open</option><option value="none">Not set</option>
            </select>
          </label>
          <label className={lbl}>Status
            <select className={input} value={filters.status} onChange={(e) => set('status', e.target.value)}>
              <option value="all">Any status</option><option value="prospect">Prospect</option><option value="active">Active</option><option value="paused">Paused</option><option value="closed">Closed</option>
            </select>
          </label>
          <label className={lbl}>Account stage
            <select className={input} value={filters.stage} onChange={(e) => set('stage', e.target.value)}>
              <option value="all">Any stage</option><option value="none">Not set</option>
              {ACCOUNT_STAGES.map((s) => <option key={s} value={s}>{ACCOUNT_STAGE_LABEL[s]}</option>)}
            </select>
          </label>
          <label className={`${lbl} md:col-span-2`}>Assigned rep
            <select className={input} value={filters.rep} onChange={(e) => set('rep', e.target.value)}>
              <option value="all">Any rep</option><option value="unassigned">No rep assigned</option>
              {(facets?.reps ?? []).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${btn} ${BTN_PRIMARY}`}><SearchIcon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Search</button>
          <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => { setFilters(EMPTY); setApplied(EMPTY); }}><X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Clear</button>
        </div>
      </form>
      {!data ? <SkeletonBlock label="Loading" rows={3} /> : !data.ok ? <Failure reason={data.reason} onRetry={() => void load(applied)} /> : (
        <div className="flex flex-col gap-4">
          <Meta>{data.matched} of {data.total} stores{(data.matched ?? 0) > (data.shown ?? 0) ? `, showing the first ${data.shown}` : ''}{data.marketReviewed ? '' : ' · market ranking not published yet'}</Meta>
          {(data.rows ?? []).length === 0 ? <EmptyState icon={SearchIcon}>No stores match.</EmptyState> : (
            <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {(data.rows ?? []).map((row) => (
                <li key={row.id} className={`${BENTO_TILE} ${BENTO_TILE_HOVER} flex flex-col gap-3 p-5 hover:border-cedar/40 md:p-6 ${selected === row.id ? 'border-cedar ring-2 ring-cedar/30 xl:col-span-2' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className={`min-w-0 break-words ${TYPE.title}`}>{row.displayName}</p>
                    <button type="button" aria-expanded={selected === row.id} className={`${btn} ${selected === row.id ? BTN_PRIMARY : BTN_QUIET}`} onClick={() => onSelect(selected === row.id ? null : row.id)}>
                      {selected === row.id ? 'Close' : 'Contacts and notes'}
                    </button>
                  </div>
                  <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${TYPE.meta}`}>
                    <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{[row.city, row.county ? `${row.county} county` : null].filter(Boolean).join(' · ') || 'No town'} · {row.license ? `License ${row.license}` : 'No license on file'}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Chip tone="cedar" dot={false}>{row.wave ? `Wave ${row.wave}` : 'No wave'}</Chip>
                    <Chip tone={row.priority ? priorityTone(row.priority) : 'neutral'}>{row.priority ? `Priority ${PRIORITY_LABEL[row.priority]}` : 'No priority'}</Chip>
                    <Chip tone="neutral" dot={false}>{row.statusLabel}</Chip>
                    <Chip tone={stageTone(row.stage)}>{row.stageLabel}</Chip>
                    <Chip tone="neutral" dot={false}>Rep: {row.assignedRep ?? 'none'}</Chip>
                  </div>
                  {row.inContact ? <p className="rounded-tile border border-attention/40 bg-attention/10 p-3 text-caption font-medium leading-normal text-primary">Already in contact: {IN_CONTACT_LABEL[row.inContact]}. Check with the assigned rep first.</p> : null}
                  <p className={TYPE.body}>
                    {row.tier ? `Market tier ${row.tier}${row.rosinRank ? ` · rosin #${row.rosinRank} in NY` : ''}${row.vapeRank ? ` · vape #${row.vapeRank} in NY` : ''}${row.trend && row.trend !== 'unknown' ? ` · ${row.trend}` : ''}. ` : ''}{row.why}
                  </p>
                  {selected === row.id ? <AccountDetail id={row.id} /> : null}
                </li>
              ))}
            </ul>
          )}
          <Meta>Adding a store to an event arrives with the schedule slice.</Meta>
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
  if (!data) return <SkeletonBlock label="Loading" rows={2} />;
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
    <div className="flex flex-col gap-4 border-t border-hairline/60 pt-4">
      {message ? <p role="status" className={NOTICE}>{message}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={`${inner} flex flex-col gap-3`}>
          <Title icon={UserPlus} level={3}>Store contacts</Title>
          {(data.contacts ?? []).length === 0 ? <p className={TYPE.body}>No contacts yet.</p> : (
            <ul className="flex flex-col gap-2">
              {(data.contacts ?? []).map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-tile bg-clinical p-3 shadow-card hover:bg-cedar/5 motion-safe:transition motion-safe:duration-hover">
                  <Avatar name={c.name} />
                  <div className="min-w-0">
                    <p className={TYPE.bodyStrong}>{c.name}{c.title ? `, ${c.title}` : ''}</p>
                    <p className={`break-words ${TYPE.meta}`}>
                      {c.preference === 'do_not_contact' ? 'Do not contact' : [c.email, c.phone].filter(Boolean).join(' · ') || 'No email or phone'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form className="flex w-full max-w-editorial flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void addContact(e.currentTarget); }}>
            <label className={lbl}>Name<input name="name" required maxLength={160} className={input} /></label>
            <label className={lbl}>Role<input name="title" maxLength={120} className={input} /></label>
            <label className={lbl}>Email<input name="email" type="email" maxLength={200} className={input} /></label>
            <label className={lbl}>Phone<input name="phone" maxLength={40} className={input} /></label>
            <div><button type="submit" disabled={busy} className={`${btn} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : null}Add contact</button></div>
          </form>
        </div>
        <div className={`${inner} flex flex-col gap-3`}>
          <Title icon={NotebookPen} level={3}>Marketing notes</Title>
          {(data.notes ?? []).length === 0 ? <p className={TYPE.body}>No marketing notes yet.</p> : (
            <ul className="flex flex-col gap-2">
              {(data.notes ?? []).map((n) => (
                <li key={n.id} className="flex flex-col gap-1 rounded-tile bg-clinical p-3 shadow-card hover:bg-cedar/5 motion-safe:transition motion-safe:duration-hover">
                  <p className={`${TYPE.bodyStrong} font-normal`}>{n.body}</p>
                  <p className={TYPE.meta}>{n.actor} · {n.createdAt.slice(0, 10)}</p>
                </li>
              ))}
            </ul>
          )}
          <form className="flex w-full max-w-editorial flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void addNote(e.currentTarget); }}>
            <label className={lbl}>Note<textarea name="text" required maxLength={2000} rows={3} className={input} /></label>
            <p className={TYPE.meta}>Sales can see notes added here on the store.</p>
            <div><button type="submit" disabled={busy} className={`${btn} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : null}Add note</button></div>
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
  if (!data) return <SkeletonBlock label="Loading" rows={3} />;
  if (!data.ok) return <Failure reason={data.reason} onRetry={() => void load()} />;
  const rows = data.rows ?? [];
  return (
    <div className="flex flex-col gap-4">
      <p className={TYPE.intro}>Recent notes written from Marketing. To add one, open a store in Target search.</p>
      {rows.length === 0 ? <EmptyState icon={NotebookPen}>No marketing notes yet.</EmptyState> : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((n) => (
            <li key={n.id} className={`${BENTO_TILE} ${BENTO_TILE_HOVER} flex flex-col gap-3 p-5 hover:border-cedar/40`}>
              <p className={`${TYPE.bodyStrong} font-normal`}>{n.body}</p>
              <p className={TYPE.meta}>{n.accountName}{n.city ? `, ${n.city}` : ''} · {n.actor} · {n.createdAt.slice(0, 10)}</p>
              <div className="mt-auto"><button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => onOpen(n.accountId)}>Open store</button></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Checklists() {
  return (
    <div className={BENTO_GRID}>
      {CHECKLISTS.map((c) => (
        <section key={c.id} className={`${tile} md:col-span-3 xl:col-span-3`}>
          <Title icon={ListChecks}>{c.title}</Title>
          <div><Chip tone="cedar" dot={false}>{c.when}</Chip></div>
          <ul className="flex flex-col gap-2">
            {c.items.map((item) => (
              <li key={item} className={`flex gap-3 rounded-tile bg-parchment/70 px-3 py-2 hover:bg-bone/60 motion-safe:transition motion-safe:duration-hover ${TYPE.bodyStrong} font-normal`}>
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-pill bg-cedar" />
                {item}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className={`${TYPE.meta} md:col-span-6 xl:col-span-12`}>Saved checklists per event arrive with the schedule slice.</p>
    </div>
  );
}
