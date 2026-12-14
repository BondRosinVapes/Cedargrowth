'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, MODERN_LOOK, TYPE } from './look';
import { Chip, EmptyState, SectionHeader, SkeletonBlock, priorityTone, stageTone } from './ui';
import { ACCOUNT_STAGE_LABEL, ACCOUNT_STAGES, CHANNEL_LABEL, UPDATE_CHANNELS, UPDATE_OUTCOMES } from '@/lib/sales/stages';
import { NY_REGIONS } from '@/lib/crm/nyRegions';
import { SAMPLE_PRODUCTS, OPENING_PACKAGES, PAGE_SIZE, START_POINTS, STOP_CHOICES, RADIUS_CHOICES, filterAccounts, mapsLinks, packageLabel, type PortalTab } from '@/lib/sales/portalModel';
import { formatThousands } from '@/lib/sales/money';
import { PITCH_PRICE_NOTE } from '@/lib/sales/pitch';
import type { MarketSeries } from '@/lib/sales/market';
import type { InsightRow } from '@/lib/sales/insights';
import { PlanFileDrop } from './PlanFileDrop';
import { PAYMENT_TERMS, PAYMENT_TERMS_LABEL } from '@/lib/sales/routePlanLimits';
import { PrerollData, PriorityTable, StoreInsights, TopTargets, VapeData, WorthKnowing } from './Insights';

type Row = InsightRow & {
  id: string; displayName: string; city: string | null; county: string | null; region: string; street: string | null; postalCode: string | null;
  licenseRef: string | null; licenseName: string | null; stage: string | null; stageLabel: string; nextStep: string; followUpOn: string | null;
  wave: number | null; priority: string | null; lastTouchAt: string | null; notes: string; website: string | null; openingPackage: string | null;
  packageLabel: string; buyerName: string | null; storePhone: string | null; storeEmail: string | null; isChain: boolean; tier: number | null;
  why: string; rosinK: number | null; vapeK: number | null; totalK: number | null; trend: string; trendPct: number | null;
};
type Contact = { id: string; accountId: string | null; name: string; title: string | null; email: string | null; phone: string | null; notes?: string; isBuyer?: boolean };
type Drop = { id: string; accountId: string; droppedOn: string; givenTo: string; lines: { product: string; units: number }[]; notes: string; followUpOn: string | null };
type Stop = { accountId: string; visited: boolean };
type Route = { id: string; kind: string; routeOn: string; label: string; startFrom: string; miles: number | null; driveMinutes: number | null; status: string; stops: Stop[]; radiusMiles: number };
type Bundle = {
  ok: boolean; reason?: string; fieldReady?: boolean; fieldReason?: string | null; canSetPriority?: boolean; today?: string; stats?: { followUps: number; stale: number; aUntouched: number; ordering: number; attention: Row[]; targets: Row[] };
  rows?: Row[]; pipeline?: { stage: string; label: string; count: number; cards: Row[]; more: number }[]; tiers?: Record<string, { count: number; rosinK: number }>;
  contacts?: Contact[]; drops?: Drop[]; samples?: { units: number; drops: number; awaiting: number; stores: number };
  routes?: Route[]; todayRoute?: Route | null; pastRoutes?: Route[]; officeToday?: boolean; activity?: { id: string; summary: string; happenedOn: string; kind: string; accountId: string | null }[];
  vapeAll?: { gaps: string[] };
  paymentTerms?: Record<string, string> | null;
  discounts?: Record<string, string> | null;
  wholesalePrices?: Record<string, string> | null;
  market?: MarketSeries | null;
  future?: Future[] | null;
  districts?: Districts | null;
};

const btn = MODERN_LOOK.btn;
const SaveFlight = createContext<string | null>(null);
const input = MODERN_LOOK.input;
const TABS: { id: PortalTab; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'pipeline', label: 'Pipeline' }, { id: 'accounts', label: 'Accounts' }, { id: 'contacts', label: 'Contacts' },
  { id: 'priority', label: 'Priority' }, { id: 'route', label: 'Route' }, { id: 'samples', label: 'Samples' }, { id: 'data', label: 'Vape data' }, { id: 'prerolls', label: 'Pre-roll data' },
  { id: 'future', label: 'Future contacts' }, { id: 'salespeople', label: 'Salespeople' },
];
// Manager-only tabs are hidden from salespeople.
const MANAGER_TABS: readonly PortalTab[] = ['future', 'salespeople'];
type Districts = { ready: boolean; reps: { email: string; counties: string[]; stores: number }[]; openCounties: { county: string; region: string; stores: number }[] };
type Future = { id: string; displayName: string; city: string | null; county: string | null; licenseRef: string | null };

