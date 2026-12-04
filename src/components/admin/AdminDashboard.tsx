'use client';

// Admin bento dashboard (Dashboard, Targets, Reports, Accounts, Alerts,
// Threshold sign-off and Employees tabs). Every number comes from
// /api/sales/overview, which counts rows already in the CRM. A panel whose
// source cannot be read says so; nothing is filled in.

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AdminSales } from '@/components/sales/AdminSales';
import { TargetsPanel } from '@/components/sales/TargetsPanel';
import { NotificationsPanel, ThresholdSignoff, alertTabLabel, useAlertCount } from '@/components/sales/ManagerTools';
import type { Employee } from '@/lib/admin/employees';
import type { Overview, Section } from '@/lib/admin/overview';

const btn = 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase';
const card = 'flex flex-col gap-3 border border-hairline bg-clinical p-4';
const h2 = 'font-mono text-specimen uppercase tracking-specimen text-tertiary';
const big = 'font-display text-heading-m-m md:text-heading-m text-primary';
const row = 'flex items-baseline justify-between gap-3 border-t border-hairline pt-1 text-caption';

type Tab = 'dashboard' | 'targets' | 'reports' | 'accounts' | 'alerts' | 'thresholds' | 'employees';
const TABS: readonly Tab[] = ['dashboard', 'targets', 'reports', 'accounts', 'alerts', 'thresholds', 'employees'];
const TAB_LABEL: Record<Exclude<Tab, 'alerts'>, string> = { dashboard: 'Dashboard', targets: 'Targets', reports: 'Sales reporting', accounts: 'Current accounts', thresholds: 'Threshold sign-off', employees: 'Employees' };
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

function Panel<T>({ title, section, className = '', children }: { title: string; section: Section<T> | undefined; className?: string; children: (value: T) => React.ReactNode }) {
  return (
    <section className={`${card} ${className}`}>
      <h2 className={h2}>{title}</h2>
      {!section ? <p className="text-body-s text-secondary">Loading.</p> : section.available ? children(section.value) : <p className="text-body-s text-secondary">{section.reason}</p>}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-caption text-secondary">{text}</p>;
}

export function AdminDashboard({ purchasingBuilt }: { purchasingBuilt: boolean }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [alertCount, reloadCount] = useAlertCount();
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Admin views" className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button key={item} type="button" aria-pressed={tab === item} onClick={() => setTab(item)} className={`${btn} ${tab === item ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>
            {item === 'alerts' ? alertTabLabel(alertCount) : TAB_LABEL[item]}
          </button>
        ))}
      </nav>
      {tab === 'dashboard' ? <Dashboard purchasingBuilt={purchasingBuilt} onOpen={setTab} alertCount={alertCount} /> : null}
      {tab === 'targets' ? <TargetsPanel /> : null}
      {tab === 'reports' ? <Reports /> : null}
      {tab === 'accounts' ? <Accounts /> : null}
      {tab === 'alerts' ? <NotificationsPanel onChange={reloadCount} /> : null}
      {tab === 'thresholds' ? <ThresholdSignoff /> : null}
      {tab === 'employees' ? <Employees /> : null}
    </div>
  );
}

