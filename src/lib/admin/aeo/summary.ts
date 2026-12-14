// Weekly per-engine rollup. Computed for a later screen. Nothing here is rendered.

import { ENGINES, type EngineId } from './catalog';
import { averagePosition, citationRate, mentionRate } from './analytics';
import type { RunRow, WeekSummary } from './types';

function weekStart(ms: number): string {
  const date = new Date(ms);
  const day = date.getUTCDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - mondayOffset)).toISOString().slice(0, 10);
}

export function weeklyRollup(runs: readonly RunRow[]): WeekSummary[] {
  const groups = new Map<string, RunRow[]>();
  for (const run of runs) {
    const at = Date.parse(run.runAt);
    if (!Number.isFinite(at)) continue;
    const key = `${weekStart(at)}\u0000${run.engine}`;
    const list = groups.get(key) ?? [];
    list.push(run);
    groups.set(key, list);
  }
  const rows: WeekSummary[] = [];
  for (const [key, group] of groups) {
    const [week, engine] = key.split('\u0000');
    rows.push({
      week,
      engine: engine as EngineId,
      runs: group.length,
      answered: group.filter((run) => run.responseState === 'answered').length,
      refused: group.filter((run) => run.responseState === 'refused').length,
      hedged: group.filter((run) => run.responseState === 'hedged').length,
      mentionRate: mentionRate(group),
      citationRate: citationRate(group),
      averagePosition: averagePosition(group),
    });
  }
  const order = new Map(ENGINES.map((engine, index) => [engine.id, index]));
  return rows.sort((a, b) => a.week.localeCompare(b.week) || (order.get(a.engine) ?? 0) - (order.get(b.engine) ?? 0));
}
