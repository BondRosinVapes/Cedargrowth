'use client';

// Admin bento dashboard (Dashboard, Targets, Reports, Accounts, Alerts,
// Threshold sign-off and Employees tabs). Every number comes from
// /api/sales/overview, which counts rows already in the CRM. A panel whose
// source cannot be read says so; nothing is filled in.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Bell, CheckSquare, Cable, FlaskConical, LayoutGrid, MapPin, PackageCheck, Search, ShieldCheck, Store, Target, TrendingUp, UserPlus, Users, Wrench } from 'lucide-react';
import { AdminSales } from '@/components/sales/AdminSales';
import { TargetsPanel } from '@/components/sales/TargetsPanel';
import { NotificationsPanel, ThresholdSignoff, alertTabLabel, useAlertCount } from '@/components/sales/ManagerTools';
import { MODERN_LOOK, TYPE, BTN_QUIET } from '@/components/sales/look';
import { Avatar, BENTO_GRID, BENTO_TILE, Chip, CountUp, EmptyState, ProgressBar, Ring, SkeletonBlock, SortHead, StatRow, TABLE, TABLE_FRAME, TAB_BAR, TD, TD_STRONG, TR, priorityTone, stageTone, tabClass, tabSpanClass } from '@/components/sales/ui';
import type { Employee } from '@/lib/admin/employees';
import type { Overview, Section } from '@/lib/admin/overview';

const btn = MODERN_LOOK.btn;
const input = MODERN_LOOK.input;
// Tile = a bento card. Informational tiles take a soft cedar edge and a deeper shadow on hover.
const tile = `${BENTO_TILE} flex flex-col gap-4 p-5 hover:border-cedar/30 hover:shadow-lift motion-safe:transition motion-safe:duration-hover md:p-6`;
const inner = 'rounded-tile bg-parchment/70 p-4';

type Tab = 'dashboard' | 'targets' | 'reports' | 'accounts' | 'alerts' | 'thresholds' | 'employees';
const TABS: readonly Tab[] = ['dashboard', 'targets', 'reports', 'accounts', 'alerts', 'thresholds', 'employees'];
const TAB_LABEL: Record<Exclude<Tab, 'alerts'>, string> = { dashboard: 'Dashboard', targets: 'Targets', reports: 'Sales reporting', accounts: 'Current accounts', thresholds: 'Threshold sign-off', employees: 'Employees' };
const TAB_ICON: Record<Tab, typeof Store> = { dashboard: LayoutGrid, targets: Target, reports: TrendingUp, accounts: Store, alerts: Bell, thresholds: ShieldCheck, employees: Users };
// Desk wings that admins with a desk grant can open in full. kevin@ and ops@
// have no desk grant, so the Reports and Accounts tabs above carry the same
// views inside Admin.
const DESK_VIEWS: { wing: string; label: string }[] = [
  { wing: 'reports', label: 'Desk reports' },
  { wing: 'accounts', label: 'Desk accounts' },
  { wing: 'pipeline', label: 'Desk pipeline' },
  { wing: 'health', label: 'Desk source health' },
];

function money(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString('en-US')}`;
}

function TileTitle({ icon: Icon, children }: { icon: typeof Store; children: React.ReactNode }) {
  return (
    <h2 className={`flex items-center gap-3 ${TYPE.title}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile bg-cedar/10 text-cedar"><Icon aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} /></span>
      {children}
    </h2>
  );
}