function Dashboard({ purchasingBuilt, onOpen, alertCount }: { purchasingBuilt: boolean; onOpen: (tab: Tab) => void; alertCount: number | null }) {
  const [data, setData] = useState<{ ok: boolean; reason?: string; overview?: Overview } | null>(null);
  useEffect(() => {
    void fetch('/api/sales/overview', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'The dashboard could not be read.' }));
  }, []);
  const o = data?.overview;
  if (data && !data.ok) return <p className="border border-hairline bg-clinical p-4 text-body-m text-primary">{data.reason ?? 'The dashboard could not be read.'}</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6">
        <Panel title="Current accounts" section={o?.accounts}>
          {(v) => (
            <>
              <p className={big}>{v.byStatus.active ?? 0}</p>
              <p className="text-caption text-secondary">active of {v.total} CedarGrowth accounts</p>
              {v.byStage.length === 0 ? <Empty text="No account stages recorded yet." /> : v.byStage.map((s) => <p key={s.stage} className={row}><span>{s.label}</span><span>{s.count}</span></p>)}
              {v.noStage > 0 ? <p className={row}><span>No stage yet</span><span>{v.noStage}</span></p> : null}
            </>
          )}
        </Panel>

        <Panel title="Prospects" section={o?.prospects}>
          {(v) => (
            <>
              <p className={big}>{v.total}</p>
              <p className="text-caption text-secondary">prospects{v.total > 0 ? `, ${v.neverTouched} not contacted yet` : ''}</p>
              {v.byWave.map((w) => <p key={w.wave} className={row}><span>{w.wave}</span><span>{w.count}</span></p>)}
              {v.byPriority.map((p) => <p key={p.priority} className={row}><span>Priority {p.priority}</span><span>{p.count}</span></p>)}
              {v.total === 0 ? <Empty text="No prospects in the CRM yet." /> : null}
            </>
          )}
        </Panel>

        <Panel title="Sales reporting" section={o?.sales} className="md:col-span-2 2xl:col-span-4">
          {(v) => (
            <>
              <div className="flex flex-wrap gap-6">
                <div><p className={big}>{v.activityLast7}</p><p className="text-caption text-secondary">activities, last 7 days</p></div>
                <div><p className={big}>{v.activityLast30}</p><p className="text-caption text-secondary">activities, last 30 days{v.activityTruncated ? ' (export capped)' : ''}</p></div>
                <div><p className={big}>{v.wonLast30}</p><p className="text-caption text-secondary">deals won, last 30 days</p></div>
              </div>
              <p className="text-caption text-tertiary">Deals by stage. Amounts are forecasts entered on deals, not invoiced revenue; Nabis invoices.</p>
              {v.deals.every((d) => d.count === 0) ? <Empty text="No deals recorded yet." /> : v.deals.filter((d) => d.count > 0).map((d) => (
                <p key={d.stage} className={row}><span>{d.label}</span><span>{d.count}{d.forecastCents > 0 ? ` · ${money(d.forecastCents)} forecast` : ''}</span></p>
              ))}
            </>
          )}
        </Panel>

        <Panel title="Target sales" section={o?.targets} className="md:col-span-2 lg:col-span-3 2xl:col-span-5">
          {(v) => (
            <>
              <p className="text-caption text-secondary">{v.note}</p>
              {v.reps.length === 0 ? <Empty text="No reps have accounts yet." /> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-caption">
                    <thead className="font-mono uppercase text-tertiary"><tr><th className="p-2">Rep</th><th className="p-2">Accounts</th><th className="p-2">Active</th><th className="p-2">Prospects</th><th className="p-2">Open tasks</th><th className="p-2">Last touch</th><th className="p-2">Target</th></tr></thead>
                    <tbody>
                      {v.reps.map((r) => (
                        <tr key={r.rep} className="border-t border-hairline">
                          <td className="p-2 text-primary">{r.rep}</td><td className="p-2">{r.accounts}</td><td className="p-2">{r.active}</td><td className="p-2">{r.prospects}</td><td className="p-2">{r.openTasks}</td>
                          <td className="p-2">{r.lastTouchAt ? r.lastTouchAt.slice(0, 10) : '–'}</td><td className="p-2 text-tertiary">See Targets tab</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel title="Tasks" section={o?.tasks}>
          {(v) => (
            <>
              <p className={big}>{v.open}</p>
              <p className="text-caption text-secondary">open tasks</p>
              <p className={row}><span>Overdue</span><span>{v.overdue}</span></p>
              <p className={row}><span>Due today</span><span>{v.dueToday}</span></p>
              <p className={row}><span>No due date</span><span>{v.noDate}</span></p>
            </>
          )}
        </Panel>

        <Panel title="Regions" section={o?.regions} className="md:col-span-2">
          {(v) => (v.length === 0 ? <Empty text="No accounts with a county yet." /> : (
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {v.map((r) => <p key={r.region} className={row}><span>{r.region}</span><span>{r.accounts}{r.active ? ` · ${r.active} active` : ''}</span></p>)}
            </div>
          ))}
        </Panel>

        <Panel title="Alerts" section={o?.alerts}>
          {(v) => (
            <>
              <p className={big}>{v.queued}</p>
              <p className="text-caption text-secondary">two-reps-on-one-account alerts waiting; {v.acknowledged} acknowledged. Nothing is emailed.</p>
            </>
          )}
        </Panel>

        <Panel title="Import review queue" section={o?.imports}>
          {(v) => (
            <>
              <p className={big}>{v.reviewOpen}</p>
              <p className="text-caption text-secondary">rows waiting for review</p>
              <p className={row}><span>Files staged</span><span>{v.staged}</span></p>
              <p className={row}><span>Published</span><span>{v.published}</span></p>
              <p className={row}><span>Rejected</span><span>{v.rejected}</span></p>
            </>
          )}
        </Panel>

        <GenomicsTile />

        <section className={card}>
          <h2 className={h2}>Connections</h2>
          {!o ? <p className="text-body-s text-secondary">Loading.</p> : (
            <>
              <p className={row}><span>Hoodie</span><span className="text-right">{o.connections.hoodie.label}</span></p>
              <p className={row}><span>Canix</span><span className="text-right">{o.connections.canix.label}</span></p>
            </>
          )}
        </section>

        <section className={card}>
          <h2 className={h2}>Portals</h2>
          <Link href="/sales" className="text-body-s text-primary underline">Sales</Link>
          {purchasingBuilt ? <Link href="/purchasing" className="text-body-s text-primary underline">Purchasing</Link> : <p className="text-caption text-tertiary">Purchasing: not built yet</p>}
          <Link href="/admin" className="text-body-s text-primary underline">Admin</Link>
          <Link href="/marketing" className="text-body-s text-primary underline">Marketing</Link>
          <Link href="/admin/crm" prefetch={false} className="text-body-s text-primary underline">Full CRM desk</Link>
          <p className="text-caption text-tertiary">The desk opens for staff with a desk grant. Reporting and accounts are also here, under their own tabs.</p>
          {DESK_VIEWS.map((v) => <Link key={v.wing} href={`/admin/crm?wing=${v.wing}`} prefetch={false} className="text-caption text-primary underline">{v.label}</Link>)}
        </section>

        <section className={card}>
          <h2 className={h2}>Manager tools</h2>
          <button type="button" className={`${btn} border-hairline text-left text-primary`} onClick={() => onOpen('alerts')}>{alertTabLabel(alertCount)}</button>
          <button type="button" className={`${btn} border-hairline text-left text-primary`} onClick={() => onOpen('thresholds')}>Threshold sign-off</button>
          <button type="button" className={`${btn} border-hairline text-left text-primary`} onClick={() => onOpen('targets')}>Targets</button>
          <button type="button" className={`${btn} border-hairline text-left text-primary`} onClick={() => onOpen('reports')}>Sales reporting</button>
          <button type="button" className={`${btn} border-hairline text-left text-primary`} onClick={() => onOpen('accounts')}>Current accounts</button>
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
    <section className={card}>
      <h2 className={h2}>Genomics (status only)</h2>
      {!data ? <p className="text-body-s text-secondary">Loading.</p> : !data.ok || !data.available ? <p className="text-body-s text-secondary">{data.reason ?? 'Genomics status could not be read.'}</p> : (
        <>
          <p className={big}>{data.total ?? 0}</p>
          <p className="text-caption text-secondary">kits tracked</p>
          {(data.byStatus ?? []).length === 0 ? <Empty text="No kits recorded yet." /> : (data.byStatus ?? []).map((s) => <p key={s.status} className={row}><span>{s.status}</span><span>{s.count}</span></p>)}
        </>
      )}
      <p className="text-caption text-tertiary">{data?.note ?? 'Counts by status only. Individual results, kits and subjects are never shown here.'}</p>
    </section>
  );
}

function Employees() {
  const [data, setData] = useState<{ ok: boolean; reason?: string; employees?: Employee[]; note?: string } | null>(null);
  useEffect(() => {
    void fetch('/api/sales/employees', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'The roster could not be read.' }));
  }, []);
  if (!data) return <p className="text-body-m text-secondary">Loading.</p>;
  if (!data.ok) return <p className="border border-hairline bg-clinical p-4 text-body-m text-primary">{data.reason ?? 'The roster could not be read.'}</p>;
  const list = data.employees ?? [];
  return (
    <section className={card}>
      <h2 className={h2}>Employees</h2>
      <p className="text-caption text-secondary">{data.note}</p>
      {list.length === 0 ? <Empty text="No staff found." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-caption">
            <thead className="font-mono uppercase text-tertiary"><tr><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Portal access</th><th className="p-2">Status</th><th className="p-2">Last sign-in</th><th className="p-2">Accounts</th></tr></thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.email ?? e.roles.join()} className="border-t border-hairline align-top">
                  <td className="p-2 text-primary">{e.name ?? <span className="text-tertiary">Not recorded</span>}</td>
                  <td className="p-2">{e.email ?? <span className="text-tertiary">Address not readable</span>}</td>
                  <td className="p-2">{e.roles.length ? e.roles.join(', ') : 'No portal role'}</td>
                  <td className="p-2">{e.portals.length ? e.portals.map((p) => `${p.label}${p.built ? '' : ' (not built yet)'}`).join(', ') : 'None'}</td>
                  <td className={`p-2 ${e.status === 'revoked' ? 'text-fail' : ''}`}>{e.status === 'revoked' ? 'Revoked' : 'Active'}</td>
                  <td className="p-2">{e.lastSignInAt ? e.lastSignInAt.slice(0, 10) : <span className="text-tertiary">Not recorded</span>}</td>
                  <td className="p-2">{e.accounts === null ? <span className="text-tertiary">Not read</span> : e.accounts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
  if (!data) return <p className="text-body-m text-secondary">Loading.</p>;
  if (!data.ok) return <p className="border border-hairline bg-clinical p-4 text-body-m text-primary">{data.reason ?? 'Reports could not be read.'}</p>;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <section className={`${card} md:col-span-2`}>
        <h2 className={h2}>Pipeline by stage</h2>
        {(data.funnel ?? []).map((f) => <p key={f.stage} className={row}><span>{f.label}</span><span>{f.count} · {money(f.forecastCents)} forecast</span></p>)}
        <p className={row}><span>Open deals past expected close</span><span>{data.agedOpenOpportunities ?? 0}</span></p>
        <p className={row}><span>Invoiced / paid</span><span>Not connected</span></p>
      </section>
      <section className={card}>
        <h2 className={h2}>Open tasks by owner</h2>
        {(data.workload ?? []).length === 0 ? <Empty text="No open tasks." /> : (data.workload ?? []).map((w) => <p key={w.ownerActor} className={row}><span>{w.ownerActor}</span><span>{w.openTasks}</span></p>)}
      </section>
      <p className="text-caption text-tertiary md:col-span-3">{data.note}{data.truncated ? ' The CRM export hit its row cap; counts may be low.' : ''}</p>
    </div>
  );
}

type AccountRow = { id: string; displayName: string; city: string | null; assignedRep?: string | null; stageLabel: string; followUpOn: string | null; wave: number | null; priority: string | null; lastTouchAt: string | null };

// Current accounts: every CedarGrowth account (admins see all reps), from the
// same read the Sales portal uses.
function Accounts() {
  const [data, setData] = useState<{ ok: boolean; reason?: string; accounts?: AccountRow[] } | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    void fetch('/api/sales/today', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ ok: false, reason: 'Accounts could not be read.' }));
  }, []);
  if (!data) return <p className="text-body-m text-secondary">Loading.</p>;
  if (!data.ok) return <p className="border border-hairline bg-clinical p-4 text-body-m text-primary">{data.reason ?? 'Accounts could not be read.'}</p>;
  const needle = q.trim().toLowerCase();
  const list = (data.accounts ?? []).filter((a) => !needle || `${a.displayName} ${a.city ?? ''} ${a.assignedRep ?? ''}`.toLowerCase().includes(needle));
  return (
    <section className={card}>
      <h2 className={h2}>Current accounts ({(data.accounts ?? []).length})</h2>
      <input aria-label="Filter accounts" placeholder="Filter by name, city or rep" className="min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length === 0 ? <Empty text="No accounts match." /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-caption">
            <thead className="font-mono uppercase text-tertiary"><tr><th className="p-2">Account</th><th className="p-2">City</th><th className="p-2">Rep</th><th className="p-2">Stage</th><th className="p-2">Wave / priority</th><th className="p-2">Follow-up</th><th className="p-2">Last touch</th></tr></thead>
            <tbody>
              {list.slice(0, 300).map((a) => (
                <tr key={a.id} className="border-t border-hairline align-top">
                  <td className="p-2 text-primary">{a.displayName}</td>
                  <td className="p-2">{a.city ?? '–'}</td>
                  <td className="p-2">{a.assignedRep ?? 'Unassigned'}</td>
                  <td className="p-2">{a.stageLabel}</td>
                  <td className="p-2">{a.wave ?? '–'} / {a.priority ?? '–'}</td>
                  <td className="p-2">{a.followUpOn ?? '–'}</td>
                  <td className="p-2">{a.lastTouchAt ? a.lastTouchAt.slice(0, 10) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > 300 ? <p className="text-caption text-tertiary">Showing the first 300. Use the filter or the Sales portal for the rest.</p> : null}
    </section>
  );
}
