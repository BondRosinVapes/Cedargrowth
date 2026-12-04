'use client';

// One own-scoped desk tab on /sales (Pipeline, Tasks, Contacts, Notes, Batches,
// Prospects). Reads /api/sales/desk; the server applies the own-accounts rule.

import { useCallback, useEffect, useState } from 'react';
import { showingLabel, type Shown } from '@/lib/crm/limits';

export type DeskTabName = 'pipeline' | 'tasks' | 'contacts' | 'notes' | 'batches' | 'prospects';

type AccountOpt = { id: string; displayName: string };
type Row = Record<string, string | number | null | undefined>;
type DeskBody = { ok: boolean; reason?: string; detail?: string; rows?: Row[]; accounts?: AccountOpt[]; stages?: string[]; forecastNote?: string; limits?: Record<string, Shown> };

const btn = 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase';
const input = 'min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';
const STAGE_LABEL: Record<string, string> = { lead: 'Lead', qualification: 'Qualification', licensed_buyer_review: 'Licensed buyer review', proposal: 'Proposal', won: 'Won', lost: 'Lost' };

async function post(body: Record<string, unknown>) {
  const res = await fetch('/api/sales/desk', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }))) as { ok: boolean; reason?: string };
}

function money(cents: unknown): string {
  return typeof cents === 'number' ? `$${Math.round(cents / 100).toLocaleString('en-US')}` : '';
}

const EMPTY: Record<DeskTabName, { own: string; all: string }> = {
  pipeline: { own: 'No open deals on your accounts yet.', all: 'No deals on CedarGrowth accounts yet.' },
  tasks: { own: 'No open tasks on your accounts.', all: 'No open tasks.' },
  contacts: { own: 'No contacts on your accounts yet.', all: 'No contacts yet.' },
  notes: { own: 'No notes on your accounts yet.', all: 'No notes yet.' },
  batches: { own: 'No released batches yet.', all: 'No released batches yet.' },
  prospects: { own: 'No prospects assigned to you yet.', all: 'No prospects yet.' },
};

