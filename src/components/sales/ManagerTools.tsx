'use client';

// Threshold sign-off (B9) and in-app opportunity alerts (B10) for the sales
// manager and admins. CedarGrowth look only. Nothing on this screen sends an
// email, text or Slack message.

import { useCallback, useEffect, useState } from 'react';
import { BellOff, CheckCircle2, Clock3 } from 'lucide-react';
import { BASE_LOOK, MODERN_LOOK, TYPE, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, ITEM_CARD } from './look';
import { Chip, EmptyState, SkeletonBlock } from './ui';


async function post(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }))) as Record<string, unknown>;
}

type Item = { key: string; source: 'opportunity' | 'crossover'; title: string; detail: string; since: string | null; acknowledged: boolean; ackedBy: string | null; ackedAt: string | null };
type NotesBody = { ok: boolean; reason?: string; items?: Item[]; unacknowledged?: number; marketReviewed?: boolean; acksNote?: string | null; alertsReadable?: boolean; delivery?: string };

// Unacknowledged count for a tab badge. Null until read or when unreadable.
export function useAlertCount(enabled = true): [number | null, () => void] {
  const [count, setCount] = useState<number | null>(null);
  const load = useCallback(() => {
    if (!enabled) return;
    void fetch('/api/sales/notifications', { cache: 'no-store' })
      .then((r) => r.json())
      .then((b: NotesBody) => setCount(b.ok && typeof b.unacknowledged === 'number' ? b.unacknowledged : null))
      .catch(() => setCount(null));
  }, [enabled]);
  useEffect(() => { load(); }, [load]);
  return [count, load];
}

export function alertTabLabel(count: number | null): string {
  return count && count > 0 ? `Alerts (${count})` : 'Alerts';
}

