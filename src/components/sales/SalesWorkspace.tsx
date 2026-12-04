'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { DeskTab, type DeskTabName } from './DeskTab';
import { TargetsPanel } from './TargetsPanel';
import { NotificationsPanel, ThresholdSignoff, alertTabLabel, useAlertCount } from './ManagerTools';
import { ACCOUNT_STAGES, ACCOUNT_STAGE_LABEL, UPDATE_CHANNELS, CHANNEL_LABEL, UPDATE_OUTCOMES } from '@/lib/sales/stages';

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

const btn = 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase';
const input = 'min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';

async function post(path: string, body: Record<string, unknown>) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }));
  return json as Record<string, unknown>;
}

export function SalesWorkspace({ scope }: { scope: 'all' | 'own' }) {
  const [tab, setTab] = useState<Tab>('today');
  const manager = scope === 'all';
  const [alertCount, reloadCount] = useAlertCount(manager);
  const [data, setData] = useState<TodayBody | null>(null);
  const [market, setMarket] = useState<MarketRow[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/sales/today', { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'Sales data could not be read.' }))) as TodayBody);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (tab !== 'market' || market) return;
    void fetch('/api/sales/market', { cache: 'no-store' }).then((r) => r.json()).then((body) => setMarket(Array.isArray(body.ranked) ? (scope === 'own' ? body.ranked : body.ranked.filter((row: { account: unknown }) => row.account).map((row: { account: { id: string; displayName: string; priority: string | null }; tier: number; why: string; momentum: string }) => ({ accountId: row.account.id, displayName: row.account.displayName, city: null, priority: row.account.priority, tier: row.tier, why: row.why, trend: row.momentum }))) : []));
  }, [tab, market, scope]);

  if (!data) return <p className="text-body-m text-secondary">Loading your accounts.</p>;
  const salesError = !data.ok && !DESK_TABS.includes(tab) && !MANAGER_TABS.includes(tab) && tab !== 'targets' ? (
    <section className="border border-hairline bg-clinical p-4">
      <p className="text-body-m text-primary">{data.reason ?? 'Sales data could not be read.'}</p>
      {data.detail === 'schema_absent' ? <p className="text-caption text-secondary">The Sales tables arrive with migration 0150. Nothing is missing from your accounts.</p> : null}
    </section>
  ) : null;
  const accounts = data.ok ? data.accounts ?? [] : [];
  const current = accounts.find((row) => row.id === editing) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Sales views" className="flex flex-wrap gap-2">
        {TABS.filter((item) => manager || !MANAGER_TABS.includes(item)).map((item) => (
          <button key={item} type="button" onClick={() => setTab(item)} aria-pressed={tab === item} className={`${btn} ${tab === item ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>
            {item === 'alerts' ? alertTabLabel(alertCount) : item === 'targets' && !manager ? 'My target' : TAB_LABEL[item]}{item === 'in-contact' && (data.inContact?.length ?? 0) > 0 ? ` (${data.inContact?.length})` : ''}
          </button>
        ))}
        <Link href="/sales/field" className={`${btn} border-hairline text-primary`}>Field app and Maps stops</Link>
      </nav>
      {message ? <p role="status" className="border border-hairline bg-clinical p-3 text-body-s text-primary">{message}</p> : null}
      {salesError}
      {DESK_TABS.includes(tab) ? <DeskTab tab={tab as DeskTabName} scope={scope} /> : null}
      {tab === 'targets' ? <TargetsPanel /> : null}
      {manager && tab === 'alerts' ? <NotificationsPanel onChange={reloadCount} /> : null}
      {manager && tab === 'thresholds' ? <ThresholdSignoff /> : null}
      {current ? (
        <UpdateForm account={current} onDone={async (text) => { setEditing(null); setMessage(text); await load(); }} onCancel={() => setEditing(null)} />
      ) : null}

      {data.ok && tab === 'today' ? (
        <section className="flex flex-col gap-3">
          <p className="text-caption text-secondary">Follow-ups due, accounts gone quiet, then priority targets not contacted yet.</p>
          {(data.today ?? []).length === 0 ? <p className="text-body-m text-secondary">Nothing due today.</p> : null}
          <ul className="flex flex-col gap-2">
            {(data.today ?? []).map((item) => (
              <li key={`${item.accountId}-${item.reason}`} className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-clinical p-3">
                <div className="flex flex-col gap-1">
                  <p className="text-body-m text-primary">{item.displayName}{item.city ? `, ${item.city}` : ''}</p>
                  <p className="font-mono text-specimen uppercase text-tertiary">{item.detail}{item.priority ? ` · Priority ${item.priority}` : ''}</p>
                  <p className="text-caption text-secondary">Next: {item.nextAction}</p>
                </div>
                <button type="button" className={`${btn} border-ink text-primary`} onClick={() => setEditing(item.accountId)}>Update</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.ok && tab === 'accounts' ? (
        <section className="flex flex-col gap-2">
          {accounts.length === 0 ? <p className="text-body-m text-secondary">{scope === 'own' ? 'No accounts are assigned to you yet. The sales manager assigns them.' : 'No CedarGrowth accounts yet.'}</p> : null}
          <ul className="flex flex-col gap-2">
            {accounts.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-clinical p-3">
                <div className="flex flex-col gap-1">
                  <p className="text-body-m text-primary">{row.displayName}{row.city ? `, ${row.city}` : ''}</p>
                  <p className="font-mono text-specimen uppercase text-tertiary">
                    {row.stageLabel}{row.wave ? ` · Wave ${row.wave}` : ''}{row.priority ? ` · Priority ${row.priority === 'verify_open' ? 'verify open' : row.priority}` : ''}{row.followUpOn ? ` · Follow up ${row.followUpOn}` : ''}{scope === 'all' && row.assignedRep ? ` · ${row.assignedRep}` : ''}
                  </p>
                  <p className="text-caption text-secondary">Next: {row.nextAction}</p>
                  <p className="text-caption text-tertiary">Why: {row.why}</p>
                </div>
                <button type="button" className={`${btn} border-ink text-primary`} onClick={() => setEditing(row.id)}>Update</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.ok && tab === 'in-contact' ? <InContactTab rows={data.inContact ?? []} scope={scope} onMessage={setMessage} /> : null}

      {data.ok && tab === 'market' ? (
        <section className="flex flex-col gap-2">
          {!data.marketReviewed ? <p className="text-caption text-secondary">No reviewed market data yet. Store-level sales stay hidden until Hoodie provenance is confirmed and the file is published by a named approver.</p> : null}
          {market === null ? <p className="text-body-m text-secondary">Loading.</p> : null}
          <ol className="flex flex-col gap-2">
            {(market ?? []).map((row, index) => (
              <li key={row.accountId} className="flex flex-col gap-1 border border-hairline bg-clinical p-3">
                <p className="text-body-m text-primary">{index + 1}. {row.displayName}</p>
                <p className="font-mono text-specimen uppercase text-tertiary">Tier {row.tier}{row.priority ? ` · Priority ${row.priority}` : ''}{row.trend !== 'unknown' ? ` · ${row.trend}` : ''}</p>
                <p className="text-caption text-secondary">{row.why}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

function InContactTab({ rows, scope, onMessage }: { rows: InContact[]; scope: 'all' | 'own'; onMessage: (text: string) => void }) {
  const [license, setLicense] = useState('');
  const [check, setCheck] = useState<Record<string, unknown> | null>(null);
  return (
    <section className="flex flex-col gap-4">
      <p className="text-caption text-secondary">
        {scope === 'own' ? 'Accounts where another rep has also been in contact. Nick and Gary are alerted (queued in the CRM; email is not configured yet).' : 'Open crossover alerts across reps.'}
      </p>
      {rows.length === 0 ? <p className="text-body-m text-secondary">No other rep is in contact with your accounts.</p> : null}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={`${row.accountId}-${row.otherRep}`} className="border border-hairline bg-clinical p-3">
            <p className="text-body-m text-primary">{row.accountLabel}</p>
            <p className="text-caption text-secondary">Already in contact: {row.otherRep}{row.workingRep ? ` (and ${row.workingRep})` : ''} · since {row.since}</p>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-col gap-2 border border-hairline bg-clinical p-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setCheck(await post('/api/sales/contact-check', { license }));
        }}
      >
        <label className="font-mono text-specimen uppercase text-tertiary" htmlFor="license-check">Before you contact a store, check its license number</label>
        <div className="flex flex-wrap gap-2">
          <input id="license-check" className={input} value={license} onChange={(e) => setLicense(e.target.value)} placeholder="OCM-…" maxLength={64} />
          <button type="submit" className={`${btn} border-ink text-primary`}>Check</button>
        </div>
        {check ? (
          <div className="text-body-s text-primary">
            {check.status === 'other_rep' ? (
              <>
                <p>Already in contact: {String(check.otherRep)}.</p>
                {check.recorded ? <p className="text-caption text-secondary">Recorded. Nick and Gary are alerted (queued).</p> : (
                  <button type="button" className={`${btn} mt-2 border-hairline text-primary`} onClick={async () => { const res = await post('/api/sales/contact-check', { license, record: true }); setCheck(res); if (res.recorded) onMessage('Recorded. Nick and Gary are alerted (queued).'); }}>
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
      className="flex w-full max-w-editorial flex-col gap-3 border border-ink bg-clinical p-4"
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
      <p className="font-mono text-specimen uppercase text-tertiary">Update · {account.displayName}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="How you were in touch">
        {UPDATE_CHANNELS.map((item) => (
          <button key={item} type="button" aria-pressed={channel === item} onClick={() => setChannel(item)} className={`${btn} ${channel === item ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>{CHANNEL_LABEL[item]}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5" role="group" aria-label="What happened">
        {UPDATE_OUTCOMES.map((item) => (
          <button key={item.key} type="button" aria-pressed={outcome === item.key} onClick={() => setOutcome(item.key)} className={`${btn} ${outcome === item.key ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}>{item.label}</button>
        ))}
      </div>
      <textarea className={input} rows={2} maxLength={1000} placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <details>
        <summary className="font-mono text-specimen uppercase text-tertiary">Change stage, follow-up or next step</summary>
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
          <select className={input} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Account stage">
            <option value="">Stage from outcome</option>
            {ACCOUNT_STAGES.map((item) => <option key={item} value={item}>{ACCOUNT_STAGE_LABEL[item]}</option>)}
          </select>
          <input className={input} type="date" value={followUpOn} onChange={(e) => setFollowUpOn(e.target.value)} aria-label="Follow-up date" />
          <input className={input} maxLength={200} placeholder="Next step" value={nextStep} onChange={(e) => setNextStep(e.target.value)} />
        </div>
      </details>
      {error ? <p role="alert" className="text-body-s text-primary">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !outcome} className={`${btn} border-ink bg-ink text-inverse disabled:opacity-50`}>{busy ? 'Saving' : 'Save update'}</button>
        <button type="button" onClick={onCancel} className={`${btn} border-hairline text-primary`}>Cancel</button>
      </div>
    </form>
  );
}
