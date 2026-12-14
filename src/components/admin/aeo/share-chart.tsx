import { aeoSpan } from '@/lib/admin/aeo/analytics';
import type { AeoModel, BarModel } from '@/lib/admin/aeo/types';
import { ChartFrame } from './chart-frame';

function Bars({ rows, wide }: { rows: BarModel[]; wide?: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.key} className="flex min-h-[44px] items-center gap-3">
          <span className={`${wide ? 'w-40' : 'w-16'} shrink-0 truncate font-mono text-caption-m text-secondary`}>{wide ? row.label : row.mark}</span>
          <span className="relative h-3 flex-1 bg-bone">
            <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${row.width}%` }} />
          </span>
          <span className="w-12 shrink-0 text-right font-mono text-caption-m tabular-nums text-primary">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

function BarChart({ title, rows, model, wide }: { title: string; rows: BarModel[]; model: AeoModel; wide?: boolean }) {
  const empty = rows.length === 0;
  return (
    <ChartFrame
      title={title}
      className={aeoSpan('chart', 1, 4)}
      empty={empty}
      caption={model.emptyCaption}
      ariaLabel={empty ? `${title}. ${model.emptyCaption}` : title}
      ticks={model.ticks}
      bars={empty ? undefined : <Bars rows={rows} wide={wide} />}
      table={(
        <>
          <caption>{empty ? model.emptyCaption : title}</caption>
          {empty ? (
            <tbody><tr><td>{model.emptyCaption}</td></tr></tbody>
          ) : (
            <tbody>
              {rows.map((row) => <tr key={row.key}><th scope="row">{row.label}</th><td>{row.value}</td></tr>)}
            </tbody>
          )}
        </>
      )}
    />
  );
}

export function ShareChart({ model }: { model: AeoModel }) {
  return <BarChart title="Share of voice by engine" rows={model.share} model={model} />;
}

export function CitationChart({ model }: { model: AeoModel }) {
  return <BarChart title="Citations by source domain" rows={model.citations} model={model} wide />;
}
