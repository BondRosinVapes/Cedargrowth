'use client';

// Not mounted on /sales. The route renders SalesPortal. This file stays so the
// old desk can be put back by pointing the page at SalesWorkspace again.

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { DeskTab, type DeskTabName } from './DeskTab';
import { TargetsPanel } from './TargetsPanel';
import { NotificationsPanel, ThresholdSignoff, alertTabLabel, useAlertCount } from './ManagerTools';
import { AlertTriangle, ArrowDownAZ, ArrowUpRight, CalendarCheck, CalendarClock, CalendarPlus, Check, CheckSquare, ChevronDown, Contact, Flag, Handshake, Layers, Mail, MapPin, NotebookPen, Package, ShieldCheck, Store, Target, TrendingUp, UserPlus, Users } from 'lucide-react';
import { MODERN_LOOK, TYPE, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, LINK_BTN_QUIET, ITEM_CARD, ITEM_GRID } from './look';
import { BENTO_GRID, BENTO_TILE, BENTO_TILE_HOVER, Chip, CollapsibleTile, EmptyState, FilterChip, MixBar, NOTICE, SectionHeader, SkeletonBlock, Spinner, StatTile, TAB_BAR, bentoSpan, priorityTone, stageTone, tabClass, tabSpanClass, trendTone } from './ui';
import { EmailPanel, MeetingPanel } from '@/components/google/SalesGoogleActions';
import { ACCOUNT_STAGES, ACCOUNT_STAGE_LABEL, UPDATE_CHANNELS, CHANNEL_LABEL, UPDATE_OUTCOMES } from '@/lib/sales/stages';
import { SalesPortal } from './SalesPortal';
import type { PortalTab } from '@/lib/sales/portalModel';

type TodayItem = { accountId: string; displayName: string; city: string | null; reason: string; detail: string; nextAction: string; priority: string | null };
type AccountRow = {
  id: string; displayName: string; city: string | null; assignedRep?: string | null; stage: string | null; stageLabel: string;
  nextAction: string; followUpOn: string | null; wave: number | null; priority: string | null; lastTouchAt: string | null; tier: number | null; why: string;
};
type InContact = { accountId: string; accountLabel: string; otherRep: string; workingRep?: string; since: string; reason: string };
type TodayBody = { ok: boolean; reason?: string; detail?: string; scope?: string; today?: TodayItem[]; accounts?: AccountRow[]; inContact?: InContact[]; marketReviewed?: boolean };
type MarketRow = { accountId: string; displayName: string; city: string | null; priority: string | null; tier: number; why: string; trend: string };

const TABS = ['today', 'accounts', 'pipeline', 'tasks', 'contacts', 'notes', 'batches', 'prospects', 'in-contact', 'market', 'targets', 'alerts', 'thresholds'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  today: 'Today', accounts: 'My accounts', pipeline: 'Pipeline', tasks: 'Tasks', contacts: 'Contacts', notes: 'Notes', batches: 'Batches', prospects: 'Prospects', 'in-contact': 'Already in contact', market: 'Market ranking', targets: 'Targets', alerts: 'Alerts', thresholds: 'Threshold sign-off',
};
// Manager-only tabs: the sales manager and admins (scope 'all').
const MANAGER_TABS: readonly Tab[] = ['alerts', 'thresholds'];
const DESK_TABS: readonly Tab[] = ['pipeline', 'tasks', 'contacts', 'notes', 'batches', 'prospects'];

const btn = MODERN_LOOK.btn;
const input = MODERN_LOOK.input;
// Tab icons are decorative; the visible label is the same text as before.
const TAB_ICON: Record<Tab, typeof Store> = {
  today: CalendarCheck,
  accounts: Store,
  pipeline: Layers,
  tasks: CheckSquare,
  contacts: Contact,
  notes: NotebookPen,
  batches: Package,
  prospects: UserPlus,
  'in-contact': Users,
  market: TrendingUp,
  targets: Target,
  alerts: AlertTriangle,
  thresholds: ShieldCheck,
};

