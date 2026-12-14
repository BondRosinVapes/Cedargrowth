// Figures for the answer-engine page. Every number comes from stored rows.
// An empty list stays unmeasured. This file ships no rows of its own.

import { ENGINES, type EngineId } from './catalog';
import type {
  AeoBundle,
  AeoModel,
  AnalyticsQuery,
  AxisTick,
  BarModel,
  CitationRow,
  EngineModel,
  HeatCell,
  HeatRow,
  HeatStep,
  KpiModel,
  LinePoint,
  LineSeries,
  MetricKey,
  RangeKey,
  RunRow,
} from './types';

export const AEO_TIME_ZONE = 'UTC';
export const AEO_TIME_ZONE_LABEL = 'UTC';
export const CAPTION_EMPTY = 'No runs on file';
export const CAPTION_UNMEASURED = 'Not yet measured';
export const SOURCE_UNREAD = "This panel's source could not be read.";

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function one(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export function parseAnalyticsQuery(input: Record<string, string | string[] | undefined>): AnalyticsQuery {
  const rangeRaw = one(input.range);
  const range: RangeKey = rangeRaw === '7' || rangeRaw === '30' || rangeRaw === '90' ? Number(rangeRaw) as 7 | 30 | 90 : 'all';
  const metric: MetricKey = one(input.metric) === 'citation' ? 'citation' : 'mention';
  const enginesRaw = one(input.engines).trim();
  const asked = enginesRaw === '' || enginesRaw === 'all' ? [] : enginesRaw.split(',').map((part) => part.trim());
  const engines = ENGINES.map((engine) => engine.id).filter((id) => asked.includes(id));
  return { range, engines, metric };
}

export function analyticsHref(path: string, query: AnalyticsQuery): string {
  const params = new URLSearchParams();
  if (query.range !== 'all') params.set('range', String(query.range));
  if (query.engines.length) params.set('engines', query.engines.join(','));
  if (query.metric !== 'mention') params.set('metric', query.metric);
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

export function withEngine(query: AnalyticsQuery, engine: EngineId | 'all'): AnalyticsQuery {
  if (engine === 'all') return { ...query, engines: [] };
  if (query.engines.length === 0) return { ...query, engines: [engine] };
  const next = query.engines.includes(engine)
    ? query.engines.filter((id) => id !== engine)
    : [...query.engines, engine];
  const engines = ENGINES.map((item) => item.id).filter((id) => next.includes(id));
  return { ...query, engines };
}

export function withRange(query: AnalyticsQuery, range: RangeKey): AnalyticsQuery {
  return { ...query, range };
}

export function withMetric(query: AnalyticsQuery, metric: MetricKey): AnalyticsQuery {
  return { ...query, metric };
}

export function formatRunAt(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${hh}:${mm} ${AEO_TIME_ZONE_LABEL}`;
}

export function formatPercent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

export function mentionRate(runs: readonly RunRow[]): number | null {
  const judged = runs.filter((run) => run.mentioned === true || run.mentioned === false);
  if (!judged.length) return null;
  return judged.filter((run) => run.mentioned === true).length / judged.length;
}

export function citationRate(runs: readonly RunRow[]): number | null {
  const open = runs.filter((run) => run.responseState === 'answered' || run.responseState === 'hedged');
  if (!open.length) return null;
  return open.filter((run) => run.citedUrls.length > 0).length / open.length;
}

export function averagePosition(runs: readonly RunRow[]): number | null {
  const values = runs.map((run) => run.position).filter((value): value is number => typeof value === 'number');
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function filterRuns(runs: readonly RunRow[], query: AnalyticsQuery, nowMs: number): RunRow[] {
  const selected = query.engines.length ? new Set(query.engines) : null;
  const min = query.range === 'all' ? null : nowMs - query.range * DAY_MS;
  return runs.filter((run) => {
    if (selected && !selected.has(run.engine)) return false;
    if (min === null) return true;
    const at = Date.parse(run.runAt);
    return Number.isFinite(at) && at >= min;
  });
}

function previousRuns(runs: readonly RunRow[], query: AnalyticsQuery, nowMs: number): RunRow[] {
  if (query.range === 'all') return [];
  const span = query.range * DAY_MS;
  const end = nowMs - span;
  const start = nowMs - span * 2;
  const selected = query.engines.length ? new Set(query.engines) : null;
  return runs.filter((run) => {
    if (selected && !selected.has(run.engine)) return false;
    const at = Date.parse(run.runAt);
    return Number.isFinite(at) && at >= start && at < end;
  });
}

function signedNumber(value: number, digits: number): string {
  const text = value.toFixed(digits);
  return value > 0 ? `+${text}` : text;
}

function rateDelta(current: number | null, previous: number | null, bothHaveRows: boolean): string | null {
  if (!bothHaveRows || current === null || previous === null) return null;
  return `${signedNumber((current - previous) * 100, 1)} pp`;
}

function countDelta(current: number | null, previous: number | null, bothHaveRows: boolean): string | null {
  if (!bothHaveRows || current === null || previous === null) return null;
  return signedNumber(current - previous, 0);
}

function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00.000Z`);
}

function addDays(day: string, count: number): string {
  return new Date(dayStart(day) + count * DAY_MS).toISOString().slice(0, 10);
}

export function daysEnding(endMs: number, count: number): string[] {
  const end = utcDay(endMs);
  const days: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) days.push(addDays(end, -i));
  return days;
}

