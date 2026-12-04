'use client';

// Target sales. Admins choose the active metric; the sales manager or an admin
// sets per-rep targets per month or quarter; a salesperson sees only their own.
// A metric with no data source shows "No data source yet", never a number.

import { useCallback, useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import { BASE_LOOK, MODERN_LOOK, TYPE, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET } from './look';
import { Chip, EmptyState, ProgressBar } from './ui';


type Metric = { id: string; label: string; unit: 'cents' | 'count'; hasSource: boolean; source: string };
type Line = { metricId: string; label: string; active: boolean; hasSource: boolean; target: number | null; actual: number | null; percent: number | null; paced: number | null; status: 'no_target' | 'no_source' | 'not_read' | 'ok'; setBy: string | null; updatedAt: string | null };
type Body = {
  ok: boolean; reason?: string; scope?: 'all' | 'own'; period?: 'month' | 'quarter'; start?: string; end?: string;
  active?: { metricId: string; chosenBy: string; chosenAt: string } | null; choices?: { metricId: string; chosenBy: string; chosenAt: string }[];
  registry?: Metric[]; canChooseMetric?: boolean; canSetTargets?: boolean; reps?: { rep: string; lines: Line[] }[];
  crmRead?: boolean; truncated?: boolean; samplesRead?: boolean; note?: string;
};

async function post(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch('/api/sales/targets', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ ok: false, reason: 'The reply could not be read.' }))) as Record<string, unknown>;
}

function fmt(unit: 'cents' | 'count' | undefined, value: number | null): string {
  if (value === null) return '–';
  return unit === 'cents' ? `$${Math.round(value / 100).toLocaleString('en-US')}` : value.toLocaleString('en-US');
}

export function lineText(line: Line, unit: 'cents' | 'count' | undefined): string {
  if (line.status === 'no_target') return line.hasSource ? 'Target not set' : 'Target not set · No data source yet';
  if (line.status === 'no_source') return `Target ${fmt(unit, line.target)} · No data source yet`;
  if (line.status === 'not_read') return `Target ${fmt(unit, line.target)} · Actual could not be read`;
  return `${fmt(unit, line.actual)} of ${fmt(unit, line.target)}${line.percent !== null ? ` (${line.percent}%)` : ''}${line.paced !== null ? ` · on pace: ${fmt(unit, line.paced)}` : ''}`;
}