export function DeskTab({ tab, scope }: { tab: DeskTabName; scope: 'all' | 'own' }) {
  const [data, setData] = useState<DeskBody | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/sales/desk?tab=${tab}`, { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'This tab could not be read.' }))) as DeskBody);
  }, [tab]);

  useEffect(() => { setData(null); setMessage(null); void load(); }, [load]);

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const result = await post(body);
    setBusy(false);
    setMessage(result.ok ? done : result.reason ?? 'That could not be saved.');
    if (result.ok) await load();
    return result.ok;
  }

  if (!data) return <p className="text-body-m text-secondary">Loading.</p>;
  if (!data.ok) return <p className="border border-hairline bg-clinical p-4 text-body-m text-primary">{data.reason ?? 'This tab could not be read.'}</p>;
  const rows = data.rows ?? [];
  const accounts = data.accounts ?? [];
  const rowsCut = showingLabel(data.limits?.rows);
  const accountsCut = showingLabel(data.limits?.accounts);
  const cutNotes = [rowsCut ? `${rowsCut} rows` : null, accountsCut ? `${accountsCut} accounts` : null].filter((v): v is string => !!v);

  return (
    <section className="flex flex-col gap-3">
      {message ? <p role="status" className="border border-hairline bg-clinical p-3 text-body-s text-primary">{message}</p> : null}
      {tab === 'pipeline' && data.forecastNote ? <p className="text-caption text-secondary">{data.forecastNote}</p> : null}
      {cutNotes.length > 0 ? <p role="status" className="text-caption text-secondary">{cutNotes.join('. ')}.</p> : null}
      {tab === 'batches' ? <p className="text-caption text-secondary">Released batches you can offer. Lab files stay in the CRM desk.</p> : null}
      <AddForm tab={tab} accounts={accounts} scope={scope} busy={busy} onSubmit={act} />
      {rows.length === 0 ? <p className="text-body-m text-secondary">{EMPTY[tab][scope]}</p> : null}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={String(row.id)} className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-clinical p-3">
            <RowView tab={tab} row={row} scope={scope} />
            {tab === 'tasks' ? (
              <button type="button" disabled={busy} className={`${btn} border-ink text-primary`} onClick={() => void act({ action: 'complete_task', taskId: row.id }, 'Task marked done.')}>Done</button>
            ) : null}
            {tab === 'pipeline' ? (
              <label className="flex items-center gap-2 text-caption text-secondary">
                Stage
                <select className={input} disabled={busy} value={String(row.stage)} onChange={(e) => void act({ action: 'move_deal', dealId: row.id, stage: e.target.value }, 'Deal moved.')}>
                  {(data.stages ?? []).map((stage) => <option key={stage} value={stage}>{STAGE_LABEL[stage] ?? stage}</option>)}
                </select>
              </label>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RowView({ tab, row, scope }: { tab: DeskTabName; row: Row; scope: 'all' | 'own' }) {
  const meta = 'font-mono text-specimen uppercase text-tertiary';
  if (tab === 'pipeline') {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-body-m text-primary">{row.name}</p>
        <p className={meta}>{row.accountName} · {row.stageLabel}{row.forecastCents ? ` · Forecast ${money(row.forecastCents)}` : ''}{row.expectedCloseOn ? ` · Close ${row.expectedCloseOn}` : ''}</p>
        {row.nextAction ? <p className="text-caption text-secondary">Next: {row.nextAction}{row.nextActionOn ? ` (${row.nextActionOn})` : ''}</p> : null}
      </div>
    );
  }
  if (tab === 'tasks') {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-body-m text-primary">{row.title}</p>
        <p className={meta}>{row.accountName || 'No account'}{row.dueOn ? ` · Due ${row.dueOn}` : ''}</p>
      </div>
    );
  }
  if (tab === 'contacts') {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-body-m text-primary">{row.name}{row.title ? `, ${row.title}` : ''}</p>
        <p className={meta}>{row.accountName}{row.preference === 'do_not_contact' ? ' · Do not contact' : ''}</p>
        <p className="text-caption text-secondary">{[row.email, row.phone].filter(Boolean).join(' · ')}</p>
      </div>
    );
  }
  if (tab === 'notes') {
    return (
      <div className="flex flex-col gap-1">
        <p className={meta}>{row.accountName} · {String(row.createdAt ?? '').slice(0, 10)}</p>
        <p className="whitespace-pre-wrap text-body-s text-primary">{row.body}</p>
      </div>
    );
  }
  if (tab === 'batches') {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-body-m text-primary">{row.product} · {row.batchNumber}</p>
        <p className={meta}>{row.labName ? `Lab ${row.labName}` : 'Lab not recorded'}{row.testedOn ? ` · Tested ${row.testedOn}` : ''}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body-m text-primary">{row.displayName}{row.city ? `, ${row.city}` : ''}</p>
      <p className={meta}>Prospect{scope === 'all' && row.assignedRep ? ` · ${row.assignedRep}` : ''}</p>
    </div>
  );
}

function AddForm({ tab, accounts, scope, busy, onSubmit }: { tab: DeskTabName; accounts: AccountOpt[]; scope: 'all' | 'own'; busy: boolean; onSubmit: (body: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  if (tab === 'batches') return null;
  const needsAccount = tab !== 'prospects';
  if (needsAccount && accounts.length === 0) return null;
  const label = { pipeline: 'Add deal', tasks: 'Add task', contacts: 'Add contact', notes: 'Add note', prospects: 'Add prospect' }[tab];
  const set = (key: string) => (e: { target: { value: string } }) => setFields((f) => ({ ...f, [key]: e.target.value }));
  if (!open) return <div><button type="button" className={`${btn} border-ink text-primary`} onClick={() => setOpen(true)}>{label}</button></div>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const action = { pipeline: 'add_deal', tasks: 'add_task', contacts: 'add_contact', notes: 'add_note', prospects: 'add_prospect' }[tab as Exclude<DeskTabName, 'batches'>];
    const ok = await onSubmit({ action, ...fields, accountId: fields.accountId ?? accounts[0]?.id }, `${label.replace('Add ', '')[0].toUpperCase()}${label.replace('Add ', '').slice(1)} saved.`);
    if (ok) { setFields({}); setOpen(false); }
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-editorial flex-col gap-3 border border-hairline bg-clinical p-4">
      {needsAccount ? (
        <label className="flex flex-col gap-1 text-caption text-secondary">Account
          <select className={input} value={fields.accountId ?? accounts[0]?.id} onChange={set('accountId')}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.displayName}</option>)}
          </select>
        </label>
      ) : null}
      {tab === 'pipeline' ? <label className="flex flex-col gap-1 text-caption text-secondary">Deal name<input className={input} required maxLength={160} value={fields.name ?? ''} onChange={set('name')} /></label> : null}
      {tab === 'tasks' ? (
        <>
          <label className="flex flex-col gap-1 text-caption text-secondary">What needs doing<input className={input} required maxLength={160} value={fields.title ?? ''} onChange={set('title')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Due<input type="date" className={input} value={fields.dueOn ?? ''} onChange={set('dueOn')} /></label>
        </>
      ) : null}
      {tab === 'contacts' ? (
        <>
          <label className="flex flex-col gap-1 text-caption text-secondary">Name<input className={input} required maxLength={160} value={fields.name ?? ''} onChange={set('name')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Title<input className={input} maxLength={160} value={fields.title ?? ''} onChange={set('title')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Email<input type="email" className={input} value={fields.email ?? ''} onChange={set('email')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">Phone<input className={input} value={fields.phone ?? ''} onChange={set('phone')} /></label>
        </>
      ) : null}
      {tab === 'notes' ? <label className="flex flex-col gap-1 text-caption text-secondary">Note<textarea className={input} required maxLength={4000} rows={4} value={fields.body ?? ''} onChange={set('body')} /></label> : null}
      {tab === 'prospects' ? (
        <>
          <label className="flex flex-col gap-1 text-caption text-secondary">Store name<input className={input} required maxLength={160} value={fields.displayName ?? ''} onChange={set('displayName')} /></label>
          <label className="flex flex-col gap-1 text-caption text-secondary">City<input className={input} maxLength={120} value={fields.city ?? ''} onChange={set('city')} /></label>
          {scope === 'all' ? <label className="flex flex-col gap-1 text-caption text-secondary">Assign to rep (email, optional)<input type="email" className={input} value={fields.assignedRep ?? ''} onChange={set('assignedRep')} /></label> : <p className="text-caption text-tertiary">New prospects are assigned to you.</p>}
        </>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${btn} border-ink bg-ink text-inverse`}>Save</button>
        <button type="button" className={`${btn} border-hairline text-primary`} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