function enumerateDays(start: string, end: string): string[] {
  const days: string[] = [];
  let cursor = start;
  while (cursor <= end && days.length < 4000) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

export function axisDays(range: RangeKey, runs: readonly RunRow[], nowMs: number): string[] {
  if (range !== 'all') return daysEnding(nowMs, range);
  if (!runs.length) return daysEnding(nowMs, 30);
  const stamps = runs.map((run) => Date.parse(run.runAt)).filter((ms) => Number.isFinite(ms));
  if (!stamps.length) return daysEnding(nowMs, 30);
  const first = utcDay(Math.min(...stamps));
  const last = utcDay(Math.max(...stamps, nowMs));
  return enumerateDays(first, last);
}

function tickLabel(day: string): string {
  const date = new Date(dayStart(day));
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()}`;
}

export function axisTicks(days: readonly string[]): AxisTick[] {
  if (!days.length) return [];
  const indexes = days.length <= 7
    ? days.map((_, index) => index)
    : [0, 1, 2, 3, 4].map((slot) => Math.round((slot * (days.length - 1)) / 4));
  const unique = [...new Set(indexes)];
  return unique.map((index) => ({
    t: days.length === 1 ? 0.5 : index / (days.length - 1),
    label: tickLabel(days[index] ?? days[0]),
  }));
}

function dayIndex(days: readonly string[], iso: string): number {
  const day = utcDay(Date.parse(iso));
  return days.indexOf(day);
}

function pointT(index: number, count: number): number {
  if (count <= 1) return 0.5;
  return index / (count - 1);
}

function dailyRate(runs: readonly RunRow[], metric: MetricKey): number | null {
  return metric === 'citation' ? citationRate(runs) : mentionRate(runs);
}

function seriesFor(runs: readonly RunRow[], days: readonly string[], metric: MetricKey): LineSeries[] {
  return ENGINES.map((engine) => {
    const points: LinePoint[] = [];
    days.forEach((day, index) => {
      const onDay = runs.filter((run) => run.engine === engine.id && utcDay(Date.parse(run.runAt)) === day);
      const rate = dailyRate(onDay, metric);
      if (rate === null) return;
      points.push({
        dayIndex: index,
        t: pointT(index, days.length),
        rate,
        label: `${engine.label}, ${tickLabel(day)}, ${formatPercent(rate)}`,
      });
    });
    return { id: engine.id, mark: engine.mark, points };
  }).filter((series) => series.points.length > 0);
}

function hostOf(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(withScheme).hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    return host || null;
  } catch {
    return null;
  }
}

function barsFromCounts(rows: { key: string; label: string; mark: string; value: number }[]): BarModel[] {
  const kept = rows.filter((row) => row.value > 0).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const max = kept[0]?.value ?? 0;
  return kept.map((row) => ({ ...row, width: max > 0 ? (row.value / max) * 100 : 0 }));
}

export function citationBars(runs: readonly RunRow[], citations: readonly CitationRow[], query: AnalyticsQuery): BarModel[] {
  if (query.range === 'all' && citations.length) {
    const selected = query.engines.length ? new Set<string>(query.engines) : null;
    const totals = new Map<string, number>();
    for (const row of citations) {
      const matchesEngine = !selected || selected.has(row.engine) || row.engine === 'all';
      if (!matchesEngine) continue;
      totals.set(row.domain, (totals.get(row.domain) ?? 0) + row.citations);
    }
    return barsFromCounts([...totals.entries()].map(([domain, value]) => ({ key: domain, label: domain, mark: domain, value }))).slice(0, 8);
  }
  const totals = new Map<string, number>();
  for (const run of runs) {
    for (const url of run.citedUrls) {
      const host = hostOf(url);
      if (!host) continue;
      totals.set(host, (totals.get(host) ?? 0) + 1);
    }
  }
  return barsFromCounts([...totals.entries()].map(([domain, value]) => ({ key: domain, label: domain, mark: domain, value }))).slice(0, 8);
}

function heatStep(rate: number): HeatStep {
  if (rate <= 0) return 0;
  if (rate < 0.25) return 1;
  if (rate < 0.5) return 2;
  if (rate < 0.75) return 3;
  return 4;
}

function heatRows(runs: readonly RunRow[], prompts: AeoBundle['prompts']): HeatRow[] {
  const ids = [...new Set(runs.map((run) => run.promptId))].sort();
  const labels = new Map(prompts.map((prompt) => [prompt.id, prompt.prompt]));
  return ids.map((id) => {
    const cells: HeatCell[] = ENGINES.map((engine) => {
      const cellRuns = runs.filter((run) => run.promptId === id && run.engine === engine.id);
      const rate = mentionRate(cellRuns);
      if (!cellRuns.length || rate === null) return { text: CAPTION_UNMEASURED, step: null };
      return { text: formatPercent(rate), step: heatStep(rate) };
    });
    return { id, label: labels.get(id) || id, cells };
  });
}

function kpi(
  id: string,
  label: string,
  value: string | null,
  delta: string | null,
  caption: string,
): KpiModel {
  return { id, label, value, delta, caption };
}

function engineCards(runs: readonly RunRow[], days: readonly string[], metric: MetricKey, caption: string, unmeasured: string | null): EngineModel[] {
  return ENGINES.map((engine) => {
    const mine = runs.filter((run) => run.engine === engine.id);
    if (!mine.length) {
      return {
        id: engine.id,
        label: engine.label,
        mark: engine.mark,
        empty: true,
        mention: null,
        citations: null,
        lastRun: null,
        spark: [],
        caption,
        unmeasured,
      };
    }
    const rate = mentionRate(mine);
    const cited = mine.reduce((sum, run) => sum + run.citedUrls.length, 0);
    const latest = mine.map((run) => run.runAt).sort().at(-1) ?? null;
    const spark = days.flatMap((day, index) => {
      const onDay = mine.filter((run) => utcDay(Date.parse(run.runAt)) === day);
      const point = dailyRate(onDay, metric);
      if (point === null) return [];
      return [{ t: pointT(index, days.length), rate: point }];
    });
    return {
      id: engine.id,
      label: engine.label,
      mark: engine.mark,
      empty: false,
      mention: rate === null ? null : formatPercent(rate),
      citations: String(cited),
      lastRun: latest ? formatRunAt(latest) : null,
      spark,
      caption,
      unmeasured,
    };
  });
}

export function aeoSpan(kind: 'kpi' | 'engine' | 'chart', index: number, total: number): string {
  if (kind === 'chart') return 'md:col-span-3 xl:col-span-6';
  if (kind === 'engine') {
    const lastTwo = total % 4 === 2 && index >= total - 2;
    return lastTwo ? 'md:col-span-3 xl:col-span-6' : 'md:col-span-3 xl:col-span-3';
  }
  if (total === 5) {
    const md = index === 4 ? 'md:col-span-6' : 'md:col-span-3';
    const xl = index < 3 ? 'xl:col-span-4' : 'xl:col-span-6';
    return `${md} ${xl}`;
  }
  return 'md:col-span-3 xl:col-span-4';
}

export function buildAeoModel(bundle: AeoBundle, query: AnalyticsQuery, nowMs: number): AeoModel {
  const current = filterRuns(bundle.runs, query, nowMs);
  const previous = previousRuns(bundle.runs, query, nowMs);
  const both = current.length > 0 && previous.length > 0;
  const days = axisDays(query.range, current, nowMs);
  const engines = new Set(current.map((run) => run.engine));
  const prompts = new Set(current.map((run) => run.promptId));
  const prevEngines = new Set(previous.map((run) => run.engine));
  const prevPrompts = new Set(previous.map((run) => run.promptId));
  const mention = mentionRate(current);
  const prevMention = mentionRate(previous);
  const citation = citationRate(current);
  const prevCitation = citationRate(previous);
  const position = averagePosition(current);
  const prevPosition = averagePosition(previous);
  const latest = current.map((run) => run.runAt).sort().at(-1) ?? null;
  const share = barsFromCounts(ENGINES.map((engine) => ({
    key: engine.id,
    label: engine.label,
    mark: engine.mark,
    value: current.filter((run) => run.engine === engine.id && run.mentioned === true).length,
  })));
  return {
    unread: false,
    emptyCaption: CAPTION_EMPTY,
    kpis: [
      kpi('engines', 'Engines tracked', current.length ? String(engines.size) : null, countDelta(current.length ? engines.size : null, previous.length ? prevEngines.size : null, both), CAPTION_UNMEASURED),
      kpi('prompts', 'Prompts tracked', current.length ? String(prompts.size) : null, countDelta(current.length ? prompts.size : null, previous.length ? prevPrompts.size : null, both), CAPTION_UNMEASURED),
      kpi('mention', 'Brand mention rate', mention === null ? null : formatPercent(mention), rateDelta(mention, prevMention, both), CAPTION_UNMEASURED),
      kpi('citation', 'Citation share', citation === null ? null : formatPercent(citation), rateDelta(citation, prevCitation, both), CAPTION_UNMEASURED),
      kpi('position', 'Average answer position', position === null ? null : position.toFixed(1), both && position !== null && prevPosition !== null ? signedNumber(position - prevPosition, 1) : null, CAPTION_UNMEASURED),
      kpi('last', 'Last run', latest ? formatRunAt(latest) : null, null, CAPTION_UNMEASURED),
    ],
    engines: engineCards(current, days, query.metric, CAPTION_EMPTY, CAPTION_UNMEASURED),
    allEnginesEmpty: current.length === 0,
    lineTitle: query.metric === 'citation' ? 'Citation rate over time' : 'Mention rate over time',
    line: seriesFor(current, days, query.metric),
    ticks: axisTicks(days),
    share,
    citations: citationBars(current, bundle.citations, query),
    heat: heatRows(current, bundle.prompts),
  };
}

export function unreadAeoModel(reason: string, query: AnalyticsQuery, nowMs: number): AeoModel {
  const model = buildAeoModel({ prompts: [], runs: [], citations: [] }, query, nowMs);
  const blank = (label: string, id: string): KpiModel => ({ id, label, value: null, delta: null, caption: reason });
  return {
    ...model,
    unread: true,
    emptyCaption: reason,
    kpis: [
      blank('Engines tracked', 'engines'),
      blank('Prompts tracked', 'prompts'),
      blank('Brand mention rate', 'mention'),
      blank('Citation share', 'citation'),
      blank('Average answer position', 'position'),
      blank('Last run', 'last'),
    ],
    engines: model.engines.map((engine) => ({ ...engine, caption: reason, unmeasured: null })),
  };
}

export function emptySeoKpis(): KpiModel[] {
  const labels = ['Impressions', 'Clicks', 'CTR', 'Average position', 'Indexed pages'];
  return labels.map((label) => ({
    id: label.toLowerCase().replace(/\s+/g, '-'),
    label,
    value: null,
    delta: null,
    caption: CAPTION_UNMEASURED,
  }));
}