// `modern` is passed only by the Sales portal (KCCC-10). Without it the panel
// keeps its original square look, which is what Admin renders.
export function TargetsPanel({ modern = false }: { modern?: boolean } = {}) {
  const { btn, card, h2, input } = modern ? MODERN_LOOK : BASE_LOOK;
  const PRIMARY = modern ? BTN_PRIMARY : 'border-ink bg-ink text-inverse';
  const OUTLINE = modern ? BTN_OUTLINE : 'border-ink text-primary';
  const QUIET = modern ? BTN_QUIET : 'border-hairline text-primary';
  const [period, setPeriod] = useState<'month' | 'quarter'>('month');
  const [start, setStart] = useState<string>('');
  const [data, setData] = useState<Body | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<{ rep: string; metric: string; value: string } | null>(null);
  const [pick, setPick] = useState('');

  const load = useCallback(async () => {
    const q = new URLSearchParams({ period });
    if (start) q.set('start', start);
    const res = await fetch(`/api/sales/targets?${q}`, { cache: 'no-store' });
    setData((await res.json().catch(() => ({ ok: false, reason: 'Targets could not be read.' }))) as Body);
  }, [period, start]);
  useEffect(() => { void load(); }, [load]);

  if (!data) return <p className={modern ? TYPE.intro : 'text-body-m text-secondary'}>Loading targets.</p>;
  if (!data.ok) return <section className={card}><h2 className={h2}>Target sales</h2><p className={modern ? TYPE.bodyStrong : 'text-body-m text-primary'}>{data.reason ?? 'Targets could not be read.'}</p></section>;
  const registry = data.registry ?? [];
  const unitOf = (id: string) => registry.find((m) => m.id === id)?.unit;
  const activeDef = registry.find((m) => m.id === data.active?.metricId);

  async function choose() {
    if (!pick) return;
    const res = await post({ action: 'choose_metric', metric: pick });
    setMessage(String(res.message ?? res.reason ?? ''));
    await load();
  }
  async function save() {
    if (!form || !data) return;
    const res = await post({ action: 'set_target', rep: form.rep, metric: form.metric, period: data.period, start: data.start, value: form.value });
    setMessage(String(res.message ?? res.reason ?? ''));
    if (res.ok) setForm(null);
    await load();
  }

  return (
    <section className={card}>
      <h2 className={h2}>{data.scope === 'own' ? 'My target' : 'Target sales'}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>Period
          <select className={input} value={period} onChange={(e) => { setPeriod(e.target.value === 'quarter' ? 'quarter' : 'month'); setStart(''); }}>
            <option value="month">Month</option>
            <option value="quarter">Quarter</option>
          </select>
        </label>
        <label className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>Starting
          <input className={input} type="month" value={(start || data.start || '').slice(0, 7)} onChange={(e) => setStart(e.target.value ? `${e.target.value}-01` : '')} />
        </label>
        <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>{data.start} to {data.end} (end not included)</p>
      </div>
      <p className={modern ? TYPE.bodyStrong : 'text-body-s text-primary'}>
        Active metric: {activeDef ? activeDef.label : 'none chosen yet'}
        {data.active ? <span className={modern ? TYPE.meta : 'text-caption text-tertiary'}> · chosen by {data.active.chosenBy} on {data.active.chosenAt.slice(0, 10)}</span> : null}
      </p>
      {activeDef ? <p className={modern ? TYPE.body : 'text-caption text-secondary'}>{activeDef.source}</p> : null}
      {data.note ? <p className={modern ? TYPE.body : 'text-caption text-secondary'}>{data.note}</p> : null}
      {data.crmRead === false ? <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>CRM records could not be read, so actuals are not shown.</p> : null}
      {data.truncated ? <p className={modern ? TYPE.meta : 'text-caption text-tertiary'}>The CRM export hit its row cap; actuals may be low.</p> : null}
      {message ? <p role="status" className={modern ? TYPE.bodyStrong : 'text-body-s text-primary'}>{message}</p> : null}

      {data.canChooseMetric ? (
        <div className={modern ? 'flex flex-wrap items-end gap-3 rounded-tile bg-parchment/70 p-4' : 'flex flex-wrap items-end gap-2 border-t border-hairline pt-3'}>
          <label className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>Choose the active metric (admins)
            <select className={input} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Pick a metric</option>
              {registry.map((m) => <option key={m.id} value={m.id}>{m.label}{m.hasSource ? '' : ' (no data source yet)'}</option>)}
            </select>
          </label>
          <button type="button" className={`${btn} ${OUTLINE}`} onClick={() => void choose()} disabled={!pick}>Make active</button>
        </div>
      ) : null}

      {(data.reps ?? []).length === 0 ? (modern ? <EmptyState icon={Target}>{data.scope === 'own' ? 'No target set for you yet.' : 'No reps have CedarGrowth accounts assigned yet.'}</EmptyState> : <p className={modern ? TYPE.body : 'text-body-s text-secondary'}>{data.scope === 'own' ? 'No target set for you yet.' : 'No reps have CedarGrowth accounts assigned yet.'}</p>) : (
        modern ? (
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {(data.reps ?? []).flatMap((r) => (r.lines.length === 0 ? [{ rep: r.rep, line: null as Line | null }] : r.lines.map((line) => ({ rep: r.rep, line })))).map(({ rep, line }, i) => (
              <li key={`${rep}-${line?.metricId ?? 'none'}-${i}`} className="flex flex-col gap-3 rounded-card border border-hairline/70 bg-parchment/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    {data.scope === 'own' ? null : <p className={TYPE.title}>{rep}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      <Chip tone={line && line.status === 'ok' ? 'cedar' : 'neutral'} dot={false}>{line ? `${line.label}${line.active ? '' : ' (earlier metric)'}` : 'No target yet'}</Chip>
                      {line && line.status === 'ok' && line.percent !== null ? <Chip tone={line.percent >= 100 ? 'pass' : 'neutral'}>{line.percent}%</Chip> : null}
                    </div>
                  </div>
                  {data.canSetTargets ? <button type="button" className={`${btn} ${QUIET}`} onClick={() => setForm({ rep, metric: line?.metricId ?? data.active?.metricId ?? registry[0]?.id ?? '', value: line?.target !== null && line?.target !== undefined ? String(unitOf(line.metricId) === 'cents' ? line.target / 100 : line.target) : '' })}>Set target</button> : null}
                </div>
                {line && line.status === 'ok' && line.percent !== null ? <ProgressBar value={line.percent} label={`${line.label} attainment for ${rep}`} tone={line.percent >= 100 ? 'pass' : 'cedar'} /> : null}
                <p className={`${TYPE.body} tabular-nums`}>{line ? lineText(line, unitOf(line.metricId)) : '–'}</p>
              </li>
            ))}
          </ul>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-caption">
            <thead className="font-mono uppercase text-tertiary"><tr>{data.scope === 'own' ? null : <th className="p-2">Rep</th>}<th className="p-2">Metric</th><th className="p-2">Attainment</th>{data.canSetTargets ? <th className="p-2" /> : null}</tr></thead>
            <tbody>
              {(data.reps ?? []).flatMap((r) => (r.lines.length === 0 ? [{ rep: r.rep, line: null as Line | null }] : r.lines.map((line) => ({ rep: r.rep, line })))).map(({ rep, line }, i) => (
                <tr key={`${rep}-${line?.metricId ?? 'none'}-${i}`} className="border-t border-hairline align-top">
                  {data.scope === 'own' ? null : <td className="p-2 text-primary">{rep}</td>}
                  <td className="p-2">{line ? `${line.label}${line.active ? '' : ' (earlier metric)'}` : 'No target yet'}</td>
                  <td className="p-2">{line ? lineText(line, unitOf(line.metricId)) : '–'}</td>
                  {data.canSetTargets ? (
                    <td className="p-2"><button type="button" className={`${btn} ${QUIET}`} onClick={() => setForm({ rep, metric: line?.metricId ?? data.active?.metricId ?? registry[0]?.id ?? '', value: line?.target !== null && line?.target !== undefined ? String(unitOf(line.metricId) === 'cents' ? line.target / 100 : line.target) : '' })}>Set target</button></td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )
      )}

      {form ? (
        <div className={modern ? 'flex flex-wrap items-end gap-3 rounded-tile bg-parchment/70 p-4' : 'flex flex-wrap items-end gap-2 border-t border-hairline pt-3'}>
          <p className={modern ? `w-full ${TYPE.bodyStrong}` : 'w-full text-body-s text-primary'}>Target for {form.rep}, {data.period} starting {data.start}</p>
          <label className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>Metric
            <select className={input} value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value })}>
              {registry.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <label className={modern ? `flex flex-col gap-1.5 ${TYPE.label}` : 'flex flex-col gap-1 text-caption text-secondary'}>{unitOf(form.metric) === 'cents' ? 'Target ($)' : 'Target (count)'}
            <input className={input} inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </label>
          <button type="button" className={`${btn} ${PRIMARY}`} onClick={() => void save()}>Save target</button>
          <button type="button" className={`${btn} ${QUIET}`} onClick={() => setForm(null)}>Cancel</button>
        </div>
      ) : null}

      {data.scope === 'all' && (data.choices ?? []).length > 1 ? (
        <details className={modern ? TYPE.body : 'text-caption text-secondary'}>
          <summary>Metric history</summary>
          {(data.choices ?? []).map((c) => <p key={`${c.metricId}-${c.chosenAt}`}>{registry.find((m) => m.id === c.metricId)?.label ?? c.metricId} · {c.chosenBy} · {c.chosenAt.slice(0, 10)}</p>)}
        </details>
      ) : null}
    </section>
  );
}