async function post(body: Record<string, unknown>) {
  const res = await fetch('/api/sales/portal', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  return res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' })) as Promise<Record<string, unknown>>;
}

export function SalesPortal({ tab: controlled, onTab }: { tab?: PortalTab; onTab?: (tab: PortalTab) => void } = {}) {
  const [localTab, setLocalTab] = useState<PortalTab>(controlled ?? 'today');
  const tab = controlled ?? localTab;
  function choose(next: PortalTab) {
    if (onTab) onTab(next);
    else {
      setLocalTab(next);
      window.location.hash = next;
    }
  }
  const [data, setData] = useState<Bundle | null>(null);
  const [status, setStatus] = useState('All changes saved');
  const flightRef = useRef<string | null>(null);
  const [flight, setFlight] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<null | 'update' | 'contact' | 'editContact' | 'store' | 'add' | 'samples' | 'activity' | 'pitch' | 'quick'>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [quickId, setQuickId] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [page, setPage] = useState(PAGE_SIZE);
  const [contactPage, setContactPage] = useState(PAGE_SIZE);
  const [filters, setFilters] = useState({ q: '', priority: '', wave: '', region: '', stage: '', website: '', sort: 'priority' });
  const [contactFilter, setContactFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [routeKind, setRouteKind] = useState<'day' | 'week' | 'month'>('day');
  const [plan, setPlan] = useState({ startFrom: 'buffalo', stops: 8, radius: 40, routeOn: '', returnToStart: false });
  const load = useCallback(async () => {
    const res = await fetch('/api/sales/portal', { cache: 'no-store' });
    setData(await res.json().catch(() => ({ ok: false, reason: 'Sales data could not be read.' })));
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (controlled !== undefined) return;
    const apply = () => {
      const hash = window.location.hash.replace('#', '');
      if (TABS.some((item) => item.id === hash)) setLocalTab(hash as PortalTab);
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [controlled]);

  async function run(body: Record<string, unknown>, done: string, id = String(body.action ?? 'save')) {
    if (flightRef.current) return { ok: false, reason: 'Saving' };
    flightRef.current = id;
    setFlight(id);
    try {
      setStatus('Saving');
      const res = await post(body);
      if (!res.ok && res.persisted !== true) {
        setStatus(String(res.reason ?? 'Not saved'));
        return res;
      }
      const extra = [res.priorityReason, res.termsReason, res.pricingReason].filter((v): v is string => typeof v === 'string').map((v) => ` ${v}`).join('') || (typeof res.message === 'string' ? ` ${res.message}` : '');
      setStatus(`${done}${extra}`.trim());
      await load();
      return res;
    } finally {
      flightRef.current = null;
      setFlight(null);
    }
  }

  if (!data) return <SkeletonBlock label="Loading your accounts." />;
  if (!data.ok) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 rounded-card border border-hairline bg-clinical p-3 md:flex-row md:items-center md:justify-between">
          <nav aria-label="Sales portal" className="flex flex-wrap gap-1">
            {TABS.filter((item) => !MANAGER_TABS.includes(item.id)).map((item) => (
              <button key={item.id} type="button" data-testid={`cg-tab-${item.id}`} aria-pressed={tab === item.id} onClick={() => choose(item.id)} className={`${btn} ${tab === item.id ? BTN_PRIMARY : BTN_GHOST}`}>{item.label}</button>
            ))}
          </nav>
        </div>
        <EmptyState icon={Check}>{data.reason ?? 'Sales accounts are not set up yet.'}</EmptyState>
      </div>
    );
  }
  const fieldReady = data.fieldReady !== false;
  const rows = data.rows ?? [];
  const store = rows.find((row) => row.id === storeId) ?? null;
  const openStore = (id: string) => { setStoreId(id); setDrawer('store'); };
  const editing = (data.contacts ?? []).find((row) => row.id === contactId) ?? null;
  const market = data.market ?? null;
  const linked = new Set((data.contacts ?? []).flatMap((c) => (c.accountId ? [c.accountId] : [])));
  const todayIso = data.today ?? '';
  const tabs = TABS.filter((item) => !MANAGER_TABS.includes(item.id) || data.canSetPriority === true);

  return (
    <SaveFlight.Provider value={flight}>
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-card border border-hairline bg-clinical p-3 md:flex-row md:items-center md:justify-between">
        <nav aria-label="Sales portal" className="flex flex-wrap gap-1">
          {tabs.map((item) => (
            <button key={item.id} type="button" data-testid={`cg-tab-${item.id}`} aria-pressed={tab === item.id} onClick={() => choose(item.id)} className={`${btn} ${tab === item.id ? BTN_PRIMARY : BTN_GHOST}`}>{item.label}</button>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" data-testid="cg-update" className={`${btn} ${BTN_PRIMARY}`} onClick={() => setDrawer('update')}>Update</button>
          <button type="button" data-testid="cg-add-contact" className={`${btn} ${BTN_OUTLINE}`} onClick={() => { setStoreId(null); setDrawer('contact'); }}>+ Contact</button>
          <p data-testid="cg-save-status" role="status" className={TYPE.meta}>{status}</p>
        </div>
      </div>
      {data.fieldReason ? <p className={TYPE.meta}>{data.fieldReason}</p> : null}
      {tab === 'today' ? <Today data={data} rows={rows} market={market} linked={linked} fieldReady={fieldReady} onOpen={openStore} onPitch={() => setDrawer('pitch')} onOffice={(on) => run({ action: 'office_day', on }, on ? 'Office day saved' : 'Route restored')} onStart={() => { choose('route'); }} /> : null}
      {tab === 'pipeline' ? <Pipeline columns={data.pipeline ?? []} onOpen={openStore} /> : null}
      {tab === 'accounts' ? <Accounts rows={rows} fieldReady={fieldReady} filters={filters} setFilters={setFilters} page={page} setPage={setPage} onOpen={openStore} onAdd={() => setDrawer('add')} /> : null}
      {tab === 'contacts' ? <Contacts rows={rows} contacts={data.contacts ?? []} fieldReady={fieldReady} filter={contactFilter} setFilter={setContactFilter} page={contactPage} setPage={setContactPage} onOpen={openStore} onAdd={() => setDrawer('contact')} onEdit={(id) => { setContactId(id); setDrawer('editContact'); }} /> : null}
      {tab === 'priority' ? <PriorityTable rows={rows} market={market} linked={linked} today={todayIso} onOpen={openStore} /> : null}
      {tab === 'route' ? <RouteTab rows={rows} routes={data.routes ?? []} past={data.pastRoutes ?? []} fieldReady={fieldReady} kind={routeKind} setKind={setRouteKind} plan={plan} setPlan={setPlan} today={data.today ?? ''} onOpen={openStore} run={run} onContact={(id) => { setStoreId(id); setDrawer('contact'); }} onSamples={(id) => { setStoreId(id); setDrawer('samples'); }} onReload={load} /> : null}
      {tab === 'samples' ? <Samples data={data} rows={rows} fieldReady={fieldReady} onOpen={openStore} /> : null}
      {tab === 'data' ? <VapeData rows={rows} market={market} linked={linked} onOpen={openStore} /> : null}
      {tab === 'prerolls' ? <PrerollData rows={rows} market={market} onOpen={openStore} /> : null}
      {tab === 'future' && data.canSetPriority ? <FutureContacts future={data.future ?? null} run={run} /> : null}
      {tab === 'salespeople' && data.canSetPriority ? <Salespeople districts={data.districts ?? null} run={run} /> : null}

      {drawer === 'update' ? <Drawer title="Update a store" onClose={() => setDrawer(null)}><UpdateSearch rows={rows} onPick={(id) => { setQuickId(id); setDrawer('quick'); }} /></Drawer> : null}
      {drawer === 'quick' && quickId ? <Drawer title="Quick update" onClose={() => setDrawer(null)}><Quick row={rows.find((item) => item.id === quickId) ?? null} onSave={async (body) => { const res = await run({ action: 'quick_update', accountId: quickId, ...body }, 'Update saved', 'quick_update'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'contact' ? <Drawer title="Add a contact" onClose={() => setDrawer(null)}><ContactForm rows={rows} accountId={storeId} onSave={async (body) => { const res = await run({ action: 'add_contact', ...body }, 'Contact saved', 'add_contact'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'editContact' && editing ? <Drawer title={editing.accountId ? 'Edit contact' : 'Link contact to a store'} onClose={() => setDrawer(null)}><ContactForm key={editing.id} rows={rows} accountId={editing.accountId} initial={editing} onSave={async (body) => { const res = await run({ action: 'edit_contact', id: editing.id, ...body }, body.accountId && body.accountId !== editing.accountId ? 'Contact linked' : 'Contact saved', 'edit_contact'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'add' ? <Drawer title="Add a store" onClose={() => setDrawer(null)}><AddStore canPriority={!!data.canSetPriority} onSave={async (body) => { const res = await run({ action: 'add_store', ...body }, 'Store added', 'add_store'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'pitch' ? <Drawer title="Pitch sheet" onClose={() => setDrawer(null)}><Pitch rows={rows} route={data.todayRoute ?? null} /></Drawer> : null}
      {drawer === 'store' && store ? <Drawer title={store.displayName} onClose={() => setDrawer(null)} wide><StorePanel row={store} rows={rows} market={market} linked={linked} today={todayIso} allContacts={data.contacts ?? []} lastActivity={(data.activity ?? []).find((a) => a.accountId === store.id) ?? null} canPriority={!!data.canSetPriority} terms={data.paymentTerms === undefined ? undefined : data.paymentTerms === null ? null : data.paymentTerms[store.id] ?? ''} discount={data.discounts == null ? '' : data.discounts[store.id] ?? ''} wholesale={data.wholesalePrices == null ? '' : data.wholesalePrices[store.id] ?? ''} fieldReady={fieldReady} drops={(data.drops ?? []).filter((item) => item.accountId === store.id)} contacts={(data.contacts ?? []).filter((item) => item.accountId === store.id)} onSave={(body) => run({ action: 'save_account', accountId: store.id, ...body }, 'Account saved', 'save_account')} onContact={() => setDrawer('contact')} onSamples={() => setDrawer('samples')} onActivity={() => setDrawer('activity')} onRoute={() => { setDrawer(null); choose('route'); }} /></Drawer> : null}
      {drawer === 'samples' && storeId ? <Drawer title="Drop samples" onClose={() => setDrawer('store')}><SampleForm onSave={async (body) => { const res = await run({ action: 'drop_samples', accountId: storeId, ...body }, 'Samples logged', 'drop_samples'); if (res.ok) setDrawer('store'); }} /></Drawer> : null}
      {drawer === 'activity' && storeId ? <Drawer title="Log activity" onClose={() => setDrawer('store')}><ActivityForm onSave={async (body) => { const res = await run({ action: 'log_activity', accountId: storeId, touch: true, ...body }, 'Activity logged', 'log_activity'); if (res.ok) setDrawer('store'); }} /></Drawer> : null}
    </div>
    </SaveFlight.Provider>
  );
}

function Drawer({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/20" role="presentation">
      <aside role="dialog" aria-label={title} className={`flex h-full w-full flex-col gap-4 overflow-y-auto border-l border-hairline bg-parchment p-4 md:p-6 ${wide ? 'max-w-xl' : 'max-w-md'}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className={TYPE.title}>{title}</h2>
          <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={onClose}>Close</button>
        </div>
        {children}
      </aside>
    </div>
  );
}

function routeStops(data: Bundle, rows: Row[]): Row[] {
  if (data.officeToday) return data.stats?.attention ?? [];
  const route = data.todayRoute;
  if (!route) return [];
  return route.stops.flatMap((stop) => {
    const row = rows.find((item) => item.id === stop.accountId);
    return row ? [row] : [];
  });
}

function FieldNote({ children }: { children: string }) {
  return <EmptyState icon={Check}>{children}</EmptyState>;
}

function Today({ data, rows, market, linked, fieldReady, onOpen, onPitch, onOffice, onStart }: { data: Bundle; rows: Row[]; market: MarketSeries | null; linked: Set<string>; fieldReady: boolean; onOpen: (id: string) => void; onPitch: () => void; onOffice: (on: boolean) => void; onStart: () => void }) {
  const stats = data.stats;
  const route = data.todayRoute;
  const listed = routeStops(data, rows);
  const t = data.today ?? '';
  const visited = new Set((route?.stops ?? []).filter((s) => s.visited).map((s) => s.accountId));
  const attention = (stats?.attention ?? []).map((row) => ({ row, tag: row.followUpOn && row.followUpOn < t ? 'Overdue' : row.followUpOn === t ? 'Due today' : 'Stale', msg: row.nextStep || 'Follow-up' }));
  const dateStr = t ? new Date(`${t}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '';
  const head = data.officeToday ? `Office day${attention.length ? ` · ${attention.length} need attention` : ''}` : listed.length ? `${listed.length} stops planned${attention.length ? ` · ${attention.length} need attention` : ''}` : attention.length ? `${attention.length} accounts need attention` : "You're all caught up";
  const cardTitle = data.officeToday ? 'No route today: calls to make' : route ? "Today's route" : 'Suggested route';
  const tile = 'flex flex-col gap-2 rounded-card border border-hairline bg-clinical p-4';
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1"><p className={TYPE.meta}>{dateStr}</p><h1 className={TYPE.title}>{head}</h1></div>
        <a href="#route" className={`${btn} ${BTN_QUIET}`}>Plan routes</a>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Follow-ups due" value={stats?.followUps ?? 0} />
        <Kpi label="Deals going stale" value={stats?.stale ?? 0} />
        <Kpi label="A stores not contacted" value={stats?.aUntouched ?? 0} />
        <Kpi label="Stores ordering" value={stats?.ordering ?? 0} />
      </div>
      {fieldReady ? null : <FieldNote>Saved routes and office days need migration 0157. Follow-ups and priority below still come from your accounts.</FieldNote>}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className={tile}>
          <div className="flex flex-wrap items-baseline gap-2"><h2 className={`${TYPE.title} flex-1`}>{cardTitle}</h2>{route && !data.officeToday ? <span className={TYPE.meta}>From {route.startFrom} · {route.miles ?? 0} mi · {route.driveMinutes ?? 0} min</span> : null}</div>
          {listed.length ? listed.map((row, i) => (
            <button key={row.id} type="button" className={`grid w-full grid-cols-[1.8em_minmax(0,1fr)_auto] items-center gap-2 border-b border-hairline py-2 text-left ${visited.has(row.id) ? 'opacity-60' : ''}`} onClick={() => onOpen(row.id)}>
              <span className={`grid h-6 w-6 place-items-center rounded-pill text-caption font-medium ${visited.has(row.id) ? 'bg-pass text-inverse' : 'border border-hairline bg-parchment'}`}>{visited.has(row.id) ? <Check size={12} strokeWidth={1.5} /> : i + 1}</span>
              <span><span className="block text-body-s font-medium text-primary">{row.displayName}</span><span className={TYPE.meta}>{row.city}{row.nextStep ? ` · ${row.nextStep}` : ''}</span></span>
              <Chip tone={priorityTone(row.priority)}>{row.priority === 'verify_open' ? 'Verify open' : row.priority ?? 'No priority'}</Chip>
            </button>
          )) : <p className={TYPE.body}>{data.officeToday ? 'Follow-ups and open deals you can move by phone.' : 'Plan a route when you are ready to be on the road.'}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="cg-pitch" className={`${btn} ${BTN_OUTLINE}`} onClick={onPitch}>Pitch sheet</button>
            {data.officeToday ? <button type="button" data-testid="cg-route-after" className={`${btn} ${BTN_PRIMARY}`} onClick={() => onOffice(false)}>Route after all</button> : <button type="button" data-testid="cg-start-route" className={`${btn} ${BTN_PRIMARY}`} onClick={onStart}>{route ? 'Edit route' : 'Start today route'}</button>}
          </div>
          {!data.officeToday ? <button type="button" data-testid="cg-not-routing" className="self-start text-caption text-tertiary underline" onClick={() => onOffice(true)}>Not routing today</button> : null}
        </section>
        <div className="flex flex-col gap-4">
          <section className={tile}>
            <h2 className={TYPE.title}>Needs attention</h2>
            {attention.length ? attention.slice(0, 6).map((x) => (
              <button key={x.row.id} type="button" className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-hairline py-2 text-left" onClick={() => onOpen(x.row.id)}>
                <span><span className="block text-body-s font-medium text-primary">{x.row.displayName}</span><span className={TYPE.meta}>{x.msg}</span></span>
                <Chip tone={x.tag === 'Stale' ? 'neutral' : 'fail'}>{x.tag}</Chip>
              </button>
            )) : <p className={TYPE.meta}>Nothing overdue or stale.</p>}
            {attention.length > 6 ? <p className={TYPE.meta}>+{attention.length - 6} more in Pipeline</p> : null}
          </section>
          <WorthKnowing rows={rows} market={market} linked={linked} today={t} onOpen={onOpen} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <TopTargets rows={rows} onOpen={onOpen} />
        <ActivityList items={data.activity ?? []} rows={rows} onOpen={onOpen} />
      </div>
    </section>
  );
}

function ActivityList({ items, rows, onOpen }: { items: { id: string; summary: string; happenedOn: string; kind: string; accountId?: string | null }[]; rows: Row[]; onOpen: (id: string) => void }) {
  return (
    <section className="flex flex-col gap-1">
      <h2 className={TYPE.title}>Recent activity</h2>
      {items.length === 0 ? <p className={TYPE.meta}>Log a call or visit from any store.</p> : items.slice(0, 5).map((item) => {
        const store = item.accountId ? rows.find((r) => r.id === item.accountId) : null;
        return (
          <button key={item.id} type="button" className="grid w-full grid-cols-[5.5em_minmax(0,1fr)] gap-2 border-b border-hairline py-2 text-left" onClick={() => store && onOpen(store.id)}>
            <span className={TYPE.meta}>{item.happenedOn}</span>
            <span><span className="block text-body-s text-primary"><b className="font-medium capitalize">{item.kind}</b>{store ? ` · ${store.displayName}` : ''}</span><span className={TYPE.meta}>{item.summary}</span></span>
          </button>
        );
      })}
    </section>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return <div className="rounded-tile border border-hairline bg-clinical p-3"><p className={TYPE.figure}>{value}</p><p className={TYPE.meta}>{label}</p></div>;
}

const STAGE_BAR: Record<string, string> = {
  target: 'bg-ink/35', buyer_identified: 'bg-ink/50', pitched: 'bg-ink/65', sampling: 'bg-ink/80', vendor_setup: 'bg-attention',
  first_order: 'bg-pass/75', active_account: 'bg-pass', lapsed: 'bg-attention/70', not_now: 'bg-ink/25', not_a_fit: 'bg-fail',
};
function Pipeline({ columns, onOpen }: { columns: { stage: string; label: string; count: number; cards: Row[]; more: number }[]; onOpen: (id: string) => void }) {
  const total = columns.reduce((t, c) => t + c.count, 0) || 1;
  return (
    <section className="flex flex-col gap-3">
      <h1 className={TYPE.title}>Pipeline</h1>
      <p className={TYPE.meta}>Open a store to move it to the next stage. Target shows the top 25 by priority. Not now and Not a fit sit at the end.</p>
      <div className="flex h-11 overflow-hidden rounded-tile border border-hairline bg-bone" aria-label="Accounts by stage">
        {columns.filter((c) => c.count).map((c) => <div key={c.stage} title={`${c.label}: ${c.count}`} className={`flex items-center overflow-hidden whitespace-nowrap px-2 text-caption font-medium text-inverse ${STAGE_BAR[c.stage] ?? 'bg-ink'}`} style={{ flex: Math.max(c.count, total * 0.06) }}>{c.label} · {c.count}</div>)}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((column) => (
          <section key={column.stage} className="flex min-h-[200px] w-60 shrink-0 flex-col gap-2 rounded-card border border-hairline bg-bone p-2.5">
            <h2 className="flex items-center justify-between text-body-s font-medium"><span className="flex items-center gap-1.5"><i className={`inline-block h-2.5 w-2.5 ${STAGE_BAR[column.stage] ?? 'bg-ink'}`} />{column.label}</span><span className="tabular-nums text-secondary">{column.count}</span></h2>
            {column.cards.map((card) => (
              <button key={card.id} type="button" data-testid={`cg-card-${card.id}`} className="flex flex-col gap-1 rounded-tile border border-hairline bg-clinical p-2.5 text-left hover:border-ink/40" onClick={() => onOpen(card.id)}>
                <span className="flex items-start gap-1.5"><Chip tone={priorityTone(card.priority)}>{card.priority === 'verify_open' ? 'Verify open' : card.priority ?? 'No priority'}</Chip><b className="text-body-s font-medium text-primary">{card.displayName}</b></span>
                <span className={TYPE.meta}>{card.city}{card.openingPackage && card.openingPackage !== 'none' ? ` · ${card.packageLabel}` : ''}{card.followUpOn ? ` · next ${card.followUpOn}` : ''}</span>
              </button>
            ))}
            {column.more > 0 ? <p className={TYPE.meta}>+{column.more} more in Accounts</p> : null}
          </section>
        ))}
      </div>
    </section>
  );
}

function storePhoneLink(phone: string | null, id: string) {
  if (!phone) return null;
  return <a data-testid={`cg-phone-${id}`} href={`tel:${phone}`}>{phone}</a>;
}

function storeSiteLink(website: string | null, id: string) {
  if (!website || !/^https?:\/\//i.test(website)) return null;
  return <a data-testid={`cg-site-${id}`} href={website} target="_blank" rel="noopener noreferrer">{website.replace(/^https?:\/\//i, '')}</a>;
}

function Accounts({ rows, fieldReady, filters, setFilters, page, setPage, onOpen, onAdd }: { rows: Row[]; fieldReady: boolean; filters: { q: string; priority: string; wave: string; region: string; stage: string; website: string; sort: string }; setFilters: (next: typeof filters) => void; page: number; setPage: (n: number) => void; onOpen: (id: string) => void; onAdd: () => void }) {
  const shown = filterAccounts(rows as never, { q: filters.q, priority: filters.priority || null, wave: filters.wave ? Number(filters.wave) : null, region: filters.region || null, stage: filters.stage || null, website: filters.website === 'has' || filters.website === 'none' ? filters.website : null, sort: filters.sort as 'priority' });
  const slice = shown.slice(0, page);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="cg-add-store" className={`${btn} ${BTN_PRIMARY}`} onClick={onAdd}>Add store</button>
        <a data-testid="cg-export" className={`${btn} ${BTN_OUTLINE}`} href="/api/sales/portal/export">Export CSV</a>
      </div>
      <div className="flex flex-wrap gap-2">
        <input data-testid="cg-search" className={input} placeholder="Search store, city, buyer, ID" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <Select testid="cg-filter-priority" label="Priority" value={filters.priority} onChange={(priority) => setFilters({ ...filters, priority })} options={[['', 'Any priority'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['verify_open', 'Verify open']]} />
        <Select testid="cg-filter-wave" label="Wave" value={filters.wave} onChange={(wave) => setFilters({ ...filters, wave })} options={[['', 'Any wave'], ['1', '1'], ['2', '2'], ['3', '3']]} />
        <Select testid="cg-filter-region" label="Region" value={filters.region} onChange={(region) => setFilters({ ...filters, region })} options={[['', 'Any region'], ...NY_REGIONS.map((item) => [item, item] as [string, string]), ['Region unknown', 'Region unknown']]} />
        <Select testid="cg-filter-stage" label="Stage" value={filters.stage} onChange={(stage) => setFilters({ ...filters, stage })} options={[['', 'Any stage'], ...ACCOUNT_STAGES.map((item) => [item, ACCOUNT_STAGE_LABEL[item]] as [string, string])]} />
        {fieldReady ? <Select testid="cg-filter-website" label="Website" value={filters.website} onChange={(website) => setFilters({ ...filters, website })} options={[['', 'Any website'], ['has', 'Has website'], ['none', 'No website']]} /> : null}
        <Select testid="cg-sort" label="Sort" value={filters.sort} onChange={(sort) => setFilters({ ...filters, sort })} options={[['priority', 'Priority'], ['rosin', 'Rosin vapes'], ['vape', 'Vape sales'], ['preroll', 'Hash/rosin pre-rolls'], ['total', 'Total store sales'], ['name', 'Name']]} />
      </div>
      <p className={TYPE.meta}>{shown.length} stores</p>
      {fieldReady ? null : <FieldNote>Phone, website, opening package and buyer fields need migration 0157. Stage, priority, notes and follow-up still save.</FieldNote>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-caption">
          <thead><tr>{['Priority', 'Store', 'City', 'Stage', 'Next step', 'Rosin vapes', 'All vapes', 'Pre-rolls', 'Follow-up', 'Package', ...(fieldReady ? ['Phone', 'Website'] : [])].map((h) => <th key={h} className="border-b border-hairline p-2">{h}</th>)}</tr></thead>
          <tbody>
            {slice.map((row) => (
              <tr key={row.id} className="border-b border-hairline">
                <td className="p-2">{row.priority === 'verify_open' ? 'Verify open' : row.priority ?? ''}</td>
                <td className="p-2"><button type="button" data-testid={`cg-store-${row.id}`} className="underline" onClick={() => onOpen(row.id)}>{row.displayName}</button></td>
                <td className="p-2">{row.city}</td>
                <td className="p-2">{row.stageLabel}</td>
                <td className="p-2">{row.nextStep}</td>
                <td className="p-2 tabular-nums">{formatThousands(row.rosinK)}</td>
                <td className="p-2 tabular-nums">{formatThousands(row.vapeK)}</td>
                <td className="p-2 tabular-nums">{row.preroll ? (row.preroll.n ? <>{row.preroll.n} <span className={TYPE.meta}>{row.preroll.br[0]?.[0] ?? ''}</span></> : '0') : ''}</td>
                <td className="p-2">{row.followUpOn ?? ''}</td>
                <td className="p-2">{row.packageLabel}</td>
                {fieldReady ? <td className="p-2">{storePhoneLink(row.storePhone, row.id)}</td> : null}
                {fieldReady ? <td className="p-2">{storeSiteLink(row.website, row.id)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {page < shown.length ? <button type="button" data-testid="cg-show-more" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setPage(page + PAGE_SIZE)}>Show more</button> : null}
    </section>
  );
}

function Contacts({ rows, contacts, fieldReady, filter, setFilter, page, setPage, onOpen, onAdd, onEdit }: { rows: Row[]; contacts: Contact[]; fieldReady: boolean; filter: 'all' | 'linked' | 'unlinked'; setFilter: (f: 'all' | 'linked' | 'unlinked') => void; page: number; setPage: (n: number) => void; onOpen: (id: string) => void; onAdd: () => void; onEdit: (id: string) => void }) {
  const list = contacts.filter((row) => filter === 'all' || (filter === 'linked' ? row.accountId : !row.accountId));
  return (
    <section className="flex flex-col gap-3">
      {fieldReady ? null : <FieldNote>Contacts need migration 0157. Until those tables are applied, this list stays empty. Notes on a store still save from the account.</FieldNote>}
      <button type="button" className={`${btn} ${BTN_PRIMARY}`} onClick={onAdd}>+ Add contact</button>
      <Select testid="cg-contact-filter" label="Contacts" value={filter} onChange={(value) => setFilter(value as 'all')} options={[['all', `All contacts (${contacts.length})`], ['linked', 'Linked to a store'], ['unlinked', 'Needs a store']]} />
      <p className={TYPE.meta}>{list.length} contacts</p>
      <ul className="flex flex-col gap-2">
        {list.slice(0, page).map((row) => {
          const store = rows.find((item) => item.id === row.accountId);
          return (
            <li key={row.id} className="flex items-start justify-between gap-3 border-b border-hairline pb-2">
              <button type="button" className="text-left" onClick={() => store && onOpen(store.id)}><span className="block text-body-s">{row.name}{row.title ? `, ${row.title}` : ''}</span>{row.email || row.phone ? <span className={`block ${TYPE.meta}`}>{[row.email, row.phone].filter(Boolean).join(' · ')}</span> : null}<span className={row.accountId ? TYPE.meta : 'text-fail'}>{store ? store.displayName : 'Needs a store'}</span></button>
              <button type="button" data-testid={`cg-contact-edit-${row.id}`} className={`${btn} ${row.accountId ? BTN_QUIET : BTN_OUTLINE} shrink-0`} onClick={() => onEdit(row.id)}>{row.accountId ? 'Edit' : 'Link to a store'}</button>
            </li>
          );
        })}
      </ul>
      {page < list.length ? <button type="button" data-testid="cg-contacts-more" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setPage(page + PAGE_SIZE)}>Show more</button> : null}
    </section>
  );
}

function FutureContacts({ future, run }: { future: Future[] | null; run: (body: Record<string, unknown>, done: string, id?: string) => Promise<Record<string, unknown>> }) {
  const flight = useContext(SaveFlight);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(PAGE_SIZE);
  if (future === null) return <EmptyState icon={Check}>Future contacts could not be read right now.</EmptyState>;
  const needle = q.trim().toLowerCase();
  const list = needle ? future.filter((row) => [row.displayName, row.city, row.county, row.licenseRef].some((v) => v && v.toLowerCase().includes(needle))) : future;
  return (
    <section className="flex flex-col gap-3" data-testid="cg-future">
      <h1 className={TYPE.title}>Future contacts</h1>
      <p className={TYPE.meta}>Stores kept for later. They stay out of Today, Accounts and routes until you move one to the working list. Contacts and history are kept.</p>
      <input data-testid="cg-future-search" className={input} type="search" aria-label="Search Future contacts" placeholder="Search name, city, county or license" value={q} onChange={(e) => { setQ(e.target.value); setPage(PAGE_SIZE); }} />
      <p className={TYPE.meta}>{list.length} of {future.length} stores</p>
      <ul className="flex flex-col gap-2">
        {list.slice(0, page).map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-tile border border-hairline bg-clinical p-3">
            <span><span className="block text-body-s">{row.displayName}</span><span className={TYPE.meta}>{[row.city, row.county ? `${row.county} County` : null, row.licenseRef].filter(Boolean).join(' · ')}</span></span>
            <button type="button" data-testid={`cg-future-restore-${row.id}`} className={`${btn} ${BTN_OUTLINE}`} disabled={flight === `restore:${row.id}`} onClick={() => run({ action: 'restore_future', accountId: row.id }, 'Moved to the working list', `restore:${row.id}`)}>Move to working list</button>
          </li>
        ))}
      </ul>
      {page < list.length ? <button type="button" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setPage(page + PAGE_SIZE)}>Show more</button> : null}
    </section>
  );
}

function Salespeople({ districts, run }: { districts: Districts | null; run: (body: Record<string, unknown>, done: string, id?: string) => Promise<Record<string, unknown>> }) {
  const flight = useContext(SaveFlight);
  const [repEmail, setRepEmail] = useState('');
  const [region, setRegion] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  if (!districts) return <EmptyState icon={Check}>Salespeople could not be read right now.</EmptyState>;
  const open = districts.openCounties.filter((row) => !region || row.region === region);
  const toggle = (county: string) => setPicked(picked.includes(county) ? picked.filter((c) => c !== county) : [...picked, county]);
  const assign = async () => {
    const body: Record<string, unknown> = { action: 'assign_district', repEmail };
    if (picked.length > 0) body.counties = picked; else if (region) body.region = region;
    const res = await run(body, 'District assigned.', 'assign_district');
    if (res.ok) { setPicked([]); setRegion(''); }
  };
  return (
    <section className="flex flex-col gap-4" data-testid="cg-salespeople">
      <h1 className={TYPE.title}>Salespeople</h1>
      <p className={TYPE.meta}>Give a salesperson a district. Every open store in it becomes theirs, and new stores there go to them. One salesperson per county. Nick manages the team; Gary and Kevin oversee as admins. A salesperson sees their stores once Gary gives them a login.</p>
      {districts.ready ? null : <FieldNote>Districts need migration 0164. Until it is applied, assigning a district does not save.</FieldNote>}
      <div className="flex flex-col gap-3 rounded-card border border-hairline bg-clinical p-4">
        <p className={TYPE.bodyStrong}>New district</p>
        <input data-testid="cg-rep-email" className={input} type="email" aria-label="Salesperson email" placeholder="name@cedargrowthco.com" value={repEmail} onChange={(e) => setRepEmail(e.target.value)} />
        <Select testid="cg-district-region" label="Region" value={region} onChange={(value) => { setRegion(value); setPicked([]); }} options={[['', 'Pick a region'], ...NY_REGIONS.map((r) => [r, r] as const)]} />
        {region ? <p className={TYPE.meta}>Assign the whole region, or tick counties to give only those.</p> : null}
        <ul className="flex flex-wrap gap-2">
          {open.map((row) => (
            <li key={row.county}><label className={TYPE.meta}><input type="checkbox" data-testid={`cg-county-${row.county}`} checked={picked.includes(row.county)} onChange={() => toggle(row.county)} /> {row.county} ({row.stores})</label></li>
          ))}
        </ul>
        <button type="button" data-testid="cg-assign-district" disabled={!repEmail || (!region && picked.length === 0) || flight === 'assign_district'} className={`${btn} ${BTN_PRIMARY}`} onClick={() => void assign()}>{picked.length > 0 ? `Assign ${picked.length} counties` : region ? `Assign ${region}` : 'Assign district'}</button>
      </div>
      <SectionHeader title="Team" />
      {districts.reps.length === 0 ? <p className={TYPE.meta}>No districts yet.</p> : (
        <ul className="flex flex-col gap-2">
          {districts.reps.map((rep) => (
            <li key={rep.email} className="flex flex-col gap-2 rounded-tile border border-hairline bg-clinical p-3">
              <p className={TYPE.bodyStrong}>{rep.email} <span className={TYPE.meta}>{rep.stores} stores</span></p>
              <ul className="flex flex-wrap gap-2">
                {rep.counties.map((county) => (
                  <li key={county}><button type="button" data-testid={`cg-unassign-${county}`} className={`${btn} ${BTN_QUIET}`} onClick={() => void run({ action: 'unassign_district', county }, 'District removed.')}>{county} County, remove</button></li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <p className={TYPE.meta}>{districts.openCounties.length} counties with stores have no salesperson yet.</p>
    </section>
  );
}

function RouteTab({ rows, routes, past, fieldReady, kind, setKind, plan, setPlan, today, onOpen, run, onContact, onSamples, onReload }: { onReload: () => void | Promise<void>; rows: Row[]; routes: Route[]; past: Route[]; fieldReady: boolean; kind: 'day' | 'week' | 'month'; setKind: (k: 'day' | 'week' | 'month') => void; plan: { startFrom: string; stops: number; radius: number; routeOn: string; returnToStart: boolean }; setPlan: (p: typeof plan) => void; today: string; onOpen: (id: string) => void; run: (body: Record<string, unknown>, done: string, id?: string) => Promise<Record<string, unknown>>; onContact: (id: string) => void; onSamples: (id: string) => void }) {
  const flight = useContext(SaveFlight);
  const visible = routes.filter((row) => row.kind === kind || (kind === 'day' && row.kind === 'day'));
  const current = visible.find((row) => row.routeOn === (plan.routeOn || today) && row.status === 'planned') ?? visible.find((row) => row.status === 'planned');
  const links = current ? mapsLinks(current.startFrom, current.stops.map((stop) => { const row = rows.find((item) => item.id === stop.accountId); return { label: row?.displayName ?? 'Stop', address: [row?.street, row?.city].filter(Boolean).join(', ') }; })) : [];
  return (
    <section className="flex flex-col gap-3">
      <h1 className={TYPE.title}>Route builder</h1>
      {fieldReady ? null : <FieldNote>Routes and office days need migration 0157. Until those tables are applied, a planned route cannot be saved.</FieldNote>}
      <div className="flex flex-wrap gap-2">
        {(['day', 'week', 'month'] as const).map((item) => <button key={item} type="button" data-testid={`cg-route-${item}`} aria-pressed={kind === item} className={`${btn} ${kind === item ? BTN_PRIMARY : BTN_QUIET}`} onClick={() => setKind(item)}>{item === 'day' ? 'Day route' : item === 'week' ? 'Week plan' : 'Month plan'}</button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <Select testid="cg-start" label="Start from" value={plan.startFrom} onChange={(startFrom) => setPlan({ ...plan, startFrom })} options={START_POINTS.map((item) => [item.id, item.label])} />
        <Select testid="cg-stops" label="Stops" value={String(plan.stops)} onChange={(stops) => setPlan({ ...plan, stops: Number(stops) })} options={STOP_CHOICES.map((item) => [String(item), String(item)])} />
        <Select testid="cg-radius" label="Within" value={String(plan.radius)} onChange={(radius) => setPlan({ ...plan, radius: Number(radius) })} options={RADIUS_CHOICES.map((item) => [String(item), `${item} miles`])} />
        <input data-testid="cg-route-date" className={input} type="date" aria-label="Route date" value={plan.routeOn || today} onChange={(e) => setPlan({ ...plan, routeOn: e.target.value })} />
        <label className={TYPE.meta}><input data-testid="cg-return" type="checkbox" checked={plan.returnToStart} onChange={(e) => setPlan({ ...plan, returnToStart: e.target.checked })} /> Return to start</label>
        <button type="button" data-testid="cg-plan" className={`${btn} ${BTN_PRIMARY}`} disabled={flight === 'plan_route'} onClick={() => run({ action: 'plan_route', kind, startFrom: plan.startFrom, stops: plan.stops, radius: plan.radius, routeOn: plan.routeOn || today, returnToStart: plan.returnToStart }, 'Route planned', 'plan_route')}>Plan next route</button>
      </div>
      {fieldReady ? <PlanFileDrop endpoint="/api/sales/portal/plan-file" routeOn={plan.routeOn || today} startFrom={plan.startFrom} returnToStart={plan.returnToStart} onDone={() => { setKind('day'); return onReload(); }} /> : null}
      {current ? (
        <div className="flex flex-col gap-2 rounded-card border border-hairline bg-clinical p-4">
          <p className={TYPE.bodyStrong}>{current.label}, {current.miles ?? 0} mi, {current.driveMinutes ?? 0} min, {current.stops.filter((stop) => stop.visited).length} of {current.stops.length} visited</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="cg-optimize" className={`${btn} ${BTN_OUTLINE}`} disabled={flight === 'optimize_route'} onClick={() => run({ action: 'optimize_route', routeId: current.id }, 'Order optimized', 'optimize_route')}>Optimize order</button>
            <button type="button" data-testid="cg-clear-route" className={`${btn} ${BTN_QUIET}`} disabled={flight === 'clear_route'} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'clear' }, 'Route cleared', 'clear_route')}>Clear</button>
            <button type="button" data-testid="cg-finish-route" className={`${btn} ${BTN_OUTLINE}`} disabled={flight === 'finish_route'} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'finish' }, 'Route finished', 'finish_route')}>Finish route</button>
            {links.map((link) => <a key={link.part} data-testid={`cg-maps-${link.part}`} className={`${btn} ${BTN_PRIMARY}`} href={link.href} target="_blank" rel="noreferrer">Open in Google Maps part {link.part}</a>)}
          </div>
          <ol className="flex flex-col gap-2">
            {current.stops.map((stop, index) => {
              const row = rows.find((item) => item.id === stop.accountId);
              return (
                <li key={stop.accountId} className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
                  <span>{index + 1}. {row?.priority ?? ''} {row?.displayName ?? 'Store'}</span>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'move', accountId: stop.accountId, direction: 'up' }, 'Stop moved')}>Up</button>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'move', accountId: stop.accountId, direction: 'down' }, 'Stop moved')}>Down</button>
                  <button type="button" data-testid="cg-visited" className={`${btn} ${stop.visited ? BTN_PRIMARY : BTN_QUIET}`} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'visit', accountId: stop.accountId, visited: !stop.visited }, 'Visit updated')}>{stop.visited ? 'Visited' : 'Mark visited'}</button>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => onContact(stop.accountId)}>+ Contact</button>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => onSamples(stop.accountId)}>Samples</button>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'remove', accountId: stop.accountId }, 'Stop removed')}>Remove</button>
                  {row ? <button type="button" className="underline" onClick={() => onOpen(row.id)}>Open</button> : null}
                </li>
              );
            })}
          </ol>
          <AddStop rows={rows} onAdd={(accountId) => run({ action: 'route_edit', routeId: current.id, op: 'add', accountId }, 'Stop added')} />
        </div>
      ) : <p className={TYPE.meta}>No planned route for this view yet.</p>}
      <section className="flex flex-col gap-2">
        <h2 className={TYPE.title}>Past routes</h2>
        {past.length === 0 ? <p className={TYPE.meta}>No past routes yet.</p> : past.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
            <span className={TYPE.body}>{row.routeOn}, {row.stops.filter((stop) => stop.visited).length} of {row.stops.length} visited, {row.miles ?? 0} mi</span>
            <button type="button" data-testid="cg-reuse" className={`${btn} ${BTN_OUTLINE}`} disabled={flight === `reuse:${row.id}`} onClick={() => run({ action: 'reuse_route', routeId: row.id, routeOn: today }, 'Route reused', `reuse:${row.id}`)}>Reuse</button>
            <button type="button" data-testid="cg-delete" className={`${btn} ${BTN_QUIET}`} disabled={flight === `delete:${row.id}`} onClick={() => run({ action: 'delete_route', routeId: row.id }, 'Route deleted', `delete:${row.id}`)}>Delete</button>
          </div>
        ))}
      </section>
    </section>
  );
}

function AddStop({ rows, onAdd }: { rows: Row[]; onAdd: (id: string) => void }) {
  const [q, setQ] = useState('');
  const matches = rows.filter((row) => row.displayName.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  return (
    <div className="flex flex-col gap-2">
      <h3 className={TYPE.label}>Add stops</h3>
      <input data-testid="cg-add-stop-search" className={input} placeholder="Search a store to add" value={q} onChange={(e) => setQ(e.target.value)} />
      {matches.map((row) => <button key={row.id} type="button" data-testid="cg-add-stop" className={`${btn} ${BTN_QUIET}`} onClick={() => onAdd(row.id)}>Add {row.displayName}</button>)}
    </div>
  );
}

function Samples({ data, rows, fieldReady, onOpen }: { data: Bundle; rows: Row[]; fieldReady: boolean; onOpen: (id: string) => void }) {
  const summary = data.samples;
  const drops = data.drops ?? [];
  return (
    <section className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Units dropped this month" value={summary?.units ?? 0} />
        <Kpi label="Awaiting feedback" value={summary?.awaiting ?? 0} />
        <Kpi label="Stores sampled" value={summary?.stores ?? 0} />
        <Kpi label="Sample drops" value={summary?.drops ?? 0} />
      </div>
      {fieldReady ? null : <FieldNote>Sample drops need migration 0157. Until those tables are applied, drops cannot be logged.</FieldNote>}
      {drops.length === 0 ? <EmptyState icon={Check}>{fieldReady ? 'No drops yet.' : 'No sample drops until migration 0157 is applied.'}</EmptyState> : <ul>{drops.map((drop) => { const store = rows.find((row) => row.id === drop.accountId); return <li key={drop.id}><button type="button" className="text-left" onClick={() => store && onOpen(store.id)}>{drop.droppedOn} {store?.displayName ?? 'Store'}, {drop.givenTo}, {drop.lines.map((line) => `${line.units} ${line.product}`).join(', ')}</button></li>; })}</ul>}
    </section>
  );
}

function UpdateSearch({ rows, onPick }: { rows: Row[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const matches = rows.filter((row) => row.displayName.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12);
  return <div className="flex flex-col gap-2"><input data-testid="cg-update-search" className={input} placeholder="Start typing a store name" value={q} onChange={(e) => setQ(e.target.value)} />{matches.map((row) => <button key={row.id} type="button" data-testid="cg-update-pick" className={`${btn} ${BTN_QUIET}`} onClick={() => onPick(row.id)}>{row.displayName}<Chip tone={stageTone(row.stage)}>{row.stageLabel}</Chip></button>)}</div>;
}

function Quick({ row, onSave }: { row: Row | null; onSave: (body: Record<string, unknown>) => void }) {
  const flight = useContext(SaveFlight);
  const [channel, setChannel] = useState('visit');
  const [outcome, setOutcome] = useState('');
  const [note, setNote] = useState('');
  const [stage, setStage] = useState('');
  const [follow, setFollow] = useState('');
  if (!row) return <p>Store not found.</p>;
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSave({ channel, outcome, note, accountStage: stage || null, followUpOn: follow || null }); }}>
      <div className="flex flex-wrap gap-2">{UPDATE_CHANNELS.map((item) => <button key={item} type="button" data-testid={`cg-channel-${item}`} aria-pressed={channel === item} className={`${btn} ${channel === item ? BTN_PRIMARY : BTN_QUIET}`} onClick={() => setChannel(item)}>{CHANNEL_LABEL[item]}</button>)}</div>
      <div className="flex flex-wrap gap-2">{UPDATE_OUTCOMES.map((item) => <button key={item.key} type="button" data-testid={`cg-outcome-${item.key}`} aria-pressed={outcome === item.key} className={`${btn} ${outcome === item.key ? BTN_PRIMARY : BTN_QUIET}`} onClick={() => setOutcome(item.key)}>{item.label}</button>)}</div>
      <div className="flex flex-wrap gap-2">{['Good conversation', 'Left a voicemail', 'Sent info by email', 'Check back next week'].map((item) => <button key={item} type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => setNote(note ? `${note}. ${item}` : item)}>{item}</button>)}</div>
      <textarea data-testid="cg-quick-note" className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notes" />
      <Select testid="cg-quick-stage" label="Stage" value={stage} onChange={setStage} options={[['', 'Stage from outcome'], ...ACCOUNT_STAGES.map((item) => [item, ACCOUNT_STAGE_LABEL[item]] as [string, string])]} />
      <Select testid="cg-quick-follow" label="Follow up" value={follow} onChange={setFollow} options={[['', 'Outcome default'], ['3', 'Use the date field']]} />
      <input data-testid="cg-quick-date" className={input} type="date" aria-label="Follow-up date" value={follow.length === 10 ? follow : ''} onChange={(e) => setFollow(e.target.value)} />
      <button type="submit" data-testid="cg-quick-save" className={`${btn} ${BTN_PRIMARY}`} disabled={!outcome || flight === 'quick_update'}>Save update</button>
    </form>
  );
}

function ContactForm({ rows, accountId, initial, onSave }: { rows: Row[]; accountId: string | null; initial?: Contact; onSave: (body: Record<string, unknown>) => void }) {
  const flight = useContext(SaveFlight);
  const [form, setForm] = useState(initial
    ? { accountId: initial.accountId ?? '', name: initial.name, title: initial.title ?? '', phone: initial.phone ?? '', email: initial.email ?? '', notes: initial.notes ?? '', isBuyer: initial.isBuyer === true }
    : { accountId: accountId ?? '', name: '', title: 'Buyer', phone: '', email: '', notes: '', isBuyer: true });
  const [find, setFind] = useState('');
  const options = storeOptions(rows, find, form.accountId);
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, accountId: form.accountId || null }); }}>
      <input data-testid="cg-contact-store-find" className={input} type="search" aria-label="Find a store" placeholder="Find a store by name, city or license" value={find} onChange={(e) => setFind(e.target.value)} />
      <Select testid="cg-contact-store" label="Store" value={form.accountId} onChange={(accountId) => setForm({ ...form, accountId })} options={[['', 'No store yet'], ...options]} />
      {rows.length > STORE_CHOICES_MAX && !find.trim() ? <p className={TYPE.meta}>Showing the first {STORE_CHOICES_MAX} of {rows.length} stores. Type above to find the one you want.</p> : null}
      <input data-testid="cg-contact-name" className={input} placeholder="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input className={input} placeholder="Role" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <input className={input} placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <input className={input} placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <label className={TYPE.meta}><input type="checkbox" checked={form.isBuyer} onChange={(e) => setForm({ ...form, isBuyer: e.target.checked })} /> This contact is the buyer</label>
      <textarea className={input} placeholder="Note" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      <button type="submit" data-testid="cg-contact-save" className={`${btn} ${BTN_PRIMARY}`} disabled={flight === 'add_contact' || flight === 'edit_contact'}>Save contact</button>
    </form>
  );
}

const STORE_CHOICES_MAX = 200;

// Store choices for the contact form: filtered by the search box, capped so a
// manager's full list stays quick, and always keeping the store already picked.
function storeOptions(rows: Row[], find: string, picked: string): [string, string][] {
  const q = find.trim().toLowerCase();
  const match = (row: Row) => !q || [row.displayName, row.city, row.licenseRef, row.licenseName].some((v) => (v ?? '').toLowerCase().includes(q));
  const list = rows.filter(match).slice(0, STORE_CHOICES_MAX);
  const current = picked ? rows.find((row) => row.id === picked) : undefined;
  if (current && !list.includes(current)) list.unshift(current);
  return list.map((row) => [row.id, row.city ? `${row.displayName}, ${row.city}` : row.displayName]);
}

function AddStore({ canPriority, onSave }: { canPriority: boolean; onSave: (body: Record<string, unknown>) => void }) {
  const flight = useContext(SaveFlight);
  const [form, setForm] = useState({ displayName: '', city: '', county: 'Erie', street: '', postalCode: '', wave: '1', priority: 'B' });
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, wave: Number(form.wave), county: form.county }); }}>
      <input data-testid="cg-store-name" className={input} required placeholder="Store name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
      <input className={input} placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
      <input className={input} placeholder="County" value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} />
      <input className={input} placeholder="Address" value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} />
      <input className={input} placeholder="ZIP" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
      {canPriority ? <Select testid="cg-new-priority" label="Priority" value={form.priority} onChange={(priority) => setForm({ ...form, priority })} options={[['A', 'A'], ['B', 'B'], ['C', 'C']]} /> : <p className={TYPE.meta}>Wave and priority are set by the sales manager.</p>}
      <button type="submit" data-testid="cg-add-store-save" className={`${btn} ${BTN_PRIMARY}`} disabled={flight === 'add_store'}>Add store</button>
    </form>
  );
}

