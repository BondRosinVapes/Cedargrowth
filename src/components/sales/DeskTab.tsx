'use client';

// One own-scoped desk tab on /sales (Pipeline, Tasks, Contacts, Notes, Batches,
// Prospects). Reads /api/sales/desk; the server applies the own-accounts rule.

import { useCallback, useEffect, useState } from 'react';
import { Briefcase, CheckSquare, Contact, FlaskConical, NotebookPen, UserPlus, type LucideIcon } from 'lucide-react';
import { showingLabel, type Shown } from '@/lib/crm/limits';
import { MODERN_LOOK, TYPE, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, ITEM_CARD, ITEM_GRID } from './look';
import { Chip, CopyButton, EmptyState, NOTICE, SkeletonBlock, Spinner, bentoSpan, stageTone } from './ui';

export type DeskTabName = 'pipeline' | 'tasks' | 'contacts' | 'notes' | 'batches' | 'prospects';

type AccountOpt = { id: string; displayName: string };
type Row = Record<string, string | number | null | undefined>;
type DeskBody = { ok: boolean; reason?: string; detail?: string; rows?: Row[]; accounts?: AccountOpt[]; stages?: string[]; forecastNote?: string; limits?: Record<string, Shown> };

const btn = MODERN_LOOK.btn;
const input = MODERN_LOOK.input;
const EMPTY_ICON: Record<DeskTabName, LucideIcon> = { pipeline: Briefcase, tasks: CheckSquare, contacts: Contact, notes: NotebookPen, batches: FlaskConical, prospects: UserPlus };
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
  // View-only: filters the rows already loaded for this tab. Nothing is requested.
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/sales/desk?tab=${tab}`, { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'This tab could not be read.' }))) as DeskBody);
  }, [tab]);

  useEffect(() => { setData(null); setMessage(null); setQuery(''); void load(); }, [load]);

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const result = await post(body);
    setBusy(false);
    setMessage(result.ok ? done : result.reason ?? 'That could not be saved.');
    if (result.ok) await load();
    return result.ok;
  }

  if (!data) return <SkeletonBlock label="Loading." />;
  if (!data.ok) return <p className={NOTICE}>{data.reason ?? 'This tab could not be read.'}</p>;
  const allRows = data.rows ?? [];
  const needle = query.trim().toLowerCase();
  const rows = needle ? allRows.filter((row) => Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(needle))) : allRows;
  const accounts = data.accounts ?? [];
  const rowsCut = showingLabel(data.limits?.rows);
  const accountsCut = showingLabel(data.limits?.accounts);
  const cutNotes = [rowsCut ? `${rowsCut} rows` : null, accountsCut ? `${accountsCut} accounts` : null].filter((v): v is string => !!v);

  return (
    <section className="flex flex-col gap-4">
      {message ? <p role="status" className={NOTICE}>{message}</p> : null}
      {tab === 'pipeline' && data.forecastNote ? <p className={TYPE.body}>{data.forecastNote}</p> : null}
      {cutNotes.length > 0 ? <p role="status" className={TYPE.body}>{cutNotes.join('. ')}.</p> : null}
      {tab === 'batches' ? <p className={TYPE.body}>Released batches you can offer. Lab files stay in the CRM desk.</p> : null}
      <AddForm tab={tab} accounts={accounts} scope={scope} busy={busy} onSubmit={act} />
      {allRows.length > 6 ? (
        <label className={`flex max-w-md flex-col gap-1.5 ${TYPE.label}`}>Filter this list
          <input type="search" className={input} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      ) : null}
      {allRows.length === 0 ? <EmptyState icon={EMPTY_ICON[tab]}>{EMPTY[tab][scope]}</EmptyState> : null}
      {allRows.length > 0 && rows.length === 0 ? <EmptyState icon={EMPTY_ICON[tab]}>No rows match that filter.</EmptyState> : null}
      <ul className={ITEM_GRID}>
        {rows.map((row, index) => (
          <li key={String(row.id)} className={`${ITEM_CARD} ${bentoSpan(index, rows.length)}`}>
            <RowView tab={tab} row={row} scope={scope} />
            {tab === 'tasks' ? (
              <button type="button" disabled={busy} className={`${btn} ${BTN_OUTLINE}`} onClick={() => void act({ action: 'complete_task', taskId: row.id }, 'Task marked done.')}>Done</button>
            ) : null}
            {tab === 'pipeline' ? (
              <label className={`flex items-center gap-2 ${TYPE.label}`}>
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
  const title = TYPE.title;
  const wrap = 'flex min-w-0 flex-1 flex-col gap-2';
  const chips = 'flex flex-wrap gap-1.5';
  if (tab === 'pipeline') {
    return (
      <div className={wrap}>
        <p className={title}>{row.name}</p>
        <div className={chips}>
          {row.accountName ? <Chip tone="neutral" dot={false}>{row.accountName}</Chip> : null}
          <Chip tone={stageTone(String(row.stage ?? ''))}>{row.stageLabel}</Chip>
          {row.forecastCents ? <Chip tone="pass" dot={false}>Forecast {money(row.forecastCents)}</Chip> : null}
          {row.expectedCloseOn ? <Chip tone="neutral" dot={false}>Close {row.expectedCloseOn}</Chip> : null}
        </div>
        {row.nextAction ? <p className={TYPE.body}>Next: {row.nextAction}{row.nextActionOn ? ` (${row.nextActionOn})` : ''}</p> : null}
      </div>
    );
  }
  if (tab === 'tasks') {
    return (
      <div className={wrap}>
        <p className={title}>{row.title}</p>
        <div className={chips}>
          <Chip tone="neutral" dot={false}>{row.accountName || 'No account'}</Chip>
          {row.dueOn ? <Chip tone="attention">Due {row.dueOn}</Chip> : null}
        </div>
      </div>
    );
  }
  if (tab === 'contacts') {
    return (
      <div className={wrap}>
        <p className={title}>{row.name}{row.title ? `, ${row.title}` : ''}</p>
        <div className={chips}>
          {row.accountName ? <Chip tone="neutral" dot={false}>{row.accountName}</Chip> : null}
          {row.preference === 'do_not_contact' ? <Chip tone="fail">Do not contact</Chip> : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0">
          {row.email ? <span className={`inline-flex items-center gap-1 ${TYPE.body}`}>{row.email}<CopyButton text={String(row.email)} label="email" /></span> : null}
          {row.email && row.phone ? <span aria-hidden="true" className={TYPE.meta}>·</span> : null}
          {row.phone ? <span className={`inline-flex items-center gap-1 ${TYPE.body}`}>{row.phone}<CopyButton text={String(row.phone)} label="phone number" /></span> : null}
        </div>
      </div>
    );
  }
  if (tab === 'notes') {
    return (
      <div className={wrap}>
        <div className={chips}>
          {row.accountName ? <Chip tone="neutral" dot={false}>{row.accountName}</Chip> : null}
          <Chip tone="neutral" dot={false}>{String(row.createdAt ?? '').slice(0, 10)}</Chip>
        </div>
        <p className={`whitespace-pre-wrap ${TYPE.bodyStrong} font-normal`}>{row.body}</p>
      </div>
    );
  }
  if (tab === 'batches') {
    return (
      <div className={wrap}>
        <p className={title}>{row.product} · {row.batchNumber}</p>
        <div className={chips}>
          <Chip tone={row.labName ? 'pass' : 'neutral'}>{row.labName ? `Lab ${row.labName}` : 'Lab not recorded'}</Chip>
          {row.testedOn ? <Chip tone="neutral" dot={false}>Tested {row.testedOn}</Chip> : null}
        </div>
      </div>
    );
  }
  return (
    <div className={wrap}>
      <p className={title}>{row.displayName}{row.city ? `, ${row.city}` : ''}</p>
      <div className={chips}>
        <Chip tone="cedar">Prospect</Chip>
        {scope === 'all' && row.assignedRep ? <Chip tone="neutral" dot={false}>{row.assignedRep}</Chip> : null}
      </div>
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
  if (!open) return <div><button type="button" className={`${btn} ${BTN_PRIMARY}`} onClick={() => setOpen(true)}>{label}</button></div>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const action = { pipeline: 'add_deal', tasks: 'add_task', contacts: 'add_contact', notes: 'add_note', prospects: 'add_prospect' }[tab as Exclude<DeskTabName, 'batches'>];
    const ok = await onSubmit({ action, ...fields, accountId: fields.accountId ?? accounts[0]?.id }, `${label.replace('Add ', '')[0].toUpperCase()}${label.replace('Add ', '').slice(1)} saved.`);
    if (ok) { setFields({}); setOpen(false); }
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-editorial flex-col gap-3 rounded-card border border-hairline/70 bg-clinical p-5 shadow-card md:p-6">
      {needsAccount ? (
        <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Account
          <select className={input} value={fields.accountId ?? accounts[0]?.id} onChange={set('accountId')}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.displayName}</option>)}
          </select>
        </label>
      ) : null}
      {tab === 'pipeline' ? <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Deal name<input className={input} required maxLength={160} value={fields.name ?? ''} onChange={set('name')} /></label> : null}
      {tab === 'tasks' ? (
        <>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>What needs doing<input className={input} required maxLength={160} value={fields.title ?? ''} onChange={set('title')} /></label>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Due<input type="date" className={input} value={fields.dueOn ?? ''} onChange={set('dueOn')} /></label>
        </>
      ) : null}
      {tab === 'contacts' ? (
        <>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Name<input className={input} required maxLength={160} value={fields.name ?? ''} onChange={set('name')} /></label>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Title<input className={input} maxLength={160} value={fields.title ?? ''} onChange={set('title')} /></label>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Email<input type="email" className={input} value={fields.email ?? ''} onChange={set('email')} /></label>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Phone<input className={input} value={fields.phone ?? ''} onChange={set('phone')} /></label>
        </>
      ) : null}
      {tab === 'notes' ? <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Note<textarea className={input} required maxLength={4000} rows={4} value={fields.body ?? ''} onChange={set('body')} /></label> : null}
      {tab === 'prospects' ? (
        <>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Store name<input className={input} required maxLength={160} value={fields.displayName ?? ''} onChange={set('displayName')} /></label>
          <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>City<input className={input} maxLength={120} value={fields.city ?? ''} onChange={set('city')} /></label>
          {scope === 'all' ? <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>Assign to rep (email, optional)<input type="email" className={input} value={fields.assignedRep ?? ''} onChange={set('assignedRep')} /></label> : <p className={TYPE.meta}>New prospects are assigned to you.</p>}
        </>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`${btn} ${BTN_PRIMARY}`}>{busy ? <Spinner /> : null}Save</button>
        <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
