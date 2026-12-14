import { aeoSpan } from '@/lib/admin/aeo/analytics';
import type { AeoModel } from '@/lib/admin/aeo/types';
import { Unknown } from '@/components/atoms/Unknown';
import { BENTO_GRID, BENTO_TILE } from '@/components/sales/ui';
import { TYPE } from '@/components/sales/look';

function Sparkline({ points }: { points: { t: number; rate: number }[] }) {
  if (!points.length) return <span className="inline-block h-7 w-20 shrink-0" aria-hidden="true" />;
  const coords = points.map((point) => {
    const x = point.t * 80;
    const y = 26 - point.rate * 24;
    return `${x},${y}`;
  });
  return (
    <svg width="80" height="28" viewBox="0 0 80 28" className="h-7 w-20 shrink-0" aria-hidden="true">
      <polyline points={coords.join(' ')} fill="none" className="stroke-primary" strokeWidth="1.5" />
    </svg>
  );
}

function Mark({ mark }: { mark: string }) {
  return <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center bg-bone font-mono text-caption text-primary">{mark}</span>;
}

export function EngineGrid({ model }: { model: AeoModel }) {
  if (model.allEnginesEmpty) {
    return (
      <section className={`${BENTO_TILE} flex flex-col gap-4 p-5`}>
        <div className="flex flex-wrap gap-2">
          {model.engines.map((engine) => <Mark key={engine.id} mark={engine.mark} />)}
        </div>
        {model.unread ? <Unknown caption={model.emptyCaption} /> : <Unknown label="Not yet measured" caption={model.emptyCaption} />}
      </section>
    );
  }
  return (
    <div className={BENTO_GRID}>
      {model.engines.map((engine, index) => (
        <article key={engine.id} className={`${BENTO_TILE} flex min-w-0 flex-col gap-3 p-5 ${aeoSpan('engine', index, model.engines.length)}`}>
          <div className="flex items-center gap-3">
            <Mark mark={engine.mark} />
            <h2 className={TYPE.label}>{engine.label}</h2>
          </div>
          {engine.empty ? (
            model.unread ? <Unknown caption={engine.caption} /> : <Unknown label={engine.unmeasured ?? undefined} caption={engine.caption} />
          ) : (
            <div className="flex items-end justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                {engine.mention === null ? <Unknown caption={engine.unmeasured ?? engine.caption} /> : <p className={TYPE.figureS}>{engine.mention}</p>}
                <p className="text-caption-m text-tertiary">{engine.citations === null ? engine.caption : `${engine.citations} cited`}</p>
                <p className="text-caption-m text-tertiary">{engine.lastRun ?? engine.caption}</p>
              </div>
              <Sparkline points={engine.spark} />
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