function StorePanel({ row, rows, market, linked, today, allContacts, lastActivity, canPriority, terms, discount, wholesale, fieldReady, drops, contacts, onSave, onContact, onSamples, onActivity, onRoute }: { terms?: string | null; discount?: string; wholesale?: string; row: Row; rows: Row[]; market: MarketSeries | null; linked: Set<string>; today: string; allContacts: Contact[]; lastActivity: { happenedOn: string; kind: string; summary: string } | null; canPriority: boolean; fieldReady: boolean; drops: Drop[]; contacts: Contact[]; onSave: (body: Record<string, unknown>) => void; onContact: () => void; onSamples: () => void; onActivity: () => void; onRoute: () => void }) {
  const flight = useContext(SaveFlight);
  const [form, setForm] = useState({ accountStage: row.stage ?? 'target', priority: row.priority ?? '', wave: row.wave ? String(row.wave) : '', followUpOn: row.followUpOn ?? '', openingPackage: row.openingPackage ?? '', nextStep: row.nextStep, buyerName: row.buyerName ?? '', storePhone: row.storePhone ?? '', storeEmail: row.storeEmail ?? '', notes: row.notes, website: row.website ?? '', paymentTerms: terms ?? '', discountPercent: discount ?? '', wholesalePrice: wholesale ?? '' });
  return (
    <div className="flex flex-col gap-3">
      <p className={TYPE.meta}>{row.wave ? `Wave ${row.wave}` : 'No wave'}{row.licenseName ? `, Licensed as ${row.licenseName}` : ''}</p>
      <p className={TYPE.body}>{[row.street, row.city, row.postalCode, row.region].filter(Boolean).join(', ')}</p>
      {fieldReady ? <div className="flex flex-col gap-1">{storePhoneLink(row.storePhone, 'panel')}{storeSiteLink(row.website, 'panel')}</div> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${btn} ${BTN_OUTLINE}`} onClick={onContact}>+ Contact</button>
        <button type="button" data-testid="cg-panel-route" className={`${btn} ${BTN_OUTLINE}`} onClick={onRoute}>+ Route</button>
        <button type="button" data-testid="cg-drop-open" className={`${btn} ${BTN_OUTLINE}`} onClick={onSamples}>Drop samples</button>
        <button type="button" data-testid="cg-activity-open" className={`${btn} ${BTN_OUTLINE}`} onClick={onActivity}>Log activity</button>
      </div>
      <StoreInsights row={row} rows={rows} market={market} contacts={allContacts} linked={linked} today={today} lastActivity={lastActivity} priceLine={PITCH_PRICE_NOTE} />
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); const { storePhone, website, paymentTerms, discountPercent, wholesalePrice, wave, priority, ...rest } = form; onSave({ ...rest, ...(canPriority ? { wave: wave ? Number(wave) : null, priority: priority || null } : {}), ...(canPriority && typeof terms === 'string' ? { paymentTerms, discountPercent, wholesalePrice } : {}), openingPackage: form.openingPackage || null, ...(fieldReady ? { storePhone, website } : {}) }); }}>
        <Select testid="cg-stage" label="Stage" value={form.accountStage} onChange={(accountStage) => setForm({ ...form, accountStage })} options={ACCOUNT_STAGES.map((item) => [item, ACCOUNT_STAGE_LABEL[item]])} />
        <Select testid="cg-priority" label="Priority" value={form.priority} onChange={(priority) => setForm({ ...form, priority })} options={[['', 'Not set'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['verify_open', 'Verify open']]} />
        {!canPriority ? <p className={TYPE.meta}>Only the sales manager or an admin sets wave and priority. Other fields still save.</p> : null}
        {typeof terms === 'string' ? (canPriority ? <>
          <Select testid="cg-terms" label="Payment terms" value={form.paymentTerms} onChange={(paymentTerms) => setForm({ ...form, paymentTerms })} options={[['', 'Not set'], ...PAYMENT_TERMS.map((item) => [item, PAYMENT_TERMS_LABEL[item]] as [string, string])]} />
          <input data-testid="cg-discount" className={input} inputMode="decimal" aria-label="Discount percent" placeholder="Discount %" value={form.discountPercent} onChange={(e) => setForm({ ...form, discountPercent: e.target.value })} />
          <input data-testid="cg-wholesale" className={input} inputMode="decimal" aria-label="Wholesale price" placeholder="Wholesale price ($)" value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} />
        </> : <>
          <p data-testid="cg-terms-read" className={TYPE.meta}>Payment terms: {form.paymentTerms ? PAYMENT_TERMS_LABEL[form.paymentTerms as keyof typeof PAYMENT_TERMS_LABEL] ?? 'Not set' : 'Not set'}</p>
          <p data-testid="cg-discount-read" className={TYPE.meta}>Discount: {form.discountPercent ? `${form.discountPercent}%` : 'Not set'}</p>
          <p data-testid="cg-wholesale-read" className={TYPE.meta}>Wholesale price: {form.wholesalePrice ? `$${form.wholesalePrice}` : 'Not set'}</p>
        </>) : null}
        <input data-testid="cg-follow" className={input} type="date" aria-label="Follow-up" value={form.followUpOn} onChange={(e) => setForm({ ...form, followUpOn: e.target.value })} />
        <Select testid="cg-package" label="Opening package" value={form.openingPackage} onChange={(openingPackage) => setForm({ ...form, openingPackage })} options={[['', 'None yet'], ...OPENING_PACKAGES.map((item) => [item.id, item.label] as [string, string])]} />
        <input data-testid="cg-next" className={input} aria-label="Next step" value={form.nextStep} onChange={(e) => setForm({ ...form, nextStep: e.target.value })} />
        <input data-testid="cg-buyer" className={input} aria-label="Buyer" value={form.buyerName} onChange={(e) => setForm({ ...form, buyerName: e.target.value })} />
        {fieldReady ? <input data-testid="cg-phone" className={input} aria-label="Phone" value={form.storePhone} onChange={(e) => setForm({ ...form, storePhone: e.target.value })} /> : null}
        <input className={input} aria-label="Store email" value={form.storeEmail} onChange={(e) => setForm({ ...form, storeEmail: e.target.value })} />
        {fieldReady ? <input data-testid="cg-website" className={input} aria-label="Website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /> : null}
        <textarea data-testid="cg-notes" className={input} aria-label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <button type="submit" data-testid="cg-panel-save" className={`${btn} ${BTN_PRIMARY}`} disabled={flight === 'save_account'}>Save</button>
      </form>
      <p className={TYPE.meta}>Samples: {drops.length}. Contacts: {contacts.map((item) => item.name).join(', ') || 'none'}.</p>
      <p className={TYPE.meta}>Package on file: {packageLabel(row.openingPackage)}</p>
    </div>
  );
}

function SampleForm({ onSave }: { onSave: (body: Record<string, unknown>) => void }) {
  const flight = useContext(SaveFlight);
  const [givenTo, setGivenTo] = useState('');
  const [notes, setNotes] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [follow, setFollow] = useState(true);
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ givenTo, notes, followUp: follow, lines: SAMPLE_PRODUCTS.map((item) => ({ product: item.id, units: counts[item.id] ?? 0 })) }); }}>
      <input data-testid="cg-sample-who" className={input} required placeholder="Given to" value={givenTo} onChange={(e) => setGivenTo(e.target.value)} />
      {SAMPLE_PRODUCTS.map((item) => <label key={item.id} className={TYPE.body}>{item.label}<input data-testid={`cg-sample-${item.id}`} className={input} type="number" min={0} value={counts[item.id] ?? 0} onChange={(e) => setCounts({ ...counts, [item.id]: Number(e.target.value) })} /></label>)}
      <textarea className={input} placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <label className={TYPE.meta}><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Set a follow-up 8 days out</label>
      <button type="submit" data-testid="cg-drop-save" className={`${btn} ${BTN_PRIMARY}`} disabled={flight === 'drop_samples'}>Log sample drop</button>
    </form>
  );
}

function ActivityForm({ onSave }: { onSave: (body: Record<string, unknown>) => void }) {
  const flight = useContext(SaveFlight);
  const [kind, setKind] = useState('call');
  const [summary, setSummary] = useState('');
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ kind, summary }); }}>
      <Select testid="cg-activity-kind" label="Type" value={kind} onChange={setKind} options={[['call', 'Call'], ['visit', 'Visit'], ['email', 'Email'], ['sample', 'Sample drop'], ['order', 'Order'], ['note', 'Note']]} />
      <textarea data-testid="cg-activity-text" className={input} required placeholder="What happened" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <button type="submit" data-testid="cg-activity-save" className={`${btn} ${BTN_PRIMARY}`} disabled={flight === 'log_activity'}>Log it</button>
    </form>
  );
}

function Pitch({ rows, route }: { rows: Row[]; route: Route | null }) {
  const stops = route?.stops.map((stop) => rows.find((row) => row.id === stop.accountId)).filter((row): row is Row => !!row) ?? [];
  if (stops.length === 0) return <p className={TYPE.body}>No route is loaded. Plan a route, then open the pitch sheet. {PITCH_PRICE_NOTE}</p>;
  return <div className="flex flex-col gap-4">{stops.map((row) => <section key={row.id}><h3 className={TYPE.title}>{row.displayName}</h3><p className={TYPE.body}>Who to see: {row.buyerName ?? 'No buyer on file.'}</p><p className={TYPE.body}>{row.why}</p><p className={TYPE.meta}>{PITCH_PRICE_NOTE}</p><p className={TYPE.body}>Ask: {row.nextStep}</p></section>)}</div>;
}

function Select({ testid, label, value, onChange, options }: { testid: string; label: string; value: string; onChange: (value: string) => void; options: readonly (readonly [string, string])[] }) {
  return <select data-testid={testid} aria-label={label} className={input} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([id, text]) => <option key={id || 'any'} value={id}>{text}</option>)}</select>;
}
