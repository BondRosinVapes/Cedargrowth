'use client';

// BOND CRM parity screens for the CedarGrowth Sales portal: Vape data,
// Pre-roll data, Priority table, Today insights and the store drawer's
// "Why this account", pitch points and market lines. CedarGrowth design.

import { useMemo, useState } from 'react';
import { BTN_OUTLINE, BTN_QUIET, MODERN_LOOK, TYPE } from './look';
import { Chip, priorityTone } from './ui';
import type { MarketSeries } from '@/lib/sales/market';
import { TIER_RULE, WON_STAGES, findLinks, growth, kFmt, keyData, monthlyAll, openShelf, pctOf, periods, pitchPointsFor, priorityLabel, reasons, regionOptions, signedPct, tierOf, topTargets, type InsightContact, type InsightRow } from '@/lib/sales/insights';

const btn = MODERN_LOOK.btn;
const input = MODERN_LOOK.input;
const card = 'flex flex-col gap-2 rounded-card border border-hairline bg-clinical p-4';

type Open = (id: string) => void;

function Kpi({ value, label, tone }: { value: string | number; label: string; tone?: 'up' | 'down' }) {
  return (
    <div className="rounded-tile border border-hairline bg-clinical p-3">
      <p className={`${TYPE.figureS} ${tone === 'up' ? 'text-pass' : tone === 'down' ? 'text-fail' : ''}`}>{value}</p>
      <p className={TYPE.meta}>{label}</p>
    </div>
  );
}

function Bar({ row, value, max, sub, label, alt, onOpen }: { row: InsightRow; value: number; max: number; sub?: string; label: string; alt?: boolean; onOpen: Open }) {
  return (
    <button type="button" className="grid w-full grid-cols-[minmax(0,11em)_minmax(0,1fr)_5em] items-center gap-2 border-b border-hairline py-1.5 text-left" onClick={() => onOpen(row.id)}>
      <span className="min-w-0"><span className="block truncate text-body-s font-medium text-primary">{row.displayName}</span><span className={TYPE.meta}>{row.city}{sub ? ` · ${sub}` : ''}</span></span>
      <span className="h-3.5 bg-bone"><span className={`block h-full ${alt ? 'bg-ink/45' : 'bg-ink'}`} style={{ width: `${Math.max(1, (100 * value) / (max || 1))}%` }} /></span>
      <span className="text-right text-body-s font-medium tabular-nums">{label}</span>
    </button>
  );
}

