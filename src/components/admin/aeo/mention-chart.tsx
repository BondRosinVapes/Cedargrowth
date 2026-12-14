import { ENGINES } from '@/lib/admin/aeo/catalog';
import { aeoSpan } from '@/lib/admin/aeo/analytics';
import type { AeoModel, LinePoint } from '@/lib/admin/aeo/types';
import { ChartFrame } from './chart-frame';

const DASH = ['0', '6 4', '2 3', '8 3 2 3', '1 2', '10 4', '4 2', '6 2 2 2', '3 3', '12 3'];
const FADE = ['1', '0.85', '0.7', '0.55', '0.9', '0.6', '0.75', '0.5', '0.8', '0.65'];

function paths(points: LinePoint[]): string[] {
  const drawn: string[] = [];
  let path = '';
  let previous = -999;
  for (const point of points) {
    const x = (point.t * 576).toFixed(2);
    const y = (160 - point.rate * 160).toFixed(2);
    if (previous >= 0 && point.dayIndex === previous + 1) path += ` L ${x} ${y}`;
    else {
      if (path) drawn.push(path);
      path = `M ${x} ${y}`;
    }
    previous = point.dayIndex;
  }
  if (path) drawn.push(path);
  return drawn;
}

export function MentionChart({ model }: { model: AeoModel }) {
  const empty = model.line.length === 0;
  const hits = model.line.flatMap((series) => series.points.map((point) => (
    <button
      key={`${series.id}-${point.dayIndex}`}
      type="button"
      className="absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${point.t * 100}%`, top: `${(1 - point.rate) * 100}%` }}
      aria-label={point.label}
    />
  )));
  return (
    <ChartFrame
      title={model.lineTitle}
      className={aeoSpan('chart', 0, 4)}
      empty={empty}
      caption={model.emptyCaption}
      ariaLabel={empty ? `${model.lineTitle}. ${model.emptyCaption}` : model.lineTitle}
      ticks={model.ticks}
      plot={model.line.map((series) => {
        const index = ENGINES.findIndex((engine) => engine.id === series.id);
        return (
          <g key={series.id} className="stroke-primary" strokeOpacity={FADE[index] ?? '1'} fill="none">
            {paths(series.points).map((d) => <path key={d} d={d} strokeDasharray={DASH[index] ?? '0'} strokeWidth="1.5" />)}
            {series.points.map((point) => (
              <circle key={point.dayIndex} cx={point.t * 576} cy={160 - point.rate * 160} r="2.5" className="fill-primary" stroke="none" />
            ))}
          </g>
        );
      })}
      hits={empty ? null : hits}
      legend={(
        <div className="flex flex-wrap gap-2" aria-hidden="true">
          {ENGINES.map((engine) => {
            const on = model.line.some((series) => series.id === engine.id);
            return <span key={engine.id} className={`inline-flex h-12 w-12 items-center justify-center font-mono text-caption ${on ? 'text-primary' : 'text-tertiary'}`}>{engine.mark}</span>;
          })}
        </div>
      )}
      table={(
        <>
          <caption>{empty ? model.emptyCaption : model.lineTitle}</caption>
          {empty ? (
            <tbody><tr><td>{model.emptyCaption}</td></tr></tbody>
          ) : (
            <tbody>
              {model.line.flatMap((series) => series.points.map((point) => (
                <tr key={`${series.id}-${point.dayIndex}`}><th scope="row">{series.mark}</th><td>{point.label}</td></tr>
              )))}
            </tbody>
          )}
        </>
      )}
    />
  );
}
