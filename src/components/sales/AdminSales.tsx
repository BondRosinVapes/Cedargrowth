'use client';

import { useCallback, useEffect, useState } from 'react';
import { SEED_KINDS, SEED_KIND_LABEL } from '@/lib/sales/seedParsers';

const btn = 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase';
const input = 'min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';
const card = 'flex flex-col gap-3 border border-hairline bg-clinical p-4';
const h2 = 'font-mono text-specimen uppercase tracking-specimen text-tertiary';

type Json = Record<string, unknown>;

async function post(path: string, body: Json) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }))) as Json;
}
async function get(path: string) {
  const res = await fetch(path, { cache: 'no-store' });
  return (await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }))) as Json;
}

type Ranked = {
  license: string; storeName: string | null; tier: number; why: string; gap: boolean; rosinK: number | null; vapeK: number | null; rosinRank: number | null;
  account: { id: string; displayName: string; assignedRep: string | null; wave: number | null; priority: string | null; prioritySource: string | null } | null;
  suggestedPriority: string | null; suggestionReasons: string[];
};

export function AdminSales() {
  const [market, setMarket] = useState<Json | null>(null);
  const [alerts, setAlerts] = useState<Json | null>(null);
  const [imports, setImports] = useState<Json | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, a, i] = await Promise.all([get('/api/sales/market'), get('/api/sales/alerts'), get('/api/sales/imports')]);
    setMarket(m); setAlerts(a); setImports(i);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const say = async (res: Json, ok: string) => { setNote(res.ok ? ok : String(res.reason ?? 'Refused.')); await load(); };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {note ? <p role="status" className="border border-hairline bg-clinical p-3 text-body-s text-primary lg:col-span-3">{note}</p> : null}

      <section className={`${card} lg:col-span-3`}>
        <h2 className={h2}>Market data and priority ranking</h2>
        {!market ? <p className="text-body-s text-secondary">Loading.</p> : !market.ok ? <p className="text-body-s text-secondary">{String(market.reason)}</p> : (
          <>
            <p className="text-caption text-secondary">
              {market.marketReviewed ? `Reviewed store sales through ${String(market.period ?? '')}. Figures in $K over 12 months.` : 'No reviewed market data. Store-level sales stay staged until Hoodie provenance is confirmed and a named approver publishes them.'}
              {' '}{market.thresholdSource === 'recorded' ? `Suggested priority uses the cut points recorded as sign-off version ${String(market.thresholdVersion)}` : 'Suggested priority uses the built-in proposed cut points (none recorded yet)'}; auto-approval is off until Gary and Nick confirm them. The sales manager sets wave and priority by hand.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-caption">
                <thead className="font-mono uppercase text-tertiary"><tr><th className="p-2">Store</th><th className="p-2">Tier</th><th className="p-2">Rosin $K</th><th className="p-2">Vape $K</th><th className="p-2">Why</th><th className="p-2">Account</th><th className="p-2">Priority</th><th className="p-2">Suggested</th></tr></thead>
                <tbody>
                  {((market.ranked as Ranked[]) ?? []).slice(0, 150).map((row) => (
                    <tr key={row.license} className="border-t border-hairline align-top">
                      <td className="p-2 text-primary">{row.storeName ?? row.license}</td>
                      <td className="p-2">{row.tier}</td>
                      <td className="p-2">{row.rosinK ?? '–'}</td>
                      <td className="p-2">{row.vapeK ?? '–'}</td>
                      <td className="p-2 text-secondary">{row.why}</td>
                      <td className="p-2">{row.account ? `${row.account.displayName}${row.account.assignedRep ? ` · ${row.account.assignedRep}` : ' · unassigned'}` : 'Not in CRM'}</td>
                      <td className="p-2">{row.account ? <PriorityControl account={row.account} onSaved={(res) => say(res, 'Priority saved.')} /> : '–'}</td>
                      <td className="p-2" title={row.suggestionReasons.join('; ')}>{row.suggestedPriority ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className={h2}>Possible opportunities</h3>
            <ul className="flex flex-col gap-1">
              {((market.opportunities as { license: string; storeName: string | null; detail: string }[]) ?? []).map((row) => (
                <li key={row.license} className="text-caption text-primary">{row.storeName ?? row.license}: {row.detail}</li>
              ))}
              {((market.opportunities as unknown[]) ?? []).length === 0 ? <li className="text-caption text-secondary">None until reviewed market data is published.</li> : null}
            </ul>
          </>
        )}
      </section>

      <section className={`${card} lg:col-span-1`}>
        <h2 className={h2}>Two reps on one account</h2>
        <p className="text-caption text-secondary">Alerts for Nick and Gary. Queued in the CRM only; outbound email for alerts is not configured, so nothing is sent.</p>
        {!alerts ? <p className="text-body-s text-secondary">Loading.</p> : !alerts.ok ? <p className="text-body-s text-secondary">{String(alerts.reason)}</p> : (
          <ul className="flex flex-col gap-2">
            {((alerts.alerts as Json[]) ?? []).map((a) => (
              <li key={String(a.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
                <p className="text-caption text-primary">{String(a.accountLabel)}: {String(a.workingRep)} and {String(a.otherRep)} · {String(a.detectedOn)} · {a.delivery === 'acknowledged' ? 'acknowledged' : 'queued'}</p>
                {a.delivery !== 'acknowledged' ? <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => say(await post('/api/sales/alerts', { id: a.id }), 'Acknowledged.')}>Acknowledge</button> : null}
              </li>
            ))}
            {((alerts.alerts as unknown[]) ?? []).length === 0 ? <li className="text-caption text-secondary">No alerts.</li> : null}
          </ul>
        )}
      </section>

      <ImportsSection imports={imports} onResult={say} />
    </div>
  );
}

function PriorityControl({ account, onSaved }: { account: NonNullable<Ranked['account']>; onSaved: (res: Json) => void }) {
  const [wave, setWave] = useState(account.wave ? String(account.wave) : '');
  const [priority, setPriority] = useState(account.priority ?? '');
  return (
    <div className="flex flex-wrap gap-1">
      <select aria-label="Wave" className={input} value={wave} onChange={(e) => setWave(e.target.value)}><option value="">Wave</option><option value="1">1</option><option value="2">2</option><option value="3">3</option></select>
      <select aria-label="Priority" className={input} value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">–</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="verify_open">Verify open</option></select>
      <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => onSaved(await post('/api/sales/priority', { accountId: account.id, wave: wave ? Number(wave) : null, priority: priority || null }))}>Set</button>
    </div>
  );
}

function ImportsSection({ imports, onResult }: { imports: Json | null; onResult: (res: Json, ok: string) => Promise<void> }) {
  const [kind, setKind] = useState<string>('target_list');
  const [sourceTag, setSourceTag] = useState('nick-prototype-2026-12');
  const [file, setFile] = useState<File | null>(null);
  const [linkTo, setLinkTo] = useState<Record<string, string>>({});
  return (
    <section className={`${card} lg:col-span-2`}>
      <h2 className={h2}>Data imports and review queue</h2>
      <p className="text-caption text-secondary">
        Every file is staged first. Someone other than the uploader publishes it. Rows that do not match exactly one CedarGrowth account by license go to review; no account is ever created from a file.
        Store-level sales stay hidden until someone other than the uploader confirms they are an official Hoodie share or MCP pull. Market figures, buyer details and anything Bond-related are stripped from the target list.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!file) return;
          const content = await file.text();
          await onResult(await post('/api/sales/imports', { kind, sourceTag, fileName: file.name, content }), 'Staged.');
        }}
      >
        <select aria-label="File type" className={input} value={kind} onChange={(e) => setKind(e.target.value)}>
          {SEED_KINDS.map((item) => <option key={item} value={item}>{SEED_KIND_LABEL[item]}</option>)}
        </select>
        <input aria-label="Source tag" className={input} value={sourceTag} onChange={(e) => setSourceTag(e.target.value)} />
        <input aria-label="File" className={input} type="file" accept="application/json,.json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button type="submit" className={`${btn} border-ink text-primary`} disabled={!file}>Stage</button>
      </form>
      {!imports ? <p className="text-body-s text-secondary">Loading.</p> : !imports.ok ? <p className="text-body-s text-secondary">{String(imports.reason)}</p> : (
        <>
          <ul className="flex flex-col gap-2">
            {((imports.runs as Json[]) ?? []).map((run) => (
              <li key={String(run.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
                <p className="text-caption text-primary">
                  {SEED_KIND_LABEL[run.kind as keyof typeof SEED_KIND_LABEL] ?? String(run.kind)} · {String(run.fileName)} · {String(run.rowCount)} rows · {String(run.status)} · uploaded by {String(run.uploadedBy)}
                  {run.kind === 'store_sales' ? ` · provenance ${String(run.provenance)}${run.provenanceConfirmedBy ? ` (confirmed by ${String(run.provenanceConfirmedBy)})` : ''}` : ''}
                  {run.approvedBy ? ` · published by ${String(run.approvedBy)}` : ''}
                </p>
                {run.status === 'staged' ? (
                  <div className="flex flex-wrap gap-1">
                    {run.kind === 'store_sales' && !run.provenanceConfirmedBy ? (
                      <>
                        <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => onResult(await post('/api/sales/imports/action', { runId: run.id, action: 'confirm_provenance', provenance: 'hoodie_share' }), 'Provenance confirmed.')}>Confirm: Hoodie share</button>
                        <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => onResult(await post('/api/sales/imports/action', { runId: run.id, action: 'confirm_provenance', provenance: 'hoodie_mcp' }), 'Provenance confirmed.')}>Confirm: MCP pull</button>
                      </>
                    ) : null}
                    <button type="button" className={`${btn} border-ink text-primary`} onClick={async () => onResult(await post('/api/sales/imports/action', { runId: run.id, action: 'publish' }), 'Published.')}>Publish</button>
                    <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => onResult(await post('/api/sales/imports/action', { runId: run.id, action: 'reject' }), 'Rejected.')}>Reject</button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <h3 className={h2}>Review queue ({((imports.review as unknown[]) ?? []).length})</h3>
          <ul className="flex flex-col gap-2">
            {((imports.review as Json[]) ?? []).map((item) => (
              <li key={String(item.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
                <p className="text-caption text-primary">{String(item.kind)} · {String(item.reason).replace(/_/g, ' ')} · {String(item.label ?? item.license ?? '')}{item.company ? ` · ${String(item.company)}` : ''}</p>
                <div className="flex flex-wrap gap-1">
                  <input aria-label="Existing account id" className={input} placeholder="Existing account id" value={linkTo[String(item.id)] ?? ''} onChange={(e) => setLinkTo({ ...linkTo, [String(item.id)]: e.target.value })} />
                  <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => onResult(await post('/api/sales/review', { id: item.id, accountId: linkTo[String(item.id)] }), 'Linked.')}>Link</button>
                  <button type="button" className={`${btn} border-hairline text-primary`} onClick={async () => onResult(await post('/api/sales/review', { id: item.id, accountId: null }), 'Rejected.')}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