function Panel<T>({ title, icon, section, className = '', children }: { title: string; icon: typeof Store; section: Section<T> | undefined; className?: string; children: (value: T) => React.ReactNode }) {
  return (
    <section className={`${tile} ${className}`}>
      <TileTitle icon={icon}>{title}</TileTitle>
      {!section ? <SkeletonBlock label="Loading." rows={1} /> : section.available ? children(section.value) : <p className={TYPE.body}>{section.reason}</p>}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className={`rounded-tile bg-parchment/70 px-4 py-3 ${TYPE.body}`}>{text}</p>;
}

function Figure({ value, caption }: { value: number; caption: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className={TYPE.figure}><CountUp value={value} /></p>
      <p className={TYPE.body}>{caption}</p>
    </div>
  );
}

export function AdminDashboard({ purchasingBuilt }: { purchasingBuilt: boolean }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [alertCount, reloadCount] = useAlertCount();
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Admin views" className={TAB_BAR}>
        {TABS.map((item, index) => {
          const Icon = TAB_ICON[item];
          return (
            <button key={item} type="button" aria-pressed={tab === item} onClick={() => setTab(item)} className={`${tabClass(tab === item)}${tabSpanClass(index, TABS.length)}`}>
              <Icon aria-hidden="true" className={`h-4 w-4 ${tab === item ? 'text-cedar' : 'text-tertiary'}`} strokeWidth={1.75} />
              {item === 'alerts' ? alertTabLabel(alertCount) : TAB_LABEL[item]}
            </button>
          );
        })}
      </nav>
      {/* Keyed on the tab so each view fades in; motion-safe keeps it still for reduced motion. */}
      <div key={tab} className="flex flex-col gap-6 motion-safe:animate-fade">
        {tab === 'dashboard' ? <Dashboard purchasingBuilt={purchasingBuilt} onOpen={setTab} alertCount={alertCount} /> : null}
        {tab === 'targets' ? <TargetsPanel modern /> : null}
        {tab === 'reports' ? <Reports /> : null}
        {tab === 'accounts' ? <Accounts /> : null}
        {tab === 'alerts' ? <NotificationsPanel modern onChange={reloadCount} /> : null}
        {tab === 'thresholds' ? <ThresholdSignoff modern /> : null}
        {tab === 'employees' ? <Employees /> : null}
      </div>
    </div>
  );
}

const linkRow = 'flex min-h-[44px] items-center justify-between gap-3 rounded-tile px-3 py-2 text-body-s font-medium text-primary hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20 motion-safe:transition motion-safe:duration-hover';