// `modern` is passed only by the Sales portal (KCCC-10); Admin keeps the original look.
export function NotificationsPanel({ onChange, modern = false }: { onChange?: () => void; modern?: boolean }) {
  const { btn, card, h2, row } = modern ? MODERN_LOOK : BASE_LOOK;
  const PRIMARY = modern ? BTN_PRIMARY : 'border-ink text-primary';
  const QUIET = modern ? BTN_QUIET : 'border-hairline text-primary';
  const [data, setData] = useState<NotesBody | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch('/api/sales/notifications', { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'Alerts could not be read.' }))) as NotesBody);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!data) return modern ? <SkeletonBlock label="Loading alerts." /> : <p className={modern ? TYPE.intro : 'text-body-m text-secondary'}>Loading alerts.</p>;
  if (!data.ok) return <p className={modern ? 'rounded-card border border-hairline/70 bg-clinical p-5 text-body-m text-primary shadow-card' : 'rounded-card border border-hairline bg-clinical p-4 text-body-m text-primary'}>{data.reason ?? 'Alerts could not be read.'}</p>;
  const items = data.items ?? [];
  const open = items.filter((i) => !i.acknowledged);
  const done = items.filter((i) => i.acknowledged);

  async function ack(key: string) {
    const res = await post('/api/sales/notifications', { key });
    setMessage(res.ok ? 'Acknowledged.' : String(res.reason ?? 'That did not save.'));
    await load();
    onChange?.();
  }

  return (
    <section className={card}>
      <h2 className={h2}>Opportunity alerts</h2>
      <p className={modern ? TYPE.body : 'text-caption text-secondary'}>{data.delivery ?? 'In-app only. Nothing is emailed, texted or sent to Slack.'} Stores with high or rising rosin, or strong vape and little rosin, where nobody is in contact yet; and two reps on one account.</p>
      {!data.marketReviewed ? <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>No reviewed market data yet, so no store opportunities are listed.</p> : null}
      {data.acksNote ? <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>{data.acksNote}</p> : null}
      {data.alertsReadable === false ? <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>Two-reps alerts could not be read.</p> : null}
      {message ? <p role="status" className={modern ? TYPE.bodyStrong : 'text-body-s text-primary'}>{message}</p> : null}
      {open.length === 0 ? (modern ? <EmptyState icon={BellOff}>Nothing waiting.</EmptyState> : <p className={modern ? TYPE.body : 'text-body-s text-secondary'}>Nothing waiting.</p>) : (
        <ul className="flex flex-col gap-2">
          {open.map((i) => (
            <li key={i.key} className={modern ? ITEM_CARD : row}>
              <div className="flex flex-col gap-1">
                {modern ? <span className="flex flex-wrap gap-1.5"><Chip tone={i.source === 'crossover' ? 'attention' : 'cedar'}>{i.title}</Chip>{i.since ? <Chip tone="neutral" dot={false}>{i.since}</Chip> : null}</span> : <span className="font-mono text-specimen uppercase text-tertiary">{i.title}{i.since ? ` · ${i.since}` : ''}</span>}
                <span className={modern ? TYPE.bodyStrong : 'text-body-s text-primary'}>{i.detail}</span>
              </div>
              <button type="button" className={`${btn} ${PRIMARY}`} onClick={() => void ack(i.key)}>Acknowledge</button>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 ? (
        <button type="button" className={`${btn} self-start ${QUIET}`} aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
          {showDone ? 'Hide acknowledged' : `Show acknowledged (${done.length})`}
        </button>
      ) : null}
      {showDone ? (
        <ul className="flex flex-col gap-2">
          {done.map((i) => (
            <li key={i.key} className={modern ? `${row} rounded-tile` : row}>
              <span className={modern ? TYPE.body : 'text-body-s text-secondary'}>{i.title}: {i.detail}</span>
              <span className={modern ? TYPE.meta : 'text-caption text-tertiary'}>{i.ackedBy ? `Acknowledged by ${i.ackedBy}` : 'Acknowledged'}{i.ackedAt ? ` · ${i.ackedAt.slice(0, 10)}` : ''}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

type Decision = { approver: string; decision: 'approve' | 'changes_needed'; note: string; decidedAt: string; version: number };
type SignoffBody = {
  ok: boolean; reason?: string; detail?: string;
  autoApproval?: boolean; autoApprovalNote?: string;
  current?: { version: number; cuts: Record<string, number>; note: string; createdBy: string | null; createdAt: string | null };
  recorded?: boolean; rule?: string[]; labels?: Record<string, string>; approvers?: string[];
  approvals?: Record<string, Decision | null>; bothApproved?: boolean; waitingOn?: string[]; history?: Decision[];
  canEdit?: boolean; canDecide?: boolean;
};

function who(email: string): string {
  return email.startsWith('nick@') ? 'Nick (sales manager)' : email.startsWith('gary@') ? 'Gary' : email;
}

export function ThresholdSignoff({ modern = false }: { modern?: boolean } = {}) {
  const { btn, card, h2, input, row, notice } = modern ? MODERN_LOOK : BASE_LOOK;
  const PRIMARY = modern ? BTN_PRIMARY : 'border-ink bg-ink text-inverse';
  const OUTLINE = modern ? BTN_OUTLINE : 'border-ink text-primary';
  const QUIET = modern ? BTN_QUIET : 'border-hairline text-primary';
  const [data, setData] = useState<SignoffBody | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<Record<string, string> | null>(null);
  const [note, setNote] = useState('');
  const load = useCallback(async () => {
    const res = await fetch('/api/sales/thresholds', { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'Thresholds could not be read.' }))) as SignoffBody);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!data) return modern ? <SkeletonBlock label="Loading thresholds." /> : <p className={modern ? TYPE.intro : 'text-body-m text-secondary'}>Loading thresholds.</p>;
  const autoOff = (
    <p role="note" className={modern ? notice : 'rounded-tile border border-ink bg-clinical p-3 text-body-s text-primary'}>
      {data.autoApprovalNote ?? 'Auto-approval is still OFF. It stays off even after Nick and Gary both approve: turning it on needs a separate developer change after both approvals and Gary\'s go.'}
    </p>
  );
  if (!data.ok || !data.current) return <section className={card}><h2 className={h2}>Priority threshold sign-off</h2>{autoOff}<p className={modern ? TYPE.bodyStrong : 'text-body-m text-primary'}>{data.reason ?? 'Thresholds could not be read.'}</p></section>;
  const current = data.current;
  const labels = data.labels ?? {};

  async function decide(decision: 'approve' | 'changes_needed') {
    const res = await post('/api/sales/thresholds', { action: 'decide', version: current.version, decision, note });
    setMessage(String(res.message ?? res.reason ?? (res.ok ? 'Saved.' : 'That did not save.')));
    if (res.ok) setNote('');
    await load();
  }
  async function save() {
    if (!editing) return;
    const res = await post('/api/sales/thresholds', { action: 'edit', cuts: editing, note });
    setMessage(String(res.message ?? res.reason ?? (res.ok ? 'Saved.' : 'That did not save.')));
    if (res.ok) { setEditing(null); setNote(''); }
    await load();
  }

  return (
    <section className={card}>
      <h2 className={h2}>Priority threshold sign-off</h2>
      {autoOff}
      <p className={modern ? TYPE.body : 'text-caption text-secondary'}>
        Version {current.version}{data.recorded ? '' : ' (built-in proposal; recorded when the first decision is made)'}
        {current.createdBy ? ` · saved by ${current.createdBy}` : ''}{current.createdAt ? ` on ${current.createdAt.slice(0, 10)}` : ''}.
        Nick and Gary must both approve this same version. Editing the numbers saves a new version and both approvals start over. Nothing is emailed.
      </p>
      {message ? <p role="status" className={modern ? TYPE.bodyStrong : 'text-body-s text-primary'}>{message}</p> : null}

      {editing ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {Object.keys(current.cuts).map((k) => (
            <label key={k} className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>
              {labels[k] ?? k}
              <input className={input} inputMode="decimal" value={editing[k] ?? ''} onChange={(e) => setEditing({ ...editing, [k]: e.target.value })} />
            </label>
          ))}
        </div>
      ) : (
        <div className={modern ? 'grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3' : 'grid grid-cols-1 gap-x-6 sm:grid-cols-2'}>
          {Object.entries(current.cuts).map(([k, v]) => <p key={k} className={row}><span>{labels[k] ?? k}</span><span className="text-primary">${v}K</span></p>)}
        </div>
      )}

      <ol className={modern ? `flex list-decimal flex-col gap-1.5 pl-5 ${TYPE.bodyStrong} font-normal` : 'flex list-decimal flex-col gap-1 pl-5 text-body-s text-primary'}>
        {(data.rule ?? []).map((line) => <li key={line}>{line}</li>)}
      </ol>

      <div className="flex flex-col gap-1">
        {(data.approvers ?? []).map((email) => {
          const d = data.approvals?.[email] ?? null;
          return (
            <p key={email} className={row}>
              <span className={modern ? 'inline-flex items-center gap-2 font-medium text-primary' : ''}>{modern ? (d ? <CheckCircle2 aria-hidden="true" className={`h-4 w-4 ${d.decision === 'approve' ? 'text-pass' : 'text-attention'}`} /> : <Clock3 aria-hidden="true" className="h-4 w-4 text-tertiary" />) : null}{who(email)}</span>
              <span className="text-primary">
                {d ? `${d.decision === 'approve' ? 'Approved' : 'Changes needed'} version ${d.version} on ${d.decidedAt.slice(0, 16).replace('T', ' ')} UTC${d.note ? `: ${d.note}` : ''}` : 'No decision on this version yet'}
              </span>
            </p>
          );
        })}
        <p className={modern ? TYPE.body : 'text-caption text-secondary'}>{data.bothApproved ? `Both approved version ${current.version}. Auto-approval is still off.` : `Waiting on: ${(data.waitingOn ?? []).map(who).join(' and ')}.`}</p>
      </div>

      {(data.canDecide || data.canEdit) ? (
        <label className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>
          Note (required for changes needed)
          <textarea className={input} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {data.canDecide && !editing ? (
          <>
            <button type="button" className={`${btn} ${PRIMARY}`} onClick={() => void decide('approve')}>Approve version {current.version}</button>
            <button type="button" className={`${btn} ${OUTLINE}`} onClick={() => void decide('changes_needed')}>Changes needed</button>
          </>
        ) : null}
        {data.canEdit && !editing ? (
          <button type="button" className={`${btn} ${QUIET}`} onClick={() => setEditing(Object.fromEntries(Object.entries(current.cuts).map(([k, v]) => [k, String(v)])))}>Edit thresholds</button>
        ) : null}
        {editing ? (
          <>
            <button type="button" className={`${btn} ${PRIMARY}`} onClick={() => void save()}>Save as new version</button>
            <button type="button" className={`${btn} ${QUIET}`} onClick={() => setEditing(null)}>Cancel</button>
          </>
        ) : null}
      </div>
      {!data.canDecide ? <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>Only Nick and Gary record sign-off.</p> : null}
    </section>
  );
}