function Line({ row, right, sub, onOpen, tone }: { row: InsightRow; right: string; sub: string; onOpen: Open; tone?: 'up' | 'down' }) {
  return (
    <button type="button" className="grid w-full grid-cols-[minmax(0,1fr)_5em] items-center gap-2 border-b border-hairline py-1.5 text-left" onClick={() => onOpen(row.id)}>
      <span className="min-w-0"><span className="block truncate text-body-s font-medium text-primary">{row.displayName}</span><span className={TYPE.meta}>{row.city} · {sub}</span></span>
      <span className={`text-right text-body-s font-medium tabular-nums ${tone === 'up' ? 'text-pass' : tone === 'down' ? 'text-fail' : ''}`}>{right}</span>
    </button>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-caption">
        <thead><tr>{head.map((h) => <th key={h} className="border-b border-hairline p-2 font-medium text-secondary">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function RegionSelect({ value, onChange, regions, testid }: { value: string; onChange: (v: string) => void; regions: string[]; testid: string }) {
  return (
    <select data-testid={testid} aria-label="Region" className={`${input} max-w-xs`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All of New York</option>
      {regions.map((r) => <option key={r} value={r}>{r}</option>)}
    </select>
  );
}

const SOURCE = 'Source: Hoodie Analytics, NY market data (estimated sales).';

// ------------------------------------------------------------------ Vape data
export function VapeData({ rows, market, linked, onOpen }: { rows: InsightRow[]; market: MarketSeries | null; linked: Set<string>; onOpen: Open }) {
  const p = periods(market);
  const ALL = rows.filter((a) => a.vapeK !== null);
  const regions = regionOptions(ALL);
  const [dr, setDr] = useState(regions[0] ?? '');
  const [ds, setDs] = useState('rosin');
  const [dl, setDl] = useState(60);
  const L = ALL.filter((a) => !dr || a.region === dr);
  const sum = (f: (a: InsightRow) => number | null) => L.reduce((t, a) => t + (f(a) ?? 0), 0);
  const R = sum((a) => a.rosinK), V = sum((a) => a.vapeK), Ro = sum((a) => a.rosinLastK), Vo = sum((a) => a.vapeLastK);
  const RL = sum((a) => a.rosinL3), RP = sum((a) => a.rosinP3), VL = sum((a) => a.vapeL3), VP = sum((a) => a.vapeP3);
  const sellers = L.filter((a) => (a.rosinK ?? 0) >= 4).length;
  const top = [...L].sort((a, b) => (b.rosinK ?? 0) - (a.rosinK ?? 0)).slice(0, 15);
  const gaps = L.filter((a) => (a.vapeK ?? 0) >= 800 && (a.rosinK ?? 0) < 20).sort((a, b) => (b.vapeK ?? 0) - (a.vapeK ?? 0)).slice(0, 12);
  const rg = L.filter((a) => (a.rosinL3 ?? 0) >= 6 && (a.rosinP3 ?? 0) >= 3).sort((a, b) => (growth(b.rosinL3, b.rosinP3) ?? 0) - (growth(a.rosinL3, a.rosinP3) ?? 0)).slice(0, 10);
  const gr = L.filter((a) => (a.vapeL3 ?? 0) >= 60 && (a.vapeP3 ?? 0) >= 40).sort((a, b) => (growth(b.vapeL3, b.vapeP3) ?? 0) - (growth(a.vapeL3, a.vapeP3) ?? 0)).slice(0, 10);
  const prem = L.filter((a) => a.vapeSharePct !== null && (a.vapeK ?? 0) >= 400).sort((a, b) => (b.vapeSharePct ?? 0) - (a.vapeSharePct ?? 0)).slice(0, 12);
  const LA = rows.filter((a) => a.priority === 'A' && (!dr || a.region === dr));
  const aCont = LA.filter((a) => a.stage && a.stage !== 'target').length;
  const aBuyer = LA.filter((a) => a.buyerName || a.storeEmail || linked.has(a.id)).length;
  const aOrd = LA.filter((a) => WON_STAGES.includes(a.stage ?? '')).length;
  const groups: Record<string, { n: number; r: number; v: number; s: number }> = {};
  L.forEach((a) => { const k = (dr ? a.city : a.region) || 'Other'; const g = (groups[k] ??= { n: 0, r: 0, v: 0, s: 0 }); g.n++; g.r += a.rosinK ?? 0; g.v += a.vapeK ?? 0; if ((a.rosinK ?? 0) >= 4) g.s++; });
  const sorters: Record<string, (a: InsightRow, b: InsightRow) => number> = {
    rosin: (a, b) => (b.rosinK ?? 0) - (a.rosinK ?? 0),
    rosinLast: (a, b) => (b.rosinLastK ?? 0) - (a.rosinLastK ?? 0),
    vape: (a, b) => (b.vapeK ?? 0) - (a.vapeK ?? 0),
    share: (a, b) => ((b.rosinK ?? 0) / (b.vapeK || 1)) - ((a.rosinK ?? 0) / (a.vapeK || 1)),
    name: (a, b) => a.displayName.localeCompare(b.displayName),
  };
  const T = [...L].sort(sorters[ds]);
  const wl = dr || 'All of New York';
  const rv = monthlyAll(market, 'rosin');
  const vv = monthlyAll(market, 'vape');
  const mx = Math.max(1, ...rv);
  // Competition: statewide brand table, or built from each store's top 3 in a region.
  let BL = market?.brands?.all ?? [];
  let tot = rv.reduce((a, b) => a + b, 0) || BL.reduce((a, b) => a + b.t, 0);
  if (dr) {
    const g: Record<string, { b: string; t: number; o: number; l3: number; p3: number; n: number }> = {};
    L.forEach((a) => a.brands.forEach(([b, v]) => { const o = (g[b] ??= { b: b === 'ALL OTHER' ? 'Other / unbranded' : b, t: 0, o: 0, l3: 0, p3: 0, n: 0 }); o.t += v; o.n++; }));
    BL = Object.values(g).sort((x, y) => y.t - x.t);
    tot = R;
  }
  const bm = BL[0]?.t || 1;
  const lead: Record<string, number> = {};
  L.filter((a) => a.brands.length).forEach((a) => { lead[a.brands[0][0]] = (lead[a.brands[0][0]] ?? 0) + 1; });
  const leads = Object.entries(lead).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const opens = L.filter(openShelf).sort((a, b) => (b.rosinK ?? 0) - (a.rosinK ?? 0)).slice(0, 10);
  if (ALL.length === 0) return <section className="flex flex-col gap-3"><h1 className={TYPE.title}>Vape and rosin sales</h1><p className={TYPE.body}>No published Hoodie store sales yet. Once a Hoodie run is staged and approved, this tab fills in.</p></section>;
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className={TYPE.title}>Vape and rosin sales</h1>
        <p className={TYPE.body}>{wl}, last {p.HP} ({p.HPY}): rosin vapes were <b>{kFmt(R)}</b> of <b>{kFmt(V)}</b> in vape sales ({pctOf(R, V)}), across {L.length} matched stores.{top[0] ? ` ${top[0].displayName} in ${top[0].city} leads with ${kFmt(top[0].rosinK)}.` : ''}</p>
      </div>
      <RegionSelect testid="cg-data-region" value={dr} onChange={(v) => { setDr(v); setDl(60); }} regions={regions} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi value={kFmt(R)} label={`Rosin vape sales, last ${p.HP} (${kFmt(Ro)} in ${p.HL})`} />
        <Kpi value={kFmt(V)} label={`All vape sales, last ${p.HP} (${kFmt(Vo)} in ${p.HL})`} />
        <Kpi value={pctOf(R, V)} label="Rosin share of vape sales" />
        <Kpi value={signedPct(RP ? RL / RP - 1 : null)} tone={RL >= RP ? 'up' : 'down'} label={`Rosin vape growth, ${p.HQ} vs ${p.HPRV} (all vapes ${signedPct(VP ? VL / VP - 1 : null)})`} />
      </div>
      {rv.length ? (
        <section className={card}>
          <h2 className={TYPE.title}>Rosin vapes by month</h2>
          <p className={TYPE.meta}>All of New York, {p.HPY}. Each bar is that month&apos;s rosin vape sales; the label under it is rosin&apos;s share of all vape sales.{dr ? ` Monthly totals are statewide; ${dr} growth is in the box above.` : ''}</p>
          <div className="grid h-44 items-end gap-1.5" style={{ gridTemplateColumns: `repeat(${rv.length}, minmax(0,1fr))` }} role="img" aria-label="Monthly rosin vape sales">
            {rv.map((x, i) => <div key={i} className="flex h-full flex-col justify-end text-center text-[11px]"><span className="font-medium tabular-nums">{kFmt(x)}</span><i className="mt-1 block bg-cedar" style={{ height: `${Math.max(2, (120 * x) / mx)}px` }} /></div>)}
          </div>
          <div className="grid gap-1.5 text-center text-[11px] text-tertiary" style={{ gridTemplateColumns: `repeat(${rv.length}, minmax(0,1fr))` }}>
            {(market?.months ?? []).map((m, i) => <span key={m}>{m.split(' ')[0]}<br />{pctOf(rv[i] ?? 0, vv[i] ?? 0)}</span>)}
          </div>
        </section>
      ) : null}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="flex flex-col gap-1"><h2 className={TYPE.title}>Top 15 stores in rosin vapes</h2><p className={TYPE.meta}>Last {p.HP}. Click a store to open it. {sellers} of {L.length} stores sold $4K+.</p>{top.map((a) => <Bar key={a.id} row={a} value={a.rosinK ?? 0} max={top[0]?.rosinK ?? 1} sub={`${priorityLabel(a.priority)}${a.brands[0] ? ` · ${a.brands[0][0]}` : ''}`} label={kFmt(a.rosinK)} onOpen={onOpen} />)}</section>
        <section className="flex flex-col gap-1"><h2 className={TYPE.title}>Big vape stores with little rosin</h2><p className={TYPE.meta}>$800K+ in vapes but under $20K in rosin vapes, last {p.HP}. Room to bring rosin in.</p>{gaps.length ? gaps.map((a) => <Bar key={a.id} row={a} value={a.vapeK ?? 0} max={gaps[0]?.vapeK ?? 1} alt sub={`${kFmt(a.rosinK)} rosin`} label={kFmt(a.vapeK)} onOpen={onOpen} />) : <p className={TYPE.meta}>None here.</p>}</section>
      </div>
      {BL.length ? (
        <section className="flex flex-col gap-3" id="competition">
          <h2 className={TYPE.title}>Competition: rosin vape brands</h2>
          <p className={TYPE.meta}>{wl}, last {p.HP} ({p.HPY}). Share = brand&apos;s slice of rosin vape sales.{dr ? ' Built from each store’s top 3 rosin vape brands, so smaller brands are undercounted.' : ` Growth = ${p.HQ} vs ${p.HPRV}.`}</p>
          <Table head={['Brand', 'Rosin vape sales', 'Share', ...(dr ? [] : [p.HL, 'Growth']), dr ? 'Stores (top 3)' : 'Stores carrying']}>
            {BL.slice(0, 15).map((b) => (
              <tr key={b.b} className="border-b border-hairline">
                <td className="p-2"><b>{b.b}</b><span className="mt-1 block h-1.5 bg-bone"><i className={`block h-full ${b.b === 'Other / unbranded' ? 'bg-tertiary' : 'bg-ink'}`} style={{ width: `${Math.max(1, (100 * b.t) / bm)}%` }} /></span></td>
                <td className="p-2 text-right tabular-nums">{kFmt(b.t)}</td>
                <td className="p-2 text-right tabular-nums">{pctOf(b.t, tot)}</td>
                {dr ? null : <><td className="p-2 text-right tabular-nums">{kFmt(b.o)}</td><td className={`p-2 text-right tabular-nums ${b.l3 >= b.p3 ? 'text-pass' : 'text-fail'}`}>{b.p3 ? signedPct(b.l3 / b.p3 - 1) : 'new'}</td></>}
                <td className="p-2 text-right tabular-nums">{b.n}</td>
              </tr>
            ))}
          </Table>
          <div className="grid gap-5 md:grid-cols-2">
            <section><h3 className={TYPE.label}>Who leads the shelf</h3><p className={TYPE.meta}>Number of {wl} stores where each brand is the #1 rosin vape seller.</p>{leads.map(([b, c]) => <div key={b} className="flex justify-between border-b border-hairline py-1.5 text-body-s"><b>{b}</b><span className="tabular-nums">{c}</span></div>)}</section>
            <section><h3 className={TYPE.label}>Open shelves</h3><p className={TYPE.meta}>Stores with $20K+ in rosin vapes where no brand has half the sales. Easier to win a facing.</p>{opens.length ? opens.map((a) => <Line key={a.id} row={a} sub={a.brands.map((x) => x[0]).join(', ')} right={kFmt(a.rosinK)} onOpen={onOpen} />) : <p className={TYPE.meta}>None here.</p>}</section>
          </div>
        </section>
      ) : null}
      <section className="flex flex-col gap-2">
        <h2 className={TYPE.title}>Momentum</h2>
        <p className={TYPE.meta}>{p.HQ} compared with {p.HPRV}.</p>
        <div className="grid gap-5 md:grid-cols-2">
          <section><h3 className={TYPE.label}>Rosin vapes growing fastest</h3><p className={TYPE.meta}>Stores with $6K+ rosin vapes in {p.HQ} and $3K+ in {p.HPRV}.</p>{rg.length ? rg.map((a) => { const g = growth(a.rosinL3, a.rosinP3); return <Line key={a.id} row={a} sub={`${kFmt(a.rosinL3)} rosin, ${p.HQ}`} right={signedPct(g)} tone={(g ?? 0) >= 0 ? 'up' : 'down'} onOpen={onOpen} />; }) : <p className={TYPE.meta}>Not enough rosin sales here.</p>}</section>
          <section><h3 className={TYPE.label}>All vapes growing fastest</h3><p className={TYPE.meta}>Stores with $60K+ vapes in {p.HQ} and $40K+ in {p.HPRV} (leaves out newly opened stores).</p>{gr.length ? gr.map((a) => { const g = growth(a.vapeL3, a.vapeP3); return <Line key={a.id} row={a} sub={`${kFmt(a.vapeL3)} vapes, ${p.HQ}`} right={signedPct(g)} tone={(g ?? 0) >= 0 ? 'up' : 'down'} onOpen={onOpen} />; }) : <p className={TYPE.meta}>No stores.</p>}</section>
        </div>
      </section>
      <section className="flex flex-col gap-1"><h2 className={TYPE.title}>Vape-heavy stores</h2><p className={TYPE.meta}>Stores where vapes are the biggest share of total sales, last {p.HP}, among stores with $400K+ in vapes. Their shoppers come in for vapes.</p>{prem.map((a) => <Line key={a.id} row={a} sub={`${priorityLabel(a.priority)} · ${kFmt(a.rosinK)} rosin vapes · ${kFmt(a.vapeK)} vapes`} right={`${a.vapeSharePct}%`} onOpen={onOpen} />)}</section>
      <section className="flex flex-col gap-2"><h2 className={TYPE.title}>Launch readiness: A stores</h2><div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi value={LA.length} label={`A-priority stores${dr ? ` in ${dr}` : ''}`} /><Kpi value={aCont} label="Contacted so far" /><Kpi value={aBuyer} label="With a buyer or contact on file" /><Kpi value={aOrd} label="Placed an order" /></div></section>
      <section className="flex flex-col gap-2"><h2 className={TYPE.title}>{dr ? 'By city' : 'By region'}</h2>
        <Table head={[dr ? 'City' : 'Region', 'Stores', 'Selling rosin vapes', 'Rosin vapes', 'All vapes', 'Rosin share']}>
          {Object.entries(groups).sort((a, b) => b[1].r - a[1].r).map(([k, g]) => <tr key={k} className="border-b border-hairline"><td className="p-2"><b>{k}</b></td><td className="p-2 text-right">{g.n}</td><td className="p-2 text-right">{g.s}</td><td className="p-2 text-right tabular-nums">{kFmt(g.r)}</td><td className="p-2 text-right tabular-nums">{kFmt(g.v)}</td><td className="p-2 text-right">{pctOf(g.r, g.v)}</td></tr>)}
        </Table>
      </section>
      <section className="flex flex-col gap-2"><h2 className={TYPE.title}>Every store</h2>
        <select data-testid="cg-data-sort" aria-label="Sort" className={`${input} max-w-xs`} value={ds} onChange={(e) => { setDs(e.target.value); setDl(60); }}>
          {[['rosin', `Sort: rosin vapes, ${p.HP}`], ['rosinLast', `Sort: rosin vapes, ${p.HL}`], ['vape', 'Sort: all vapes'], ['share', 'Sort: rosin share'], ['name', 'Sort: name']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Table head={['Priority', 'Store', 'City', `Rosin vapes ${p.HP}`, `Rosin ${p.HL}`, `All vapes ${p.HP}`, 'Rosin share of vapes', 'Top rosin brand']}>
          {T.slice(0, dl).map((a) => <tr key={a.id} className="cursor-pointer border-b border-hairline hover:bg-bone" onClick={() => onOpen(a.id)}><td className="p-2"><Chip tone={priorityTone(a.priority)}>{priorityLabel(a.priority)}</Chip></td><td className="p-2"><b>{a.displayName}</b></td><td className="p-2">{a.city}</td><td className="p-2 text-right tabular-nums">{kFmt(a.rosinK)}</td><td className="p-2 text-right tabular-nums">{kFmt(a.rosinLastK)}</td><td className="p-2 text-right tabular-nums">{kFmt(a.vapeK)}</td><td className="p-2 text-right">{pctOf(a.rosinK ?? 0, a.vapeK ?? 0)}</td><td className="p-2">{a.brands[0]?.[0] ?? 'n/a'}</td></tr>)}
        </Table>
        {T.length > dl ? <button type="button" className={`${btn} ${BTN_OUTLINE} self-start`} onClick={() => setDl(dl + 100)}>Show more</button> : null}
      </section>
      <p className={TYPE.meta}>{SOURCE} {p.HPY}{market?.updated ? `, published ${market.updated.slice(0, 10)}` : ''}. Rosin = Hoodie concentrate type &quot;Rosin&quot; in the Vapes category; it does not separate live rosin from other rosin. Store brand lists show the top 3 rosin vape brands at each store. Stores are matched to the CRM by license; {ALL.length} of {rows.length} CRM stores matched.</p>
    </section>
  );
}

// ------------------------------------------------------------- Pre-roll data
export function PrerollData({ rows, market, onOpen }: { rows: InsightRow[]; market: MarketSeries | null; onOpen: Open }) {
  const p = periods(market);
  const kief = useMemo(() => new Set(market?.prerollKief ?? []), [market]);
  const ALL = rows.filter((a) => a.preroll);
  const regions = regionOptions(ALL);
  const [pr, setPr] = useState(regions[0] ?? '');
  const [ps, setPs] = useState('skus');
  const [pl, setPl] = useState(60);
  if (ALL.length === 0) return <section className="flex flex-col gap-3"><h1 className={TYPE.title}>Hash/rosin pre-rolls</h1><p className={TYPE.body}>Pre-roll data has not been published yet. It comes from the Hoodie store-menu snapshot attached to the next approved Hoodie run.</p></section>;
  const L = ALL.filter((a) => !pr || a.region === pr);
  const wl = pr || 'All of New York';
  const n = (a: InsightRow) => a.preroll?.n ?? 0;
  const br = (a: InsightRow) => a.preroll?.br ?? [];
  const C = L.filter((a) => n(a) > 0);
  const sk = C.reduce((t, a) => t + n(a), 0);
  const HR = C.filter((a) => br(a).some(([b]) => !kief.has(b))).length;
  const g: Record<string, { b: string; s: number; n: number; l: number }> = {};
  C.forEach((a) => br(a).forEach(([b, c], i) => { const o = (g[b] ??= { b, s: 0, n: 0, l: 0 }); o.s += c; o.n++; if (i === 0) o.l++; }));
  const BL = Object.values(g).sort((x, y) => y.n - x.n || y.s - x.s);
  const bm = BL[0]?.n || 1;
  const top = [...C].sort((a, b) => n(b) - n(a)).slice(0, 15);
  const gaps = L.filter((a) => n(a) === 0 && (a.rosinK ?? 0) >= 10).sort((a, b) => (b.rosinK ?? 0) - (a.rosinK ?? 0)).slice(0, 12);
  const both = C.filter((a) => (a.rosinK ?? 0) >= 20).sort((a, b) => (b.rosinK ?? 0) + 5 * n(b) - (a.rosinK ?? 0) - 5 * n(a)).slice(0, 12);
  const reg: Record<string, { n: number; c: number; s: number }> = {};
  L.forEach((a) => { const k = (pr ? a.city : a.region) || 'Other'; const r = (reg[k] ??= { n: 0, c: 0, s: 0 }); r.n++; if (n(a)) { r.c++; r.s += n(a); } });
  const sorters: Record<string, (a: InsightRow, b: InsightRow) => number> = { skus: (a, b) => n(b) - n(a), brands: (a, b) => br(b).length - br(a).length || n(b) - n(a), rosin: (a, b) => (b.rosinK ?? 0) - (a.rosinK ?? 0), name: (a, b) => a.displayName.localeCompare(b.displayName) };
  const T = [...L].sort(sorters[ps]);
  const bn = (b: string) => <>{b}{kief.has(b) ? <span className={TYPE.meta}> (kief)</span> : null}</>;
  const week = ALL[0].preroll?.week ?? '';
  const brandList = market?.prerollBrands?.length ? market.prerollBrands.join(', ') : 'the tracked infused pre-roll brands';
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className={TYPE.title}>Hash/rosin pre-rolls</h1>
        <p className={TYPE.body}>{wl}, store menus week of {week}: <b>{C.length}</b> of {L.length} stores list hash/rosin infused pre-rolls, {sk} SKUs in all.{BL[0] ? ` ${BL[0].b} is on the most menus (${BL[0].n} stores).` : ''}</p>
      </div>
      <RegionSelect testid="cg-preroll-region" value={pr} onChange={(v) => { setPr(v); setPl(60); }} regions={regions} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi value={C.length} label={`Stores listing hash/rosin infused pre-rolls (${pctOf(C.length, L.length)} of ${L.length})`} />
        <Kpi value={sk} label="SKUs on those menus" />
        <Kpi value={C.length ? (sk / C.length).toFixed(1) : '0'} label="SKUs per carrying store" />
        <Kpi value={HR} label="Stores with hash or rosin (not kief only)" />
      </div>
      <section className="flex flex-col gap-2">
        <h2 className={TYPE.title}>Competition: pre-roll brands</h2>
        <p className={TYPE.meta}>{wl}. Stores = menus listing the brand&apos;s infused pre-rolls; #1 = stores where it has the most SKUs.</p>
        <Table head={['Brand', 'Stores', 'Share of carrying stores', 'SKUs', '#1 on the menu']}>
          {BL.length ? BL.map((b) => <tr key={b.b} className="border-b border-hairline"><td className="p-2"><b>{bn(b.b)}</b><span className="mt-1 block h-1.5 bg-bone"><i className="block h-full bg-ink" style={{ width: `${Math.max(1, (100 * b.n) / bm)}%` }} /></span></td><td className="p-2 text-right">{b.n}</td><td className="p-2 text-right">{pctOf(b.n, C.length)}</td><td className="p-2 text-right">{b.s}</td><td className="p-2 text-right">{b.l}</td></tr>) : <tr><td colSpan={5} className="p-2 text-tertiary">No pre-roll listings here.</td></tr>}
        </Table>
      </section>
      <div className="grid gap-5 md:grid-cols-2">
        <section className="flex flex-col gap-1"><h2 className={TYPE.title}>Deepest pre-roll menus</h2><p className={TYPE.meta}>Most hash/rosin infused pre-roll SKUs. Click a store to open it.</p>{top.map((a) => <Bar key={a.id} row={a} value={n(a)} max={n(top[0]) || 1} sub={`${priorityLabel(a.priority)} · ${br(a).slice(0, 2).map((x) => x[0]).join(', ')}`} label={String(n(a))} onOpen={onOpen} />)}</section>
        <section className="flex flex-col gap-1"><h2 className={TYPE.title}>Rosin vape buyers with no pre-rolls</h2><p className={TYPE.meta}>$10K+ in rosin vapes, last {p.HP}, but no hash/rosin infused pre-rolls on the menu. Open the category with CedarGrowth.</p>{gaps.length ? gaps.map((a) => <Line key={a.id} row={a} sub={priorityLabel(a.priority)} right={kFmt(a.rosinK)} onOpen={onOpen} />) : <p className={TYPE.meta}>None here.</p>}</section>
      </div>
      <section className="flex flex-col gap-1"><h2 className={TYPE.title}>Strong on both</h2><p className={TYPE.meta}>$20K+ in rosin vapes and hash/rosin pre-rolls on the menu: pitch the whole CedarGrowth lineup.</p>{both.length ? both.map((a) => <Line key={a.id} row={a} sub={`${priorityLabel(a.priority)} · ${kFmt(a.rosinK)} rosin vapes · ${br(a).slice(0, 2).map((x) => x[0]).join(', ')}`} right={`${n(a)} SKUs`} onOpen={onOpen} />) : <p className={TYPE.meta}>None here.</p>}</section>
      <section className="flex flex-col gap-2"><h2 className={TYPE.title}>{pr ? 'By city' : 'By region'}</h2>
        <Table head={[pr ? 'City' : 'Region', 'Stores', 'Listing pre-rolls', 'Share', 'SKUs']}>
          {Object.entries(reg).sort((a, b) => b[1].c - a[1].c || b[1].n - a[1].n).map(([k, r]) => <tr key={k} className="border-b border-hairline"><td className="p-2"><b>{k}</b></td><td className="p-2 text-right">{r.n}</td><td className="p-2 text-right">{r.c}</td><td className="p-2 text-right">{pctOf(r.c, r.n)}</td><td className="p-2 text-right">{r.s}</td></tr>)}
        </Table>
      </section>
      <section className="flex flex-col gap-2"><h2 className={TYPE.title}>Every store</h2>
        <select data-testid="cg-preroll-sort" aria-label="Sort" className={`${input} max-w-xs`} value={ps} onChange={(e) => { setPs(e.target.value); setPl(60); }}>
          {[['skus', 'Sort: pre-roll SKUs'], ['brands', 'Sort: number of brands'], ['rosin', 'Sort: rosin vapes'], ['name', 'Sort: name']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Table head={['Priority', 'Store', 'City', 'Pre-roll SKUs', 'Brands (SKUs)', `Rosin vapes ${p.HP}`]}>
          {T.slice(0, pl).map((a) => <tr key={a.id} className="cursor-pointer border-b border-hairline hover:bg-bone" onClick={() => onOpen(a.id)}><td className="p-2"><Chip tone={priorityTone(a.priority)}>{priorityLabel(a.priority)}</Chip></td><td className="p-2"><b>{a.displayName}</b></td><td className="p-2">{a.city}</td><td className="p-2 text-right">{n(a)}</td><td className="p-2">{br(a).length ? br(a).map(([b, c], i) => <span key={b}>{i ? ' · ' : ''}{bn(b)} {c}</span>) : 'n/a'}</td><td className="p-2 text-right tabular-nums">{a.vapeK !== null ? kFmt(a.rosinK) : 'n/a'}</td></tr>)}
        </Table>
        {T.length > pl ? <button type="button" className={`${btn} ${BTN_OUTLINE} self-start`} onClick={() => setPl(pl + 100)}>Show more</button> : null}
      </section>
      <p className={TYPE.meta}>Source: Hoodie Analytics, store menus week of {week}: infused pre-rolls from {brandList}. SKUs are menu listings, not sales. Kief-infused brands are marked. Stores not on these menus count as 0.</p>
    </section>
  );
}

// -------------------------------------------------------------- Priority
export function PriorityTable({ rows, market, linked, today, onOpen }: { rows: InsightRow[]; market: MarketSeries | null; linked: Set<string>; today: string; onOpen: Open }) {
  const p = periods(market);
  const [pw, setPw] = useState('');
  const [prg, setPrg] = useState('');
  const [pt, setPt] = useState('ind');
  const [ps, setPs] = useState('open');
  const [pl, setPl] = useState(50);
  const base = rows.filter((a) => a.vapeK !== null && a.priority !== 'verify_open');
  const L = base
    .filter((a) => (!pw || String(a.wave) === pw) && (!prg || a.region === prg) && (pt !== 'ind' || !a.isChain) && (ps !== 'open' || !['not_a_fit', 'first_order', 'active_account'].includes(a.stage ?? '')))
    .map((a) => ({ a, t: tierOf(a) }))
    .sort((x, y) => x.t - y.t || (y.a.rosinK ?? 0) - (x.a.rosinK ?? 0) || (y.a.vapeK ?? 0) - (x.a.vapeK ?? 0));
  const regions = regionOptions(base.filter((a) => !pw || String(a.wave) === pw)).sort();
  const cnt = [1, 2, 3, 4].map((t) => L.filter((x) => x.t === t).length);
  const t1 = L.filter((x) => x.t === 1).reduce((s, x) => s + (x.a.rosinK ?? 0), 0);
  const scope = `${pw ? `Wave ${pw}` : 'All waves'}${prg ? ` · ${prg}` : ''}`;
  const sel = `${input} max-w-[14rem]`;
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className={TYPE.title}>Priority accounts</h1>
        <p className={TYPE.body}>{scope}: {cnt[0]} Tier 1 stores (proven rosin vape buyers, $40K+ in the last {p.HP}) sold <b>{kFmt(t1)}</b> in rosin vapes. Ranked by rosin vape sales, then all vape sales. Hoodie Analytics, {p.HPY}.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select data-testid="cg-priority-wave" aria-label="Wave" className={sel} value={pw} onChange={(e) => { setPw(e.target.value); setPrg(''); setPl(50); }}><option value="">Any wave</option><option value="1">Wave 1</option><option value="2">Wave 2</option><option value="3">Wave 3</option></select>
        <select data-testid="cg-priority-region" aria-label="Region" className={sel} value={prg} onChange={(e) => { setPrg(e.target.value); setPl(50); }}><option value="">Any region</option>{regions.map((r) => <option key={r}>{r}</option>)}</select>
        <select data-testid="cg-priority-chains" aria-label="Store type" className={sel} value={pt} onChange={(e) => { setPt(e.target.value); setPl(50); }}><option value="ind">Independents only</option><option value="all">Include chains</option></select>
        <select data-testid="cg-priority-ordering" aria-label="Stage" className={sel} value={ps} onChange={(e) => { setPs(e.target.value); setPl(50); }}><option value="open">Not yet ordering</option><option value="all">Any stage</option></select>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[1, 2, 3, 4].map((t) => <Kpi key={t} value={cnt[t - 1]} label={`Tier ${t}: ${TIER_RULE[t]}`} />)}</div>
      <Table head={['#', 'Tier', 'Store', 'City', 'Wave', 'CRM priority', 'Stage', `Rosin vapes ${p.HP}`, `All vapes ${p.HP}`, 'Rosin trend', 'Top rosin brand', 'Contact', 'Why']}>
        {L.length ? L.slice(0, pl).map(({ a, t }, i) => {
          const R = reasons(a, p, today, linked);
          return (
            <tr key={a.id} data-testid={`cg-priority-row-${a.id}`} className="cursor-pointer border-b border-hairline align-top hover:bg-bone" onClick={() => onOpen(a.id)}>
              <td className="p-2 text-right">{i + 1}</td>
              <td className="p-2"><Chip tone={t === 1 ? 'pass' : t === 2 ? 'cedar' : 'neutral'}>Tier {t}</Chip></td>
              <td className="p-2"><b>{a.displayName}</b></td>
              <td className="p-2">{a.city}</td>
              <td className="p-2 text-right">{a.wave ?? ''}</td>
              <td className="p-2"><Chip tone={priorityTone(a.priority)}>{priorityLabel(a.priority)}</Chip></td>
              <td className="p-2">{a.stageLabel}</td>
              <td className="p-2 text-right tabular-nums">{kFmt(a.rosinK)}</td>
              <td className="p-2 text-right tabular-nums">{kFmt(a.vapeK)}</td>
              <td className="p-2 text-right">{(a.rosinP3 ?? 0) >= 1 ? signedPct(growth(a.rosinL3, a.rosinP3)) : 'n/a'}</td>
              <td className="p-2">{a.brands[0] ? <>{a.brands[0][0]}{openShelf(a) ? <span className={TYPE.meta}> (open shelf)</span> : null}</> : 'n/a'}</td>
              <td className="p-2">{a.buyerName || a.storeEmail || a.storePhone || linked.has(a.id) ? 'Yes' : <span className={TYPE.meta}>No</span>}</td>
              <td className="p-2"><span className={TYPE.meta}><b>{R.head}.</b> {R.act}</span></td>
            </tr>
          );
        }) : <tr><td colSpan={13} className="p-2 text-tertiary">No stores match these filters.</td></tr>}
      </Table>
      {L.length > pl ? <button type="button" data-testid="cg-priority-more" className={`${btn} ${BTN_OUTLINE} self-start`} onClick={() => setPl(pl + 50)}>Show more ({L.length - pl} left)</button> : null}
      <p className={TYPE.meta}>Tiers use the same Hoodie numbers for every wave, so you can compare across waves. &quot;CRM priority&quot; is the launch plan. Open shelf = no brand has half the store&apos;s rosin vape sales. Rosin trend = {p.HQ} vs {p.HPRV}. Click a store to open it.</p>
    </section>
  );
}

// ---------------------------------------------------------------- Today
export function WorthKnowing({ rows, market, linked, today, onOpen }: { rows: InsightRow[]; market: MarketSeries | null; linked: Set<string>; today: string; onOpen: Open }) {
  const p = periods(market);
  const kief = new Set(market?.prerollKief ?? []);
  const lines = keyData(rows, market, p, kief, linked, today).filter((x) => !/^(Overdue|Contacts):/.test(x.text));
  const [more, setMore] = useState(false);
  const shown = more ? lines : lines.slice(0, 3);
  return (
    <section className={card}>
      <h2 className={TYPE.title}>Worth knowing</h2>
      {shown.length ? shown.map((x) => (
        <p key={x.text} className={TYPE.body}>
          {x.text}
          {x.ids.length ? <span className="block">{x.ids.map((id) => { const r = rows.find((a) => a.id === id); return r ? <button key={id} type="button" className="mr-3 text-caption text-cedar underline" onClick={() => onOpen(id)}>Open {r.displayName}</button> : null; })}</span> : null}
        </p>
      )) : <p className={TYPE.meta}>Nothing new.</p>}
      {lines.length > 3 ? <button type="button" className={`${btn} ${BTN_QUIET} self-start`} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button> : null}
    </section>
  );
}

export function TopTargets({ rows, onOpen }: { rows: InsightRow[]; onOpen: Open }) {
  const list = topTargets(rows).slice(0, 5);
  const hasPre = rows.some((a) => a.preroll);
  return (
    <section className="flex flex-col gap-1">
      <h2 className={TYPE.title}>Top targets</h2>
      <p className={TYPE.meta}>A stores you haven&apos;t contacted yet, ranked for the whole CedarGrowth lineup: rosin vape sales plus hash/rosin pre-rolls on the menu.</p>
      {list.length ? list.map((a) => (
        <button key={a.id} type="button" className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-hairline py-2 text-left" onClick={() => onOpen(a.id)}>
          <Chip tone={priorityTone(a.priority)}>{priorityLabel(a.priority)}</Chip>
          <span><span className="block text-body-s font-medium text-primary">{a.displayName}</span><span className={TYPE.meta}>{a.city} · {a.stageLabel}{a.nextStep ? ` · ${a.nextStep}` : ''}</span></span>
          <span className="text-right text-body-s tabular-nums">{a.vapeK !== null ? kFmt(a.rosinK) : 'n/a'}{hasPre && a.preroll ? <span className={`block ${TYPE.meta}`}>{a.preroll.n ? `${a.preroll.n} pre-rolls` : 'No pre-rolls'}</span> : null}</span>
        </button>
      )) : <p className={TYPE.meta}>Every A store has been contacted.</p>}
      <a className={`${btn} ${BTN_QUIET} self-start`} href="#priority">See all priority accounts</a>
    </section>
  );
}

// -------------------------------------------------------- Store drawer
export function StoreInsights({ row, rows, market, contacts, linked, today, lastActivity, priceLine }: { row: InsightRow; rows: InsightRow[]; market: MarketSeries | null; contacts: InsightContact[]; linked: Set<string>; today: string; lastActivity: { happenedOn: string; kind: string; summary: string } | null; priceLine: string }) {
  const p = periods(market);
  const kief = new Set(market?.prerollKief ?? []);
  const R = reasons(row, p, today, linked);
  const P = pitchPointsFor(row, p, contacts, lastActivity, priceLine, kief, rows.some((a) => a.preroll));
  const vg = growth(row.vapeL3, row.vapeP3);
  const rgw = (row.rosinP3 ?? 0) >= 1 ? growth(row.rosinL3, row.rosinP3) : null;
  const dt = 'text-caption text-tertiary';
  const dd = 'text-body-s text-primary';
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-card border border-hairline bg-bone p-3">
        <p className={TYPE.bodyStrong}>Why this account: {R.head} {R.tier < 5 ? <Chip tone={R.tier === 1 ? 'pass' : 'neutral'}>Tier {R.tier}</Chip> : null}</p>
        <ul className="ml-4 mt-1 list-disc">{R.lines.map((l) => <li key={l} className={TYPE.body}>{l}</li>)}</ul>
        {R.act ? <p className={TYPE.body}><b>Next:</b> {R.act}</p> : null}
      </div>
      <details className="rounded-card border border-hairline p-3" open>
        <summary className={`${TYPE.label} cursor-pointer`}>Pitch points</summary>
        <ul className="mt-1 flex flex-col gap-1">{P.map(([k, t]) => <li key={k} className={TYPE.body}><b>{k}:</b> {t}</li>)}</ul>
      </details>
      <dl className="grid grid-cols-[7.5em_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <dt className={dt}>Find online</dt>
        <dd className={dd}>{findLinks(row).map(([n, u], i) => <span key={n}>{i ? ' · ' : ''}<a className="text-cedar underline" href={u} target="_blank" rel="noopener noreferrer">{n}</a></span>)}</dd>
        {row.vapeK !== null ? (
          <>
            <dt className={dt}>Rosin vapes</dt>
            <dd className={dd}>{(row.rosinK ?? 0) >= 1 ? <><b>{row.rosinRank ? `#${row.rosinRank}` : ''}</b> NY store · {kFmt(row.rosinK)} {p.HP} · {kFmt(row.rosinLastK)} in {p.HLL} · {pctOf(row.rosinK ?? 0, row.vapeK ?? 0)} of its vape sales</> : `Little or no rosin vape sales in ${p.HP}`}<span className={`block ${TYPE.meta}`}>Hoodie Analytics, concentrate type &quot;Rosin&quot;</span></dd>
            {row.brands.length ? <><dt className={dt}>Rosin brands on shelf</dt><dd className={dd}>{row.brands.map(([b, v], i) => <span key={b}>{i ? ' · ' : ''}<b>{b}</b> {kFmt(v)}{row.rosinK ? ` (${Math.round((100 * v) / row.rosinK)}%)` : ''}</span>)}<span className={`block ${TYPE.meta}`}>Top rosin vape brands at this store, last {p.HP}: who CedarGrowth is up against</span></dd></> : null}
            {vg !== null ? <><dt className={dt}>Trend</dt><dd className={dd}>Vapes {signedPct(vg)} · rosin vapes {signedPct(rgw)} <span className={TYPE.meta}>({p.HQ} vs {p.HPRV})</span></dd></> : null}
            <dt className={dt}>All vape sales</dt>
            <dd className={dd}>{row.vapeRank ? <b>#{row.vapeRank} NY store · </b> : null}{kFmt(row.vapeK)} {p.HP} · {kFmt(row.vapeLastK)} in {p.HLL}{row.vapeSharePct !== null ? ` · vapes are ${row.vapeSharePct}% of the store's sales` : ''}<span className={`block ${TYPE.meta}`}>Hoodie Analytics{row.hoodieName ? `, listed as "${row.hoodieName}"` : ''}</span></dd>
            {row.totalK ? <><dt className={dt}>Total store sales</dt><dd className={dd}>{row.totalRank ? <b>#{row.totalRank} NY store · </b> : null}{kFmt(row.totalK)} all categories, {p.HP}</dd></> : null}
          </>
        ) : <><dt className={dt}>Vape sales</dt><dd className={TYPE.meta}>Not matched in Hoodie</dd></>}
        {row.preroll ? <><dt className={dt}>Hash/rosin pre-rolls</dt><dd className={dd}>{row.preroll.n ? <><b>{row.preroll.n}</b> infused pre-roll SKUs on the menu · {row.preroll.br.map(([b, c], i) => <span key={b}>{i ? ' · ' : ''}<b>{b}</b> {c}{kief.has(b) ? <span className={TYPE.meta}> (kief)</span> : null}</span>)}</> : 'None on the menu from the hash/rosin pre-roll brands'}<span className={`block ${TYPE.meta}`}>Hoodie Analytics, store menus week of {row.preroll.week}: who CedarGrowth pre-rolls are up against</span></dd></> : null}
        <dt className={dt}>Store type</dt>
        <dd className={dd}>{row.isChain ? 'Chain or registered organization' : 'Independent'}</dd>
      </dl>
    </div>
  );
}

export { tierOf };