function Dashboard({ purchasingBuilt, onOpen, alertCount }: { purchasingBuilt: boolean; onOpen: (tab: Tab) => void; alertCount: number | null }) {
  const [data, setData] = useState<{ ok: boolean; reason?: string; overview?: Overview } | null>(null);
  useEffect(() => {
    void fetch('/api/sales/overview', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'The dashboard could not be read.' }));
  }, []);
  const o = data?.overview;
  if (data && !data.ok) return <p className={`rounded-card border border-hairline/60 bg-clinical p-5 shadow-card ${TYPE.bodyStrong}`}>{data.reason ?? 'The dashboard could not be read.'}</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className={BENTO_GRID}>
        <Panel title="Current accounts" icon={Store} section={o?.accounts} className="md:col-span-3 xl:col-span-4">
          {(v) => (
            <>
              <div className="flex items-center justify-between gap-4">
                <Figure value={v.byStatus.active ?? 0} caption={`active of ${v.total} CedarGrowth accounts`} />
                {v.total > 0 ? <Ring percent={((v.byStatus.active ?? 0) / v.total) * 100} label="Share of accounts that are active" tone="pass"><span className={TYPE.figureS}>{Math.round(((v.byStatus.active ?? 0) / v.total) * 100)}%</span></Ring> : null}
              </div>
              {v.byStage.length === 0 ? <Empty text="No account stages recorded yet." /> : (
                <div className="flex flex-col">
                  {v.byStage.map((s) => <StatRow key={s.stage} label={s.label} value={s.count} share={v.total > 0 ? (s.count / v.total) * 100 : 0} />)}
                </div>
              )}
              {v.noStage > 0 ? <StatRow label="No stage yet" value={v.noStage} /> : null}
            </>
          )}
        </Panel>

        <Panel title="Prospects" icon={UserPlus} section={o?.prospects} className="md:col-span-3 xl:col-span-4">
          {(v) => (
            <>
              <Figure value={v.total} caption={`prospects${v.total > 0 ? `, ${v.neverTouched} not contacted yet` : ''}`} />
              <div className="flex flex-col">
                {v.byWave.map((w) => <StatRow key={w.wave} label={w.wave} value={w.count} share={v.total > 0 ? (w.count / v.total) * 100 : 0} />)}
                {v.byPriority.map((p) => <StatRow key={p.priority} label={`Priority ${p.priority}`} value={p.count} share={v.total > 0 ? (p.count / v.total) * 100 : 0} />)}
              </div>
              {v.total === 0 ? <Empty text="No prospects in the CRM yet." /> : null}
            </>
          )}
        </Panel>

        <Panel title="Tasks" icon={CheckSquare} section={o?.tasks} className="md:col-span-6 xl:col-span-4">
          {(v) => (
            <>
              <Figure value={v.open} caption="open tasks" />
              <div className="flex flex-col">
                <StatRow label="Overdue" value={v.overdue > 0 ? <Chip tone="fail">{v.overdue}</Chip> : v.overdue} />
                <StatRow label="Due today" value={v.dueToday > 0 ? <Chip tone="attention">{v.dueToday}</Chip> : v.dueToday} />
                <StatRow label="No due date" value={v.noDate} />
              </div>
            </>
          )}
        </Panel>

        <Panel title="Sales reporting" icon={TrendingUp} section={o?.sales} className="md:col-span-6 xl:col-span-8">
          {(v) => (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className={inner}><Figure value={v.activityLast7} caption="activities, last 7 days" /></div>
                <div className={inner}><Figure value={v.activityLast30} caption={`activities, last 30 days${v.activityTruncated ? ' (export capped)' : ''}`} /></div>
                <div className={inner}><Figure value={v.wonLast30} caption="deals won, last 30 days" /></div>
              </div>
              <p className={TYPE.meta}>Deals by stage. Amounts are forecasts entered on deals, not invoiced revenue; Nabis invoices.</p>
              {v.deals.every((d) => d.count === 0) ? <Empty text="No deals recorded yet." /> : (
                <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
                  {v.deals.filter((d) => d.count > 0).map((d) => (
                    <StatRow key={d.stage} label={d.label} value={`${d.count}${d.forecastCents > 0 ? ` · ${money(d.forecastCents)} forecast` : ''}`} share={(d.count / Math.max(...v.deals.map((x) => x.count), 1)) * 100} />
                  ))}
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel title="Alerts" icon={Bell} section={o?.alerts} className="md:col-span-6 xl:col-span-4">
          {(v) => <Figure value={v.queued} caption={`two-reps-on-one-account alerts waiting; ${v.acknowledged} acknowledged. Nothing is emailed.`} />}
        </Panel>

        <Panel title="Target sales" icon={Target} section={o?.targets} className="md:col-span-6 xl:col-span-8">
          {(v) => (
            <>
              <p className={TYPE.body}>{v.note}</p>
              {v.reps.length === 0 ? <Empty text="No reps have accounts yet." /> : (
                <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {v.reps.map((r) => (
                    <li key={r.rep} className={`${inner} flex flex-col gap-3 hover:bg-bone/60 motion-safe:transition motion-safe:duration-hover`}>
                      <div className="flex items-center gap-3"><Avatar name={r.rep} /><p className={`min-w-0 break-words ${TYPE.bodyStrong}`}>{r.rep}</p></div>
                      <dl className="grid grid-cols-4 gap-2">
                        <div><dt className={TYPE.meta}>Accounts</dt><dd className={TYPE.figureS}>{r.accounts}</dd></div>
                        <div><dt className={TYPE.meta}>Active</dt><dd className={TYPE.figureS}>{r.active}</dd></div>
                        <div><dt className={TYPE.meta}>Prospects</dt><dd className={TYPE.figureS}>{r.prospects}</dd></div>
                        <div><dt className={TYPE.meta}>Open tasks</dt><dd className={TYPE.figureS}>{r.openTasks}</dd></div>
                      </dl>
                      {r.accounts > 0 ? <ProgressBar value={(r.active / r.accounts) * 100} label={`Active share of accounts for ${r.rep}`} tone="pass" /> : null}
                      <dl className="flex flex-wrap gap-x-6 gap-y-1">
                        <div className="flex gap-2"><dt className={TYPE.meta}>Last touch</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{r.lastTouchAt ? r.lastTouchAt.slice(0, 10) : '–'}</dd></div>
                        <div className="flex gap-2"><dt className={TYPE.meta}>Target</dt><dd className={TYPE.meta}>See Targets tab</dd></div>
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Panel>

        <Panel title="Import review queue" icon={PackageCheck} section={o?.imports} className="md:col-span-6 xl:col-span-4">
          {(v) => (
            <>
              <Figure value={v.reviewOpen} caption="rows waiting for review" />
              <div className="flex flex-col">
                <StatRow label="Files staged" value={v.staged} />
                <StatRow label="Published" value={v.published} />
                <StatRow label="Rejected" value={v.rejected} />
              </div>
            </>
          )}
        </Panel>

        <Panel title="Regions" icon={MapPin} section={o?.regions} className="md:col-span-6 xl:col-span-8">
          {(v) => (v.length === 0 ? <Empty text="No accounts with a county yet." /> : (
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
              {v.map((r) => <StatRow key={r.region} label={r.region} value={`${r.accounts}${r.active ? ` · ${r.active} active` : ''}`} share={(r.accounts / Math.max(...v.map((x) => x.accounts), 1)) * 100} />)}
            </div>
          ))}
        </Panel>

        <GenomicsTile />

        <section className={`${tile} md:col-span-3 xl:col-span-4`}>
          <TileTitle icon={Cable}>Connections</TileTitle>
          {!o ? <SkeletonBlock label="Loading." rows={1} /> : (
            <div className="flex flex-col">
              <StatRow label="Hoodie" value={o.connections.hoodie.label} />
              <StatRow label="Canix" value={o.connections.canix.label} />
            </div>
          )}
        </section>

        <section className={`${tile} md:col-span-3 xl:col-span-4`}>
          <TileTitle icon={LayoutGrid}>Portals</TileTitle>
          <div className="flex flex-col">
            <Link href="/sales" className={linkRow}>Sales<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link>
            {purchasingBuilt ? <Link href="/purchasing" className={linkRow}>Purchasing<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link> : <p className={`px-3 py-2 ${TYPE.meta}`}>Purchasing: not built yet</p>}
            <Link href="/admin" className={linkRow}>Admin<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link>
            <Link href="/marketing" className={linkRow}>Marketing<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link>
            <Link href="/admin/crm" prefetch={false} className={linkRow}>Full CRM desk<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link>
            <Link href="/admin/aeo" prefetch={false} className={linkRow}>Answer engines<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link>
            <Link href="/admin/aeo/seo" prefetch={false} className={linkRow}>Search<ArrowUpRight aria-hidden="true" className="h-4 w-4 text-tertiary" /></Link>
          </div>
          <p className={TYPE.meta}>The desk opens for staff with a desk grant. Reporting and accounts are also here, under their own tabs.</p>
          <div className="flex flex-wrap gap-1.5">
            {DESK_VIEWS.map((v) => <Link key={v.wing} href={`/admin/crm?wing=${v.wing}`} prefetch={false} className="inline-flex min-h-[44px] items-center rounded-pill border border-hairline bg-clinical px-3.5 py-2 text-body-s font-medium text-secondary hover:border-cedar/50 hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20 motion-safe:transition motion-safe:duration-hover md:min-h-[36px] md:py-1">{v.label}</Link>)}
          </div>
        </section>

        <section className={`${tile} md:col-span-6 xl:col-span-4`}>
          <TileTitle icon={Wrench}>Manager tools</TileTitle>
          <div className="flex flex-col gap-2">
            <button type="button" className={`${btn} ${BTN_QUIET} justify-start`} onClick={() => onOpen('alerts')}><Bell aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />{alertTabLabel(alertCount)}</button>
            <button type="button" className={`${btn} ${BTN_QUIET} justify-start`} onClick={() => onOpen('thresholds')}><ShieldCheck aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Threshold sign-off</button>
            <button type="button" className={`${btn} ${BTN_QUIET} justify-start`} onClick={() => onOpen('targets')}><Target aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Targets</button>
            <button type="button" className={`${btn} ${BTN_QUIET} justify-start`} onClick={() => onOpen('reports')}><TrendingUp aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Sales reporting</button>
            <button type="button" className={`${btn} ${BTN_QUIET} justify-start`} onClick={() => onOpen('accounts')}><Store aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />Current accounts</button>
          </div>
        </section>
      </div>

      <AdminSales />
    </div>
  );
}

type GenomicsBody = { ok: boolean; available?: boolean; reason?: string; total?: number; byStatus?: { status: string; count: number }[]; note?: string };

// Genomics: counts by kit status only. No result, kit or subject is ever
// requested or shown.
function GenomicsTile() {
  const [data, setData] = useState<GenomicsBody | null>(null);
  useEffect(() => {
    void fetch('/api/sales/genomics', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'Genomics status could not be read.' }));
  }, []);
  return (
    <section className={`${tile} md:col-span-3 xl:col-span-4`}>
      <TileTitle icon={FlaskConical}>Genomics (status only)</TileTitle>
      {!data ? <SkeletonBlock label="Loading." rows={1} /> : !data.ok || !data.available ? <p className={TYPE.body}>{data.reason ?? 'Genomics status could not be read.'}</p> : (
        <>
          <Figure value={data.total ?? 0} caption="kits tracked" />
          {(data.byStatus ?? []).length === 0 ? <Empty text="No kits recorded yet." /> : (
            <div className="flex flex-col">
              {(data.byStatus ?? []).map((s) => <StatRow key={s.status} label={s.status} value={s.count} share={(data.total ?? 0) > 0 ? (s.count / (data.total ?? 1)) * 100 : 0} />)}
            </div>
          )}
        </>
      )}
      <p className={TYPE.meta}>{data?.note ?? 'Counts by status only. Individual results, kits and subjects are never shown here.'}</p>
    </section>
  );
}

function InviteActions({ email }: { email: string }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  async function send(fresh: boolean) {
    setPending(true);
    setMessage(null);
    try {
      const res = await fetch('/api/sales/password/invite', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-sales': '1' },
        body: JSON.stringify({ email, fresh }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: unknown; reason?: unknown };
      const text = typeof body.message === 'string' ? body.message : typeof body.reason === 'string' ? body.reason : 'That did not resolve.';
      setMessage({ ok: res.ok, text });
    } catch {
      setMessage({ ok: false, text: 'That did not resolve.' });
    }
    setPending(false);
  }
  return (
    <div className="flex flex-col gap-2 border-t border-hairline/60 pt-4">
      <p className={TYPE.meta}>Invite with a temporary password. The password is emailed, not shown here.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => send(false)} className={`${btn} ${BTN_QUIET}`}>Send invite</button>
        <button type="button" disabled={pending} onClick={() => send(true)} className={`${btn} ${BTN_QUIET}`}>Resend temporary password</button>
      </div>
      {message ? <p role={message.ok ? 'status' : 'alert'} className={message.ok ? TYPE.bodyStrong : `${TYPE.bodyStrong} text-fail`}>{message.text}</p> : null}
    </div>
  );
}

function Employees() {
  const [portal, setPortal] = useState<'' | 'sales' | 'purchasing' | 'admin' | 'marketing'>('');
  const [data, setData] = useState<{ ok: boolean; reason?: string; employees?: Employee[]; note?: string; byPortal?: Record<string, number> } | null>(null);
  useEffect(() => {
    const query = portal ? `?portal=${portal}` : '';
    void fetch(`/api/sales/employees${query}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'The roster could not be read.' }));
  }, [portal]);
  if (!data) return <SkeletonBlock label="Loading." />;
  if (!data.ok) return <p className={`rounded-card border border-hairline/60 bg-clinical p-5 shadow-card ${TYPE.bodyStrong}`}>{data.reason ?? 'The roster could not be read.'}</p>;
  const list = data.employees ?? [];
  return (
    <section className="flex flex-col gap-4">
      <TileTitle icon={Users}>Employees</TileTitle>
      <p className={TYPE.intro}>{data.note}</p>
      <div className="flex flex-wrap gap-2">
        {(['', 'sales', 'purchasing', 'admin', 'marketing'] as const).map((item) => (
          <button key={item || 'all'} type="button" aria-pressed={portal === item} onClick={() => setPortal(item)} className={`min-h-[44px] border px-3 py-2 text-body-s ${portal === item ? 'border-ink bg-ink text-inverse' : 'border-hairline bg-clinical text-primary'}`}>
            {item === '' ? 'All portals' : item}{data.byPortal && item ? ` (${data.byPortal[item] ?? 0})` : ''}
          </button>
        ))}
      </div>
      {list.length === 0 ? <EmptyState icon={Users}>No staff found.</EmptyState> : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => (
            <li key={e.email ?? e.roles.join()} className={`${BENTO_TILE} flex flex-col gap-4 p-5 hover:border-cedar/30 hover:shadow-lift motion-safe:transition motion-safe:duration-hover motion-safe:hover:-translate-y-0.5 md:p-6`}>
              <div className="flex items-start gap-3">
                <Avatar name={e.name ?? e.email ?? ''} />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className={TYPE.title}>{e.name ?? <span className="text-tertiary">Not recorded</span>}</p>
                  <p className={`break-all ${TYPE.body}`}>{e.email ?? <span className="text-tertiary">Address not readable</span>}</p>
                </div>
                <span className="ml-auto"><Chip tone={e.status === 'revoked' ? 'fail' : 'pass'}>{e.status === 'revoked' ? 'Revoked' : 'Active'}</Chip></span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <div className="flex flex-col gap-1"><dt className={TYPE.meta}>Role</dt><dd className={TYPE.bodyStrong}>{e.roles.length ? e.roles.join(', ') : 'No portal role'}</dd></div>
                <div className="flex flex-col gap-1"><dt className={TYPE.meta}>Accounts</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{e.accounts === null ? <span className="text-tertiary">Not read</span> : e.accounts}</dd></div>
                <div className="col-span-2 flex flex-col gap-1.5"><dt className={TYPE.meta}>Portal access</dt><dd className="flex flex-wrap gap-1.5">{e.portals.length ? e.portals.map((p) => <Chip key={p.label} tone={p.built ? 'cedar' : 'neutral'} dot={false}>{`${p.label}${p.built ? '' : ' (not built yet)'}`}</Chip>) : <span className={TYPE.bodyStrong}>None</span>}</dd></div>
                <div className="col-span-2 flex flex-col gap-1"><dt className={TYPE.meta}>Last sign-in</dt><dd className={`${TYPE.bodyStrong} tabular-nums`}>{e.lastSignInAt ? e.lastSignInAt.slice(0, 10) : <span className="text-tertiary">Not recorded</span>}</dd></div>
              </dl>
              {e.status === 'active' && e.email ? <InviteActions email={e.email} /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type ReportsBody = { ok: boolean; reason?: string; funnel?: { stage: string; label: string; count: number; forecastCents: number }[]; agedOpenOpportunities?: number; workload?: { ownerActor: string; openTasks: number }[]; accounts?: number; truncated?: boolean; note?: string };

// Sales reporting: the desk's funnel, aged deals and workload, CedarGrowth only.
function Reports() {
  const [data, setData] = useState<ReportsBody | null>(null);
  useEffect(() => {
    void fetch('/api/sales/reports', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'Reports could not be read.' }));
  }, []);
  if (!data) return <SkeletonBlock label="Loading." />;
  if (!data.ok) return <p className={`rounded-card border border-hairline/60 bg-clinical p-5 shadow-card ${TYPE.bodyStrong}`}>{data.reason ?? 'Reports could not be read.'}</p>;
  const funnel = data.funnel ?? [];
  const most = Math.max(...funnel.map((f) => f.count), 1);
  return (
    <div className={BENTO_GRID}>
      <section className={`${tile} md:col-span-6 xl:col-span-8`}>
        <TileTitle icon={TrendingUp}>Pipeline by stage</TileTitle>
        <div className="flex flex-col">
          {funnel.map((f) => <StatRow key={f.stage} label={f.label} value={`${f.count} · ${money(f.forecastCents)} forecast`} share={(f.count / most) * 100} />)}
          <StatRow label="Open deals past expected close" value={data.agedOpenOpportunities ?? 0} />
          <StatRow label="Invoiced / paid" value="Not connected" />
        </div>
      </section>
      <section className={`${tile} md:col-span-6 xl:col-span-4`}>
        <TileTitle icon={CheckSquare}>Open tasks by owner</TileTitle>
        {(data.workload ?? []).length === 0 ? <Empty text="No open tasks." /> : (
          <div className="flex flex-col">
            {(data.workload ?? []).map((w) => <StatRow key={w.ownerActor} label={w.ownerActor} value={w.openTasks} />)}
          </div>
        )}
      </section>
      <p className={`${TYPE.meta} md:col-span-6 xl:col-span-12`}>{data.note}{data.truncated ? ' The CRM export hit its row cap; counts may be low.' : ''}</p>
    </div>
  );
}

type AccountRow = { id: string; displayName: string; city: string | null; assignedRep?: string | null; stageLabel: string; followUpOn: string | null; wave: number | null; priority: string | null; lastTouchAt: string | null };
type SortKey = 'displayName' | 'city' | 'assignedRep' | 'stageLabel' | 'followUpOn' | 'lastTouchAt';

// Current accounts: every CedarGrowth account (admins see all reps), from the
// same read the Sales portal uses.
function Accounts() {
  const [data, setData] = useState<{ ok: boolean; reason?: string; accounts?: AccountRow[] } | null>(null);
  const [q, setQ] = useState('');
  // View-only: sorts the accounts already loaded.
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null);
  useEffect(() => {
    void fetch('/api/sales/today', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'Accounts could not be read.' }));
  }, []);
  if (!data) return <SkeletonBlock label="Loading." />;
  if (!data.ok) return <p className={`rounded-card border border-hairline/60 bg-clinical p-5 shadow-card ${TYPE.bodyStrong}`}>{data.reason ?? 'Accounts could not be read.'}</p>;
  const needle = q.trim().toLowerCase();
  const filtered = (data.accounts ?? []).filter((a) => !needle || `${a.displayName} ${a.city ?? ''} ${a.assignedRep ?? ''}`.toLowerCase().includes(needle));
  const list = sort
    ? [...filtered].sort((x, y) => {
      const xv = String(x[sort.key] ?? '');
      const yv = String(y[sort.key] ?? '');
      // Empty values sort last in either direction.
      if (!xv !== !yv) return xv ? -1 : 1;
      return sort.dir === 'asc' ? xv.localeCompare(yv) : yv.localeCompare(xv);
    })
    : filtered;
  const head = (key: SortKey, label: string) => <SortHead key={key} label={label} active={sort?.key === key} dir={sort?.dir ?? 'asc'} onSort={() => setSort(sort?.key === key ? (sort.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' })} />;
  return (
    <section className={tile}>
      <TileTitle icon={Store}>{`Current accounts (${(data.accounts ?? []).length})`}</TileTitle>
      <label className="relative block max-w-md">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tertiary" />
        <input aria-label="Filter accounts" placeholder="Filter by name, city or rep" className={`${input} w-full pl-9`} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {list.length === 0 ? <EmptyState icon={Search}>No accounts match.</EmptyState> : (
        <div className={TABLE_FRAME}>
          <table className={TABLE}>
            <thead><tr>{head('displayName', 'Account')}{head('city', 'City')}{head('assignedRep', 'Rep')}{head('stageLabel', 'Stage')}<th scope="col" className="bg-parchment/70 px-4 py-3 text-left text-caption font-medium text-tertiary">Wave / priority</th>{head('followUpOn', 'Follow-up')}{head('lastTouchAt', 'Last touch')}</tr></thead>
            <tbody>
              {list.slice(0, 300).map((a) => (
                <tr key={a.id} className={TR}>
                  <td className={TD_STRONG}>{a.displayName}</td>
                  <td className={TD}>{a.city ?? '–'}</td>
                  <td className={TD}>{a.assignedRep ?? 'Unassigned'}</td>
                  <td className={TD}><Chip tone={stageTone(a.stageLabel.toLowerCase().replace(/ /g, '_'))}>{a.stageLabel}</Chip></td>
                  <td className={`${TD} tabular-nums`}><span className="flex flex-wrap items-center gap-1.5">{a.wave ?? '–'} / {a.priority ? <Chip tone={priorityTone(a.priority)}>{a.priority}</Chip> : '–'}</span></td>
                  <td className={`${TD} tabular-nums`}>{a.followUpOn ?? '–'}</td>
                  <td className={`${TD} tabular-nums`}>{a.lastTouchAt ? a.lastTouchAt.slice(0, 10) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > 300 ? <p className={TYPE.meta}>Showing the first 300. Use the filter or the Sales portal for the rest.</p> : null}
    </section>
  );
}
