'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { BTN_GHOST, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, MODERN_LOOK, TYPE } from './look';
import { Chip, EmptyState, SectionHeader, SkeletonBlock, priorityTone, stageTone } from './ui';
import { ACCOUNT_STAGE_LABEL, ACCOUNT_STAGES, CHANNEL_LABEL, UPDATE_CHANNELS, UPDATE_OUTCOMES } from '@/lib/sales/stages';
import { NY_REGIONS } from '@/lib/crm/nyRegions';
import { SAMPLE_PRODUCTS, OPENING_PACKAGES, PAGE_SIZE, START_POINTS, STOP_CHOICES, RADIUS_CHOICES, filterAccounts, priorityRows, vapeSummary, mapsLinks, packageLabel, type PortalTab } from '@/lib/sales/portalModel';
import { formatThousands } from '@/lib/sales/money';
import { PITCH_PRICE_NOTE } from '@/lib/sales/pitch';

type Row = {
  id: string; displayName: string; city: string | null; county: string | null; region: string; street: string | null; postalCode: string | null;
  licenseRef: string | null; licenseName: string | null; stage: string | null; stageLabel: string; nextStep: string; followUpOn: string | null;
  wave: number | null; priority: string | null; lastTouchAt: string | null; notes: string; website: string | null; openingPackage: string | null;
  packageLabel: string; buyerName: string | null; storePhone: string | null; storeEmail: string | null; isChain: boolean; tier: number | null;
  why: string; rosinK: number | null; vapeK: number | null; totalK: number | null; trend: string; trendPct: number | null;
};
type Contact = { id: string; accountId: string | null; name: string; title: string | null; email: string | null; phone: string | null };
type Drop = { id: string; accountId: string; droppedOn: string; givenTo: string; lines: { product: string; units: number }[]; notes: string; followUpOn: string | null };
type Stop = { accountId: string; visited: boolean };
type Route = { id: string; kind: string; routeOn: string; label: string; startFrom: string; miles: number | null; driveMinutes: number | null; status: string; stops: Stop[]; radiusMiles: number };
type Bundle = {
  ok: boolean; reason?: string; fieldReady?: boolean; fieldReason?: string | null; canSetPriority?: boolean; today?: string; stats?: { followUps: number; stale: number; aUntouched: number; ordering: number; attention: Row[]; targets: Row[] };
  rows?: Row[]; pipeline?: { stage: string; label: string; count: number; cards: Row[]; more: number }[]; tiers?: Record<string, { count: number; rosinK: number }>;
  contacts?: Contact[]; drops?: Drop[]; samples?: { units: number; drops: number; awaiting: number; stores: number };
  routes?: Route[]; todayRoute?: Route | null; pastRoutes?: Route[]; officeToday?: boolean; activity?: { id: string; summary: string; happenedOn: string; kind: string; accountId: string | null }[];
  vapeAll?: { gaps: string[] };
};

