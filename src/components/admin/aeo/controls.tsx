import Link from 'next/link';
import { ENGINES } from '@/lib/admin/aeo/catalog';
import { analyticsHref, withEngine, withMetric, withRange } from '@/lib/admin/aeo/analytics';
import type { AnalyticsQuery, MetricKey, RangeKey } from '@/lib/admin/aeo/types';
import { RefreshButton } from './refresh';

const chip = (active: boolean) => {
  const base = 'inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-pill border px-4 text-body-m font-medium motion-safe:transition motion-safe:duration-hover';
  return active
    ? `${base} border-ink bg-ink text-inverse`
    : `${base} border-hairline bg-clinical text-secondary hover:border-cedar/50 hover:bg-cedar/10 hover:text-cedar`;
};

// AEO and SEO are tabs. Range, engine, and metric controls stay chips.
const tab = (active: boolean) => chip(active).replace('rounded-pill', 'rounded-none');

const RANGES: { id: RangeKey; label: string }[] = [
  { id: 7, label: '7 days' },
  { id: 30, label: '30 days' },
  { id: 90, label: '90 days' },
  { id: 'all', label: 'All' },
];

const METRICS: { id: MetricKey; label: string }[] = [
  { id: 'mention', label: 'Mention rate' },
  { id: 'citation', label: 'Citation rate' },
];

export function AeoControls({ path, query }: { path: '/admin/aeo' | '/admin/aeo/seo'; query: AnalyticsQuery }) {
  const showEngines = path === '/admin/aeo';
  return (
    <div className="relative z-10 flex flex-col gap-4 rounded-none border border-hairline/60 bg-clinical p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-1 rounded-none border border-hairline bg-clinical p-1" role="navigation" aria-label="AEO or SEO">
          <Link href={analyticsHref('/admin/aeo', query)} aria-current={path === '/admin/aeo' ? 'page' : undefined} className={tab(path === '/admin/aeo')}>AEO</Link>
          <Link href={analyticsHref('/admin/aeo/seo', query)} aria-current={path === '/admin/aeo/seo' ? 'page' : undefined} className={tab(path === '/admin/aeo/seo')}>SEO</Link>
        </div>
        <RefreshButton />
      </div>
      {showEngines ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Link href={analyticsHref(path, withEngine(query, 'all'))} aria-pressed={query.engines.length === 0} className={chip(query.engines.length === 0)}>All</Link>
          {ENGINES.map((engine) => {
            const active = query.engines.includes(engine.id);
            return (
              <Link key={engine.id} href={analyticsHref(path, withEngine(query, engine.id))} aria-pressed={active} className={chip(active)}>
                <span className="mr-2 font-mono text-caption">{engine.mark}</span>
                {engine.label}
              </Link>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {RANGES.map((range) => (
          <Link key={range.id} href={analyticsHref(path, withRange(query, range.id))} aria-pressed={query.range === range.id} className={chip(query.range === range.id)}>{range.label}</Link>
        ))}
      </div>
      {showEngines ? (
        <div className="flex flex-wrap gap-2">
          {METRICS.map((metric) => (
            <Link key={metric.id} href={analyticsHref(path, withMetric(query, metric.id))} aria-pressed={query.metric === metric.id} className={chip(query.metric === metric.id)}>{metric.label}</Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