async function post(path: string, body: Record<string, unknown>) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }));
  return json as Record<string, unknown>;
}

function stageBar(stage: string | null): string {
  const tone = stageTone(stage);
  return tone === 'pass' ? 'bg-pass' : tone === 'fail' ? 'bg-fail' : tone === 'cedar' ? 'bg-cedar' : 'bg-tertiary/50';
}

// Google actions (P21): present only when the rep has connected Google with
// the matching scope. Absent or not connected: the account cards are unchanged.
export type SalesGoogle = { from: string; gmail: boolean; calendar: boolean; today: string };

export function SalesWorkspace({ scope, google = null }: { scope: 'all' | 'own'; google?: SalesGoogle | null }) {
  const [tab, setTab] = useState<Tab>('today');
  const [portalTab, setPortalTab] = useState<PortalTab>('today');
  const [showRecords, setShowRecords] = useState(false);
  const manager = scope === 'all';
  const [alertCount, reloadCount] = useAlertCount(manager);
  const [data, setData] = useState<TodayBody | null>(null);
  const [market, setMarket] = useState<MarketRow[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [googleAction, setGoogleAction] = useState<{ id: string; mode: 'email' | 'meeting' } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // View-only controls: they filter and sort the accounts already loaded, nothing is requested.
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'name' | 'follow' | 'priority' | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/sales/today', { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'Sales data could not be read.' }))) as TodayBody);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const records = (DESK_TABS as readonly string[]).includes(tab) || (MANAGER_TABS as readonly string[]).includes(tab) || tab === 'targets' || tab === 'in-contact' || tab === 'market';
    setShowRecords(records);
  }, [tab]);
  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash.replace('#', '') as PortalTab;
      if (['today', 'pipeline', 'accounts', 'contacts', 'priority', 'route', 'samples', 'data'].includes(hash)) {
        setPortalTab(hash);
        setShowRecords(false);
        setTab('today');
      }
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, []);
  useEffect(() => {
    if (tab !== 'market' || market) return;
    void fetch('/api/sales/market', { cache: 'no-store' }).then((r) => r.json()).then((body) => setMarket(Array.isArray(body.ranked) ? (scope === 'own' ? body.ranked : body.ranked.filter((row: { account: unknown }) => row.account).map((row: { account: { id: string; displayName: string; priority: string | null }; tier: number; why: string; momentum: string }) => ({ accountId: row.account.id, displayName: row.account.displayName, city: null, priority: row.account.priority, tier: row.tier, why: row.why, trend: row.momentum }))) : []));
  }, [tab, market, scope]);

  if (!data) return <SkeletonBlock label="Loading your accounts." />;
  const salesError = !data.ok && !DESK_TABS.includes(tab) && !MANAGER_TABS.includes(tab) && tab !== 'targets' ? (
    <section className="flex flex-col gap-1 rounded-card border border-hairline/70 bg-clinical p-5 shadow-card">
      <p className={TYPE.bodyStrong}>{data.reason ?? 'Sales data could not be read.'}</p>
      {data.detail === 'schema_absent' ? <p className={TYPE.meta}>The Sales tables arrive with migration 0150. Nothing is missing from your accounts.</p> : null}
    </section>
  ) : null;
  const accounts = data.ok ? data.accounts ?? [] : [];
  const current = accounts.find((row) => row.id === editing) ?? null;
  const stageMix = (() => {
    const byLabel = new Map<string, { label: string; count: number; stage: string | null }>();
    for (const row of accounts) {
      const entry = byLabel.get(row.stageLabel) ?? { label: row.stageLabel, count: 0, stage: row.stage };
      entry.count += 1;
      byLabel.set(row.stageLabel, entry);
    }
    return [...byLabel.values()];
  })();
  const PRIORITY_ORDER: Record<string, number> = { A: 0, B: 1, verify_open: 2 };
  const visibleAccounts = accounts
    .filter((row) => (stageFilter === null || row.stageLabel === stageFilter) && (priorityFilter === null || row.priority === priorityFilter))
    .sort((x, y) => {
      if (sortBy === 'name') return x.displayName.localeCompare(y.displayName);
      if (sortBy === 'follow') return (x.followUpOn ?? '9999').localeCompare(y.followUpOn ?? '9999');
      if (sortBy === 'priority') return (PRIORITY_ORDER[x.priority ?? ''] ?? 9) - (PRIORITY_ORDER[y.priority ?? ''] ?? 9);
      return 0;
    });
  const priorities = [...new Set(accounts.map((row) => row.priority).filter((v): v is string => !!v))];
  const visibleTabs = TABS.filter((item) => manager || !MANAGER_TABS.includes(item));

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Sales views" className={TAB_BAR}>
        {visibleTabs.map((item, index) => {
          const Icon = TAB_ICON[item];
          return (
            <button key={item} type="button" onClick={() => setTab(item)} aria-pressed={tab === item} className={`${tabClass(tab === item)}${tabSpanClass(index, visibleTabs.length)}`}>
              <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${tab === item ? 'text-cedar' : 'text-tertiary'}`} strokeWidth={1.75} />
              {item === 'alerts' ? alertTabLabel(alertCount) : item === 'targets' && !manager ? 'My target' : TAB_LABEL[item]}{item === 'in-contact' && (data.inContact?.length ?? 0) > 0 ? ` (${data.inContact?.length})` : ''}
            </button>
          );
        })}
        <Link href="/sales/field" className={`hidden min-h-[44px] items-center gap-2 rounded-tile border px-3.5 py-2 text-body-s font-medium leading-none md:inline-flex [@media(hover:hover)_and_(pointer:fine)]:active:translate-y-px motion-safe:transition motion-safe:duration-hover ${LINK_BTN_QUIET}`}><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />Field app and Maps stops<ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} /></Link>
      </nav>
      <Link href="/sales/field" className="inline-flex min-h-[44px] w-full items-center justify-between gap-2 text-caption-m font-medium text-cedar focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar md:hidden">
        Field app and Maps stops
        <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      </Link>
      {/* Keyed on the tab so each view fades in; motion-safe keeps it still for reduced motion. */}
      <div key={tab} className="flex flex-col gap-6 motion-safe:animate-fade">
        {message ? <p role="status" className={NOTICE}>{message}</p> : null}
        {salesError}
        {!showRecords ? <SalesPortal tab={portalTab} onTab={(next) => { setPortalTab(next); setShowRecords(false); setTab('today'); window.location.hash = next; }} /> : null}
        {showRecords && DESK_TABS.includes(tab) ? <DeskTab tab={tab as DeskTabName} scope={scope} /> : null}
        {tab === 'targets' ? <TargetsPanel modern /> : null}
        {manager && tab === 'alerts' ? <NotificationsPanel modern onChange={reloadCount} /> : null}
        {manager && tab === 'thresholds' ? <ThresholdSignoff modern /> : null}
        {googleAction && google ? (() => {
          const row = accounts.find((a) => a.id === googleAction.id);
          if (!row) return null;
          const done = async (text: string) => { setGoogleAction(null); setMessage(text); await load(); };
          return googleAction.mode === 'email'
            ? <EmailPanel accountId={row.id} accountName={row.displayName} from={google.from} onDone={done} onCancel={() => setGoogleAction(null)} />
            : <MeetingPanel accountId={row.id} accountName={row.displayName} today={google.today} onDone={done} onCancel={() => setGoogleAction(null)} />;
        })() : null}
        {current ? (
          <UpdateForm account={current} onDone={async (text) => { setEditing(null); setMessage(text); await load(); }} onCancel={() => setEditing(null)} />
        ) : null}

        {showRecords && data.ok && tab === 'today' ? (
          <section className="flex flex-col gap-5">
            <div className={BENTO_GRID}>
              <StatTile
                className="md:col-span-6 xl:col-span-6"
                icon={CalendarCheck}
                label="Due today"
                value={(data.today ?? []).length}
                tone={(data.today ?? []).length > 0 ? 'cedar' : 'neutral'}
                hint={accounts.length > 0 ? `of ${accounts.length} accounts` : undefined}
                ring={accounts.length > 0 ? { percent: ((data.today ?? []).length / accounts.length) * 100, label: 'Share of your accounts due today' } : undefined}
              />
              <StatTile className="md:col-span-3 xl:col-span-3" icon={Store} label={TAB_LABEL.accounts} value={accounts.length} tone="neutral" />
              <StatTile className="md:col-span-3 xl:col-span-3" icon={Users} label={TAB_LABEL['in-contact']} value={(data.inContact ?? []).length} tone={(data.inContact ?? []).length > 0 ? 'attention' : 'neutral'} />
            </div>
            <SectionHeader icon={CalendarCheck}>Follow-ups due, accounts gone quiet, then priority targets not contacted yet.</SectionHeader>
            {(data.today ?? []).length === 0 ? <EmptyState icon={Check}>Nothing due today.</EmptyState> : null}
            <ul className={ITEM_GRID}>
              {(data.today ?? []).map((item, index, all) => (
                <li key={`${item.accountId}-${item.reason}`} className={`${ITEM_CARD} ${bentoSpan(index, all.length)}`}>
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <p className={TYPE.title}>{item.displayName}{item.city ? `, ${item.city}` : ''}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <Chip tone="cedar">{item.detail}</Chip>
                      {item.priority ? <Chip tone={priorityTone(item.priority)}>Priority {item.priority}</Chip> : null}
                    </div>
                    <p className={TYPE.body}>Next: {item.nextAction}</p>
                  </div>
                  <button type="button" className={`${btn} ${BTN_OUTLINE}`} onClick={() => setEditing(item.accountId)}>Update</button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {showRecords && data.ok && tab === 'accounts' ? (
          <section className="flex flex-col gap-5">
            {accounts.length === 0 ? <EmptyState icon={Store}>{scope === 'own' ? 'No accounts are assigned to you yet. The sales manager assigns them.' : 'No CedarGrowth accounts yet.'}</EmptyState> : null}
            {accounts.length > 0 ? (
              <div className={BENTO_GRID}>
                <CollapsibleTile title="Accounts by stage" icon={Layers} className="md:col-span-6 xl:col-span-5">
                  <MixBar label="Accounts by stage" parts={stageMix.map((m) => ({ key: m.label, count: m.count, className: stageBar(m.stage) }))} />
                  <div className="flex flex-wrap gap-1.5">
                    {stageMix.map((m) => <Chip key={m.label} tone={stageTone(m.stage)}>{m.label} · {m.count}</Chip>)}
                  </div>
                </CollapsibleTile>
                <div className={`${BENTO_TILE} flex flex-col gap-4 p-5 md:col-span-6 md:p-6 xl:col-span-7`}>
                  <div className="flex flex-col gap-2">
                    <p className={TYPE.label}>Filter by stage</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by stage">
                      <FilterChip active={stageFilter === null} onClick={() => setStageFilter(null)}>All</FilterChip>
                      {stageMix.map((m) => <FilterChip key={m.label} active={stageFilter === m.label} onClick={() => setStageFilter(stageFilter === m.label ? null : m.label)}>{m.label} · {m.count}</FilterChip>)}
                    </div>
                  </div>
                  {priorities.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <p className={TYPE.label}>Filter by priority</p>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by priority">
                        <FilterChip active={priorityFilter === null} onClick={() => setPriorityFilter(null)}>All</FilterChip>
                        {priorities.map((value) => <FilterChip key={value} active={priorityFilter === value} onClick={() => setPriorityFilter(priorityFilter === value ? null : value)}>{value === 'verify_open' ? 'Verify open' : `Priority ${value}`}</FilterChip>)}
                      </div>
                    </div>
                  ) : null}
                  <div className="flex flex-col gap-2">
                    <p className={TYPE.label}>Sort</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sort accounts">
                      <FilterChip active={sortBy === 'name'} onClick={() => setSortBy(sortBy === 'name' ? null : 'name')}><ArrowDownAZ aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Name</FilterChip>
                      <FilterChip active={sortBy === 'follow'} onClick={() => setSortBy(sortBy === 'follow' ? null : 'follow')}><CalendarClock aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Follow-up</FilterChip>
                      <FilterChip active={sortBy === 'priority'} onClick={() => setSortBy(sortBy === 'priority' ? null : 'priority')}><Flag aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Priority</FilterChip>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
            {accounts.length > 0 ? <p role="status" className={TYPE.meta}>Showing {visibleAccounts.length} of {accounts.length}</p> : null}
            <ul className={ITEM_GRID}>
              {visibleAccounts.map((row, index) => <AccountCard key={row.id} row={row} scope={scope} span={bentoSpan(index, visibleAccounts.length)} onUpdate={() => { setGoogleAction(null); setEditing(row.id); }} google={google} onGoogle={(mode) => { setEditing(null); setGoogleAction({ id: row.id, mode }); }} />)}
            </ul>
          </section>
        ) : null}

        {showRecords && data.ok && tab === 'in-contact' ? <InContactTab rows={data.inContact ?? []} scope={scope} onMessage={setMessage} /> : null}

        {showRecords && data.ok && tab === 'market' ? (
          <section className="flex flex-col gap-4">
            {!data.marketReviewed ? <p className={`rounded-tile bg-parchment/70 px-4 py-3 ${TYPE.body}`}>No reviewed market data yet. Store-level sales stay hidden until Hoodie provenance is confirmed and the file is published by a named approver.</p> : null}
            {market === null ? <SkeletonBlock label="Loading." /> : null}
            <ol className={ITEM_GRID}>
              {(market ?? []).map((row, index, all) => (
                <li key={row.accountId} className={`${ITEM_CARD} flex-nowrap ${bentoSpan(index, all.length)}`}>
                  <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-cedar/10 text-cedar group-hover:bg-cedar group-hover:text-inverse motion-safe:transition motion-safe:duration-hover ${TYPE.figureS}`}>{index + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <p className={TYPE.title}><span className="sr-only">{index + 1}. </span>{row.displayName}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <Chip tone="cedar">Tier {row.tier}</Chip>
                      {row.priority ? <Chip tone={priorityTone(row.priority)}>Priority {row.priority}</Chip> : null}
                      {row.trend !== 'unknown' ? <Chip tone={trendTone(row.trend)}>{row.trend}</Chip> : null}
                    </div>
                    <p className={TYPE.body}>{row.why}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </div>
    </div>
  );
}

// One account tile. The Update button is the same single click as before;
// the chevron only unfolds fields that were already loaded.
function AccountCard({ row, scope, span, onUpdate, google = null, onGoogle }: { row: AccountRow; scope: 'all' | 'own'; span: string; onUpdate: () => void; google?: SalesGoogle | null; onGoogle?: (mode: 'email' | 'meeting') => void }) {
  const [open, setOpen] = useState(false);
  const detailId = `account-more-${row.id}`;
  return (
    <li className={`${ITEM_CARD} ${span}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className={TYPE.title}>{row.displayName}{row.city ? `, ${row.city}` : ''}</p>
        <div className="flex flex-wrap gap-1.5">
          <Chip tone={stageTone(row.stage)}>{row.stageLabel}</Chip>
          {row.wave ? <Chip tone="neutral" dot={false}>Wave {row.wave}</Chip> : null}
          {row.priority ? <Chip tone={priorityTone(row.priority)}>Priority {row.priority === 'verify_open' ? 'verify open' : row.priority}</Chip> : null}
          {row.followUpOn ? <Chip tone="neutral" dot={false}>Follow up {row.followUpOn}</Chip> : null}
          {scope === 'all' && row.assignedRep ? <Chip tone="neutral" dot={false}>{row.assignedRep}</Chip> : null}
        </div>
        <p className={TYPE.body}>Next: {row.nextAction}</p>
        <p className={TYPE.meta}>Why: {row.why}</p>
        {open ? (
          <dl id={detailId} className="flex flex-wrap gap-x-6 gap-y-1 rounded-tile bg-parchment/70 px-4 py-3">
            <div className="flex gap-2"><dt className={TYPE.meta}>Last touch</dt><dd className={TYPE.bodyStrong}>{row.lastTouchAt ? row.lastTouchAt.slice(0, 10) : 'None yet'}</dd></div>
            {row.tier !== null ? <div className="flex gap-2"><dt className={TYPE.meta}>Tier</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{row.tier}</dd></div> : null}
          </dl>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={open} aria-controls={detailId} aria-label={open ? `Hide details for ${row.displayName}` : `Show details for ${row.displayName}`} onClick={() => setOpen(!open)} className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill text-tertiary hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20 motion-safe:transition motion-safe:duration-hover">
          <ChevronDown aria-hidden="true" className={`h-5 w-5 motion-safe:transition motion-safe:duration-hover ${open ? 'rotate-180' : ''}`} />
        </button>
        {google?.gmail && onGoogle ? <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => onGoogle('email')} aria-label={`Email ${row.displayName}`}><Mail aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Email</button> : null}
        {google?.calendar && onGoogle ? <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => onGoogle('meeting')} aria-label={`Schedule meeting with ${row.displayName}`}><CalendarPlus aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Schedule meeting</button> : null}
        <button type="button" className={`${btn} ${BTN_OUTLINE}`} onClick={onUpdate}>Update</button>
      </div>
    </li>
  );
}

function InContactTab({ rows, scope, onMessage }: { rows: InContact[]; scope: 'all' | 'own'; onMessage: (text: string) => void }) {
  const [license, setLicense] = useState('');
  const [check, setCheck] = useState<Record<string, unknown> | null>(null);
  const [checking, setChecking] = useState(false);
  return (
    <section className="flex flex-col gap-4">
      <SectionHeader icon={Users}>
        {scope === 'own' ? 'Accounts where another rep has also been in contact. Nick and Gary are alerted (queued in the CRM; email is not configured yet).' : 'Open crossover alerts across reps.'}
      </SectionHeader>
      {rows.length === 0 ? <EmptyState icon={Handshake}>No other rep is in contact with your accounts.</EmptyState> : null}
      <ul className={ITEM_GRID}>
        {rows.map((row, index) => (
          <li key={`${row.accountId}-${row.otherRep}`} className={`${ITEM_CARD} ${bentoSpan(index, rows.length)}`}>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className={TYPE.title}>{row.accountLabel}</p>
              <div className="flex flex-wrap gap-1.5"><Chip tone="attention">Already in contact: {row.otherRep}{row.workingRep ? ` (and ${row.workingRep})` : ''}</Chip><Chip tone="neutral" dot={false}>since {row.since}</Chip></div>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-col gap-3 rounded-card border border-hairline/70 bg-clinical p-5 shadow-card"
        onSubmit={async (event) => {
          event.preventDefault();
          setChecking(true);
          setCheck(await post('/api/sales/contact-check', { license }));
          setChecking(false);
        }}
      >
        <label className={TYPE.title} htmlFor="license-check">Before you contact a store, check its license number</label>
        <div className="flex flex-wrap gap-2">
          <input id="license-check" className={input} value={license} onChange={(e) => setLicense(e.target.value)} placeholder="OCM-…" maxLength={64} />
          <button type="submit" disabled={checking} className={`${btn} ${BTN_PRIMARY}`}>{checking ? <Spinner /> : null}Check</button>
        </div>
        {check ? (
          <div className={`rounded-tile bg-parchment/70 p-4 ${TYPE.bodyStrong} font-normal`}>
            {check.status === 'other_rep' ? (
              <>
                <p>Already in contact: {String(check.otherRep)}.</p>
                {check.recorded ? <p className={TYPE.body}>Recorded. Nick and Gary are alerted (queued).</p> : (
                  <button type="button" className={`${btn} mt-2 ${BTN_QUIET}`} onClick={async () => { const res = await post('/api/sales/contact-check', { license, record: true }); setCheck(res); if (res.recorded) onMessage('Recorded. Nick and Gary are alerted (queued).'); }}>
                    I am contacting them anyway: record it
                  </button>
                )}
              </>
            ) : check.status === 'yours' ? <p>This is your account.</p> : check.status === 'unassigned' ? <p>No rep is assigned yet. Ask the sales manager.</p> : check.status === 'not_found' ? <p>No CedarGrowth account has that license.</p> : <p>{String(check.reason ?? 'Could not check.')}</p>}
          </div>
        ) : null}
      </form>
    </section>
  );
}

function UpdateForm({ account, onDone, onCancel }: { account: AccountRow; onDone: (text: string) => void; onCancel: () => void }) {
  const [channel, setChannel] = useState<string>('visit');
  const [outcome, setOutcome] = useState<string>('');
  const [note, setNote] = useState('');
  const [stage, setStage] = useState('');
  const [followUpOn, setFollowUpOn] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex w-full max-w-editorial flex-col gap-4 rounded-card border border-cedar/40 bg-clinical p-5 shadow-lift md:p-6"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        const res = await post('/api/sales/update', { accountId: account.id, channel, outcome, note, accountStage: stage || null, followUpOn: followUpOn || null, nextStep: nextStep || null });
        setBusy(false);
        if (!res.ok) { setError(String(res.reason ?? 'The update was not saved.')); return; }
        const cross = res.crossover as { otherRep?: string } | null;
        onDone(`Saved: ${String(res.summary)}.${res.followUpOn ? ` Follow up ${String(res.followUpOn)}.` : ''}${cross?.otherRep ? ` Another rep (${cross.otherRep}) was also in contact; Nick and Gary are alerted (queued).` : ''}`);
      }}
    >
      <p className={TYPE.title}>Update · {account.displayName}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="How you were in touch">
        {UPDATE_CHANNELS.map((item) => (
          <button key={item} type="button" aria-pressed={channel === item} onClick={() => setChannel(item)} className={`${btn} ${channel === item ? BTN_PRIMARY : BTN_QUIET}`}>{CHANNEL_LABEL[item]}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5" role="group" aria-label="What happened">
        {UPDATE_OUTCOMES.map((item) => (
          <button key={item.key} type="button" aria-pressed={outcome === item.key} onClick={() => setOutcome(item.key)} className={`${btn} ${outcome === item.key ? BTN_PRIMARY : BTN_QUIET}`}>{item.label}</button>
        ))}
      </div>
      <textarea className={input} rows={2} maxLength={1000} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <details>
        <summary className={`cursor-pointer ${TYPE.label} rounded-tile px-1 py-2 hover:text-cedar motion-safe:transition motion-safe:duration-hover`}>Change stage, follow-up or next step</summary>
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
          <select className={input} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Account stage">
            <option value="">Stage from outcome</option>
            {ACCOUNT_STAGES.map((item) => <option key={item} value={item}>{ACCOUNT_STAGE_LABEL[item]}</option>)}
          </select>
          <input className={input} type="date" value={followUpOn} onChange={(e) => setFollowUpOn(e.target.value)} aria-label="Follow-up date" />
          <input className={input} maxLength={200} placeholder="Next step" value={nextStep} onChange={(e) => setNextStep(e.target.value)} />
        </div>
      </details>
      {error ? <p role="alert" className={TYPE.bodyStrong}>{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !outcome} className={`${btn} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : null}{busy ? 'Saving' : 'Save update'}</button>
        <button type="button" onClick={onCancel} className={`${btn} ${BTN_QUIET}`}>Cancel</button>
      </div>
    </form>
  );
}