const btn = MODERN_LOOK.btn;
const input = MODERN_LOOK.input;
const TABS: { id: PortalTab; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'pipeline', label: 'Pipeline' }, { id: 'accounts', label: 'Accounts' }, { id: 'contacts', label: 'Contacts' },
  { id: 'priority', label: 'Priority' }, { id: 'route', label: 'Route' }, { id: 'samples', label: 'Samples' }, { id: 'data', label: 'Vape data' },
];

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
  const [drawer, setDrawer] = useState<null | 'update' | 'contact' | 'store' | 'add' | 'samples' | 'activity' | 'pitch' | 'quick'>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [quickId, setQuickId] = useState<string | null>(null);
  const [page, setPage] = useState(PAGE_SIZE);
  const [priorityPage, setPriorityPage] = useState(PAGE_SIZE);
  const [contactPage, setContactPage] = useState(PAGE_SIZE);
  const [filters, setFilters] = useState({ q: '', priority: '', wave: '', region: '', stage: '', website: '', sort: 'priority' });
  const [tier, setTier] = useState<number | null>(null);
  const [priorityFilters, setPriorityFilters] = useState({ wave: '', region: '', chains: 'independents', ordering: 'not_yet' });
  const [contactFilter, setContactFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [region, setRegion] = useState('all');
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

  async function run(body: Record<string, unknown>, done: string) {
    setStatus('Saving');
    const res = await post(body);
    if (!res.ok && res.persisted !== true) {
      setStatus(String(res.reason ?? 'Not saved'));
      return res;
    }
    const extra = typeof res.priorityReason === 'string' ? ` ${res.priorityReason}` : typeof res.message === 'string' ? ` ${res.message}` : '';
    setStatus(`${done}${extra}`.trim());
    await load();
    return res;
  }

  if (!data) return <SkeletonBlock label="Loading your accounts." />;
  if (!data.ok) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 border border-hairline bg-clinical p-3 md:flex-row md:items-center md:justify-between">
          <nav aria-label="Sales portal" className="flex flex-wrap gap-1">
            {TABS.map((item) => (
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

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 border border-hairline bg-clinical p-3 md:flex-row md:items-center md:justify-between">
        <nav aria-label="Sales portal" className="flex flex-wrap gap-1">
          {TABS.map((item) => (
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
      {tab === 'today' ? <Today data={data} rows={rows} fieldReady={fieldReady} onOpen={openStore} onPitch={() => setDrawer('pitch')} onOffice={(on) => run({ action: 'office_day', on }, on ? 'Office day saved' : 'Route restored')} onStart={() => { choose('route'); }} /> : null}
      {tab === 'pipeline' ? <Pipeline columns={data.pipeline ?? []} onOpen={openStore} /> : null}
      {tab === 'accounts' ? <Accounts rows={rows} fieldReady={fieldReady} filters={filters} setFilters={setFilters} page={page} setPage={setPage} onOpen={openStore} onAdd={() => setDrawer('add')} /> : null}
      {tab === 'contacts' ? <Contacts rows={rows} contacts={data.contacts ?? []} fieldReady={fieldReady} filter={contactFilter} setFilter={setContactFilter} page={contactPage} setPage={setContactPage} onOpen={openStore} onAdd={() => setDrawer('contact')} /> : null}
      {tab === 'priority' ? <Priority rows={rows} tiers={data.tiers ?? {}} tier={tier} setTier={setTier} filters={priorityFilters} setFilters={setPriorityFilters} page={priorityPage} setPage={setPriorityPage} onOpen={openStore} /> : null}
      {tab === 'route' ? <RouteTab rows={rows} routes={data.routes ?? []} past={data.pastRoutes ?? []} fieldReady={fieldReady} kind={routeKind} setKind={setRouteKind} plan={plan} setPlan={setPlan} today={data.today ?? ''} onOpen={openStore} run={run} onContact={(id) => { setStoreId(id); setDrawer('contact'); }} onSamples={(id) => { setStoreId(id); setDrawer('samples'); }} /> : null}
      {tab === 'samples' ? <Samples data={data} rows={rows} fieldReady={fieldReady} onOpen={openStore} /> : null}
      {tab === 'data' ? <Vape rows={rows} region={region} setRegion={setRegion} gaps={data.vapeAll?.gaps ?? []} onOpen={openStore} /> : null}

      {drawer === 'update' ? <Drawer title="Update a store" onClose={() => setDrawer(null)}><UpdateSearch rows={rows} onPick={(id) => { setQuickId(id); setDrawer('quick'); }} /></Drawer> : null}
      {drawer === 'quick' && quickId ? <Drawer title="Quick update" onClose={() => setDrawer(null)}><Quick row={rows.find((item) => item.id === quickId) ?? null} onSave={async (body) => { const res = await run({ action: 'quick_update', accountId: quickId, ...body }, 'Update saved'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'contact' ? <Drawer title="Add a contact" onClose={() => setDrawer(null)}><ContactForm rows={rows} accountId={storeId} onSave={async (body) => { const res = await run({ action: 'add_contact', ...body }, 'Contact saved'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'add' ? <Drawer title="Add a store" onClose={() => setDrawer(null)}><AddStore canPriority={!!data.canSetPriority} onSave={async (body) => { const res = await run({ action: 'add_store', ...body }, 'Store added'); if (res.ok) setDrawer(null); }} /></Drawer> : null}
      {drawer === 'pitch' ? <Drawer title="Pitch sheet" onClose={() => setDrawer(null)}><Pitch rows={rows} route={data.todayRoute ?? null} /></Drawer> : null}
      {drawer === 'store' && store ? <Drawer title={store.displayName} onClose={() => setDrawer(null)} wide><StorePanel row={store} canPriority={!!data.canSetPriority} fieldReady={fieldReady} drops={(data.drops ?? []).filter((item) => item.accountId === store.id)} contacts={(data.contacts ?? []).filter((item) => item.accountId === store.id)} onSave={(body) => run({ action: 'save_account', accountId: store.id, ...body }, 'Account saved')} onContact={() => setDrawer('contact')} onSamples={() => setDrawer('samples')} onActivity={() => setDrawer('activity')} onRoute={() => { setDrawer(null); choose('route'); }} /></Drawer> : null}
      {drawer === 'samples' && storeId ? <Drawer title="Drop samples" onClose={() => setDrawer('store')}><SampleForm onSave={async (body) => { const res = await run({ action: 'drop_samples', accountId: storeId, ...body }, 'Samples logged'); if (res.ok) setDrawer('store'); }} /></Drawer> : null}
      {drawer === 'activity' && storeId ? <Drawer title="Log activity" onClose={() => setDrawer('store')}><ActivityForm onSave={async (body) => { const res = await run({ action: 'log_activity', accountId: storeId, touch: true, ...body }, 'Activity logged'); if (res.ok) setDrawer('store'); }} /></Drawer> : null}
    </div>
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

function Today({ data, rows, fieldReady, onOpen, onPitch, onOffice, onStart }: { data: Bundle; rows: Row[]; fieldReady: boolean; onOpen: (id: string) => void; onPitch: () => void; onOffice: (on: boolean) => void; onStart: () => void }) {
  const stats = data.stats;
  const route = data.todayRoute;
  const listed = routeStops(data, rows);
  const title = data.officeToday ? 'Office day' : route ? `${route.stops.length} stops planned` : 'No route planned';
  const cardTitle = data.officeToday ? 'No route today: calls to make' : route ? 'Today route' : 'From your plan';
  return (
    <section className="flex flex-col gap-4">
      <h1 className={TYPE.title}>{title}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Follow-ups due" value={stats?.followUps ?? 0} />
        <Kpi label="Deals going stale" value={stats?.stale ?? 0} />
        <Kpi label="A stores not contacted" value={stats?.aUntouched ?? 0} />
        <Kpi label="Stores ordering" value={stats?.ordering ?? 0} />
      </div>
      {fieldReady ? null : <FieldNote>Saved routes and office days need migration 0157. Follow-ups and priority below still come from your accounts.</FieldNote>}
      <section className="flex flex-col gap-2 border border-hairline bg-clinical p-4">
        <h2 className={TYPE.title}>{cardTitle}</h2>
        {route && !data.officeToday ? <p className={TYPE.meta}>{route.startFrom}, {route.miles ?? 0} mi, {route.driveMinutes ?? 0} min drive, {route.stops.length} stops</p> : <p className={TYPE.body}>{data.officeToday ? 'Follow-ups and open deals you can move by phone.' : 'Plan a route when you are ready to be on the road.'}</p>}
        <ul className="flex flex-col gap-1">
          {listed.map((row) => (
            <li key={row.id}><button type="button" className="text-left text-body-s text-primary underline" onClick={() => onOpen(row.id)}>{row.displayName}{row.city ? `, ${row.city}` : ''}</button></li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" data-testid="cg-pitch" className={`${btn} ${BTN_OUTLINE}`} onClick={onPitch}>Pitch sheet</button>
          {data.officeToday ? <button type="button" data-testid="cg-route-after" className={`${btn} ${BTN_PRIMARY}`} onClick={() => onOffice(false)}>Route after all</button> : <button type="button" data-testid="cg-start-route" className={`${btn} ${BTN_PRIMARY}`} onClick={onStart}>{route ? 'Edit route' : 'Start today route'}</button>}
          {!data.officeToday ? <button type="button" data-testid="cg-not-routing" className={`${btn} ${BTN_GHOST}`} onClick={() => onOffice(true)}>Not routing today</button> : null}
        </div>
      </section>
      <section>
        <h2 className={TYPE.title}>Needs attention</h2>
        <NameList rows={stats?.attention ?? []} onOpen={onOpen} />
      </section>
      <section>
        <h2 className={TYPE.title}>Worth knowing</h2>
        <p className={TYPE.body}>{(data.vapeAll?.gaps ?? []).join(' ')}</p>
      </section>
      <section>
        <h2 className={TYPE.title}>Top targets</h2>
        <NameList rows={stats?.targets ?? []} onOpen={onOpen} />
        <a className={`${btn} ${BTN_GHOST}`} href="#priority">See all priority accounts</a>
      </section>
      <ActivityList items={data.activity ?? []} />
    </section>
  );
}

function ActivityList({ items }: { items: { id: string; summary: string; happenedOn: string; kind: string }[] }) {
  if (items.length === 0) return <p className={TYPE.meta}>No activity logged yet.</p>;
  return (
    <section>
      <h2 className={TYPE.title}>Recent activity</h2>
      <ul>
        {items.map((item) => <li key={item.id} className={TYPE.body}>{item.happenedOn} {item.kind}: {item.summary}</li>)}
      </ul>
    </section>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return <div className="border border-hairline bg-clinical p-3"><p className={TYPE.figure}>{value}</p><p className={TYPE.meta}>{label}</p></div>;
}
function NameList({ rows, onOpen }: { rows: Row[]; onOpen: (id: string) => void }) {
  if (rows.length === 0) return <p className={TYPE.meta}>None yet.</p>;
  return <ul className="flex flex-col gap-1">{rows.map((row) => <li key={row.id}><button type="button" className="text-left text-body-s underline" onClick={() => onOpen(row.id)}>{row.priority ? `${row.priority} ` : ''}{row.displayName}{row.city ? `, ${row.city}` : ''} {row.rosinK !== null ? formatThousands(row.rosinK) : ''}</button></li>)}</ul>;
}

function Pipeline({ columns, onOpen }: { columns: { stage: string; label: string; count: number; cards: Row[]; more: number }[]; onOpen: (id: string) => void }) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {columns.map((column) => (
        <section key={column.stage} className="flex w-64 shrink-0 flex-col gap-2 border border-hairline bg-bone p-3">
          <h2 className={TYPE.label}>{column.label}, {column.count}</h2>
          {column.cards.map((card) => <button key={card.id} type="button" data-testid={`cg-card-${card.id}`} className="border border-hairline bg-clinical p-2 text-left" onClick={() => onOpen(card.id)}><Chip tone={priorityTone(card.priority)}>{card.priority === 'verify_open' ? 'Verify open' : card.priority ?? 'No priority'}</Chip><span className="mt-1 block text-body-s">{card.displayName}</span><span className={TYPE.meta}>{card.city}</span></button>)}
          {column.more > 0 ? <p className={TYPE.meta}>+{column.more} more in Accounts</p> : null}
        </section>
      ))}
    </div>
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
        <Select testid="cg-sort" label="Sort" value={filters.sort} onChange={(sort) => setFilters({ ...filters, sort })} options={[['priority', 'Priority'], ['rosin', 'Rosin vapes'], ['vape', 'Vape sales'], ['total', 'Total store sales'], ['name', 'Name']]} />
      </div>
      <p className={TYPE.meta}>{shown.length} stores</p>
      {fieldReady ? null : <FieldNote>Phone, website, opening package and buyer fields need migration 0157. Stage, priority, notes and follow-up still save.</FieldNote>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-caption">
          <thead><tr>{['Priority', 'Store', 'City', 'Stage', 'Next step', 'Rosin vapes', 'All vapes', 'Follow-up', 'Package', ...(fieldReady ? ['Phone', 'Website'] : [])].map((h) => <th key={h} className="border-b border-hairline p-2">{h}</th>)}</tr></thead>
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

function Contacts({ rows, contacts, fieldReady, filter, setFilter, page, setPage, onOpen, onAdd }: { rows: Row[]; contacts: Contact[]; fieldReady: boolean; filter: 'all' | 'linked' | 'unlinked'; setFilter: (f: 'all' | 'linked' | 'unlinked') => void; page: number; setPage: (n: number) => void; onOpen: (id: string) => void; onAdd: () => void }) {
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
          return <li key={row.id}><button type="button" className="text-left" onClick={() => store && onOpen(store.id)}><span className="block text-body-s">{row.name}{row.title ? `, ${row.title}` : ''}</span><span className={row.accountId ? TYPE.meta : 'text-fail'}>{store ? store.displayName : 'Unlinked'}</span></button></li>;
        })}
      </ul>
      {page < list.length ? <button type="button" data-testid="cg-contacts-more" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setPage(page + PAGE_SIZE)}>Show more</button> : null}
    </section>
  );
}

function Priority({ rows, tiers, tier, setTier, filters, setFilters, page, setPage, onOpen }: { rows: Row[]; tiers: Record<string, { count: number; rosinK: number }>; tier: number | null; setTier: (n: number | null) => void; filters: { wave: string; region: string; chains: string; ordering: string }; setFilters: (f: typeof filters) => void; page: number; setPage: (n: number) => void; onOpen: (id: string) => void }) {
  const list = priorityRows(rows as never, { wave: filters.wave ? Number(filters.wave) : null, region: filters.region || null, chains: filters.chains === 'all' ? 'all' : 'independents', ordering: filters.ordering === 'any' ? 'any' : 'not_yet', tier: tier as 1 | 2 | 3 | 4 | null });
  return (
    <section className="flex flex-col gap-3">
      <h1 className={TYPE.title}>Priority accounts</h1>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {([1, 2, 3, 4] as const).map((item) => (
          <button key={item} type="button" data-testid={`cg-tier-${item}`} aria-pressed={tier === item} className={`border p-3 text-left ${tier === item ? 'border-ink bg-bone' : 'border-hairline bg-clinical'}`} onClick={() => setTier(tier === item ? null : item)}>
            <span className={TYPE.figureS}>{tiers[String(item)]?.count ?? 0}</span>
            <span className={`block ${TYPE.meta}`}>Tier {item}, {formatThousands(tiers[String(item)]?.rosinK ?? 0)} rosin</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Select testid="cg-priority-wave" label="Wave" value={filters.wave} onChange={(wave) => setFilters({ ...filters, wave })} options={[['', 'Any wave'], ['1', 'Wave 1'], ['2', 'Wave 2'], ['3', 'Wave 3']]} />
        <Select testid="cg-priority-region" label="Region" value={filters.region} onChange={(region) => setFilters({ ...filters, region })} options={[['', 'Any region'], ...NY_REGIONS.map((item) => [item, item] as [string, string])]} />
        <Select testid="cg-priority-chains" label="Chains" value={filters.chains} onChange={(chains) => setFilters({ ...filters, chains })} options={[['independents', 'Independents only'], ['all', 'Include chains']]} />
        <Select testid="cg-priority-ordering" label="Ordering" value={filters.ordering} onChange={(ordering) => setFilters({ ...filters, ordering })} options={[['not_yet', 'Not yet ordering'], ['any', 'Any stage']]} />
      </div>
      <p className={TYPE.meta}>{list.length} stores. Tiers use the published Hoodie file. CRM priority is the launch plan.</p>
      <ul>{list.slice(0, page).map((row, index) => <li key={row.id}><button type="button" className="text-left text-body-s" onClick={() => onOpen(row.id)}>{index + 1}. Tier {row.tier} {row.displayName} {row.city} {formatThousands(row.rosinK)} rosin, {formatThousands(row.vapeK)} vapes {row.trendPct !== null ? `${row.trendPct}%` : ''}</button></li>)}</ul>
      {page < list.length ? <button type="button" data-testid="cg-priority-more" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setPage(page + PAGE_SIZE)}>Show more</button> : null}
    </section>
  );
}

function RouteTab({ rows, routes, past, fieldReady, kind, setKind, plan, setPlan, today, onOpen, run, onContact, onSamples }: { rows: Row[]; routes: Route[]; past: Route[]; fieldReady: boolean; kind: 'day' | 'week' | 'month'; setKind: (k: 'day' | 'week' | 'month') => void; plan: { startFrom: string; stops: number; radius: number; routeOn: string; returnToStart: boolean }; setPlan: (p: typeof plan) => void; today: string; onOpen: (id: string) => void; run: (body: Record<string, unknown>, done: string) => Promise<Record<string, unknown>>; onContact: (id: string) => void; onSamples: (id: string) => void }) {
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
        <button type="button" data-testid="cg-plan" className={`${btn} ${BTN_PRIMARY}`} onClick={() => run({ action: 'plan_route', kind, startFrom: plan.startFrom, stops: plan.stops, radius: plan.radius, routeOn: plan.routeOn || today, returnToStart: plan.returnToStart }, 'Route planned')}>Plan next route</button>
      </div>
      {current ? (
        <div className="flex flex-col gap-2 border border-hairline bg-clinical p-4">
          <p className={TYPE.bodyStrong}>{current.label}, {current.miles ?? 0} mi, {current.driveMinutes ?? 0} min, {current.stops.filter((stop) => stop.visited).length} of {current.stops.length} visited</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="cg-optimize" className={`${btn} ${BTN_OUTLINE}`} onClick={() => run({ action: 'optimize_route', routeId: current.id }, 'Order optimized')}>Optimize order</button>
            <button type="button" data-testid="cg-clear-route" className={`${btn} ${BTN_QUIET}`} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'clear' }, 'Route cleared')}>Clear</button>
            <button type="button" data-testid="cg-finish-route" className={`${btn} ${BTN_OUTLINE}`} onClick={() => run({ action: 'route_edit', routeId: current.id, op: 'finish' }, 'Route finished')}>Finish route</button>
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
            <button type="button" data-testid="cg-reuse" className={`${btn} ${BTN_OUTLINE}`} onClick={() => run({ action: 'reuse_route', routeId: row.id, routeOn: today }, 'Route reused')}>Reuse</button>
            <button type="button" data-testid="cg-delete" className={`${btn} ${BTN_QUIET}`} onClick={() => run({ action: 'delete_route', routeId: row.id }, 'Route deleted')}>Delete</button>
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

function Vape({ rows, region, setRegion, gaps, onOpen }: { rows: Row[]; region: string; setRegion: (r: string) => void; gaps: string[]; onOpen: (id: string) => void }) {
  const view = useMemo(() => vapeSummary(rows as never, region === 'all' ? null : region), [rows, region]);
  return (
    <section className="flex flex-col gap-3">
      <h1 className={TYPE.title}>Vape and rosin sales</h1>
      <Select testid="cg-data-region" label="Region" value={region} onChange={setRegion} options={[[ 'all', 'All of New York' ], ...NY_REGIONS.map((item) => [item, item] as [string, string])]} />
      <p className={TYPE.body}>{view.matched === 0 ? 'No published store sales for this region.' : `${formatThousands(view.rosinK)} rosin, ${formatThousands(view.vapeK)} all vapes, across ${view.matched} matched stores.`}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Rosin" value={Math.round(view.rosinK)} />
        <Kpi label="All vapes" value={Math.round(view.vapeK)} />
        <Kpi label="Matched stores" value={view.matched} />
        <Kpi label="Stores in view" value={view.stores} />
      </div>
      <h2 className={TYPE.title}>Top stores</h2>
      <ul>{view.top.map((row) => <li key={row.id}><button type="button" className="underline" onClick={() => onOpen(row.id)}>{row.displayName} {formatThousands(row.rosinK)}</button></li>)}</ul>
      <h2 className={TYPE.title}>By city</h2>
      <table className="w-full text-left text-caption"><thead><tr><th>City</th><th>Stores</th><th>Selling rosin</th><th>Rosin</th><th>All vapes</th></tr></thead><tbody>{view.cities.slice(0, 20).map((city) => <tr key={city.city}><td>{city.city}</td><td>{city.stores}</td><td>{city.selling}</td><td>{formatThousands(city.rosinK)}</td><td>{formatThousands(city.vapeK)}</td></tr>)}</tbody></table>
      <h2 className={TYPE.title}>Launch readiness, A stores</h2>
      <p className={TYPE.body}>{view.launch.a} A-priority stores. {view.launch.contacted} contacted. {view.launch.withBuyer} with a buyer or contact. {view.launch.ordered} placed an order.</p>
      {gaps.map((gap) => <p key={gap} className={TYPE.meta}>{gap}</p>)}
    </section>
  );
}

function UpdateSearch({ rows, onPick }: { rows: Row[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const matches = rows.filter((row) => row.displayName.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12);
  return <div className="flex flex-col gap-2"><input data-testid="cg-update-search" className={input} placeholder="Start typing a store name" value={q} onChange={(e) => setQ(e.target.value)} />{matches.map((row) => <button key={row.id} type="button" data-testid="cg-update-pick" className={`${btn} ${BTN_QUIET}`} onClick={() => onPick(row.id)}>{row.displayName}<Chip tone={stageTone(row.stage)}>{row.stageLabel}</Chip></button>)}</div>;
}

function Quick({ row, onSave }: { row: Row | null; onSave: (body: Record<string, unknown>) => void }) {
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
      <button type="submit" data-testid="cg-quick-save" className={`${btn} ${BTN_PRIMARY}`} disabled={!outcome}>Save update</button>
    </form>
  );
}

function ContactForm({ rows, accountId, onSave }: { rows: Row[]; accountId: string | null; onSave: (body: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ accountId: accountId ?? '', name: '', title: 'Buyer', phone: '', email: '', notes: '', isBuyer: true });
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, accountId: form.accountId || null }); }}>
      <Select testid="cg-contact-store" label="Store" value={form.accountId} onChange={(accountId) => setForm({ ...form, accountId })} options={[['', 'No store yet'], ...rows.map((row) => [row.id, row.displayName] as [string, string])]} />
      <input data-testid="cg-contact-name" className={input} placeholder="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input className={input} placeholder="Role" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <input className={input} placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <input className={input} placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <label className={TYPE.meta}><input type="checkbox" checked={form.isBuyer} onChange={(e) => setForm({ ...form, isBuyer: e.target.checked })} /> This contact is the buyer</label>
      <textarea className={input} placeholder="Note" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      <button type="submit" data-testid="cg-contact-save" className={`${btn} ${BTN_PRIMARY}`}>Save contact</button>
    </form>
  );
}

function AddStore({ canPriority, onSave }: { canPriority: boolean; onSave: (body: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ displayName: '', city: '', county: 'Erie', street: '', postalCode: '', wave: '1', priority: 'B' });
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, wave: Number(form.wave), county: form.county }); }}>
      <input data-testid="cg-store-name" className={input} required placeholder="Store name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
      <input className={input} placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
      <input className={input} placeholder="County" value={form.county} onChange={(e) => setForm({ ...form, county: e.target.value })} />
      <input className={input} placeholder="Address" value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} />
      <input className={input} placeholder="ZIP" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
      {canPriority ? <Select testid="cg-new-priority" label="Priority" value={form.priority} onChange={(priority) => setForm({ ...form, priority })} options={[['A', 'A'], ['B', 'B'], ['C', 'C']]} /> : <p className={TYPE.meta}>Wave and priority are set by the sales manager.</p>}
      <button type="submit" data-testid="cg-add-store-save" className={`${btn} ${BTN_PRIMARY}`}>Add store</button>
    </form>
  );
}

function StorePanel({ row, canPriority, fieldReady, drops, contacts, onSave, onContact, onSamples, onActivity, onRoute }: { row: Row; canPriority: boolean; fieldReady: boolean; drops: Drop[]; contacts: Contact[]; onSave: (body: Record<string, unknown>) => void; onContact: () => void; onSamples: () => void; onActivity: () => void; onRoute: () => void }) {
  const [form, setForm] = useState({ accountStage: row.stage ?? 'target', priority: row.priority ?? '', wave: row.wave ? String(row.wave) : '', followUpOn: row.followUpOn ?? '', openingPackage: row.openingPackage ?? '', nextStep: row.nextStep, buyerName: row.buyerName ?? '', storePhone: row.storePhone ?? '', storeEmail: row.storeEmail ?? '', notes: row.notes, website: row.website ?? '' });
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
      <div className="border border-hairline bg-bone p-3"><h3 className={TYPE.label}>Why this account</h3><p className={TYPE.body}>{row.why}</p></div>
      <div className="border border-hairline p-3"><h3 className={TYPE.label}>Pitch points</h3><p className={TYPE.body}>{PITCH_PRICE_NOTE}</p><p className={TYPE.meta}>Ask: {row.nextStep}</p></div>
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); const { storePhone, website, ...rest } = form; onSave({ ...rest, wave: form.wave ? Number(form.wave) : null, priority: form.priority || null, openingPackage: form.openingPackage || null, ...(fieldReady ? { storePhone, website } : {}) }); }}>
        <Select testid="cg-stage" label="Stage" value={form.accountStage} onChange={(accountStage) => setForm({ ...form, accountStage })} options={ACCOUNT_STAGES.map((item) => [item, ACCOUNT_STAGE_LABEL[item]])} />
        <Select testid="cg-priority" label="Priority" value={form.priority} onChange={(priority) => setForm({ ...form, priority })} options={[['', 'Not set'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['verify_open', 'Verify open']]} />
        {!canPriority ? <p className={TYPE.meta}>Only the sales manager or an admin sets wave and priority. Other fields still save.</p> : null}
        <input data-testid="cg-follow" className={input} type="date" aria-label="Follow-up" value={form.followUpOn} onChange={(e) => setForm({ ...form, followUpOn: e.target.value })} />
        <Select testid="cg-package" label="Opening package" value={form.openingPackage} onChange={(openingPackage) => setForm({ ...form, openingPackage })} options={[['', 'None yet'], ...OPENING_PACKAGES.map((item) => [item.id, item.label] as [string, string])]} />
        <input data-testid="cg-next" className={input} aria-label="Next step" value={form.nextStep} onChange={(e) => setForm({ ...form, nextStep: e.target.value })} />
        <input data-testid="cg-buyer" className={input} aria-label="Buyer" value={form.buyerName} onChange={(e) => setForm({ ...form, buyerName: e.target.value })} />
        {fieldReady ? <input data-testid="cg-phone" className={input} aria-label="Phone" value={form.storePhone} onChange={(e) => setForm({ ...form, storePhone: e.target.value })} /> : null}
        <input className={input} aria-label="Store email" value={form.storeEmail} onChange={(e) => setForm({ ...form, storeEmail: e.target.value })} />
        {fieldReady ? <input data-testid="cg-website" className={input} aria-label="Website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} /> : null}
        <textarea data-testid="cg-notes" className={input} aria-label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <button type="submit" data-testid="cg-panel-save" className={`${btn} ${BTN_PRIMARY}`}>Save</button>
      </form>
      <p className={TYPE.meta}>Samples: {drops.length}. Contacts: {contacts.map((item) => item.name).join(', ') || 'none'}.</p>
      <p className={TYPE.meta}>Package on file: {packageLabel(row.openingPackage)}</p>
    </div>
  );
}

function SampleForm({ onSave }: { onSave: (body: Record<string, unknown>) => void }) {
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
      <button type="submit" data-testid="cg-drop-save" className={`${btn} ${BTN_PRIMARY}`}>Log sample drop</button>
    </form>
  );
}

function ActivityForm({ onSave }: { onSave: (body: Record<string, unknown>) => void }) {
  const [kind, setKind] = useState('call');
  const [summary, setSummary] = useState('');
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onSave({ kind, summary }); }}>
      <Select testid="cg-activity-kind" label="Type" value={kind} onChange={setKind} options={[['call', 'Call'], ['visit', 'Visit'], ['email', 'Email'], ['sample', 'Sample drop'], ['order', 'Order'], ['note', 'Note']]} />
      <textarea data-testid="cg-activity-text" className={input} required placeholder="What happened" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <button type="submit" data-testid="cg-activity-save" className={`${btn} ${BTN_PRIMARY}`}>Log it</button>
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
