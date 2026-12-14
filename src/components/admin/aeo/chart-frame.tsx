import type { ReactNode } from 'react';
import type { AxisTick } from '@/lib/admin/aeo/types';
import { Unknown } from '@/components/atoms/Unknown';
import { BENTO_TILE } from '@/components/sales/ui';
import { TYPE } from '@/components/sales/look';

export function ChartFrame({
  title,
  className,
  empty,
  caption,
  ariaLabel,
  ticks,
  legend,
  plot,
  hits,
  bars,
  table,
}: {
  title: string;
  className: string;
  empty: boolean;
  caption: string;
  ariaLabel: string;
  ticks: AxisTick[];
  legend?: ReactNode;
  plot?: ReactNode;
  hits?: ReactNode;
  bars?: ReactNode;
  table: ReactNode;
}) {
  return (
    <section className={`${BENTO_TILE} flex min-w-0 flex-col gap-4 p-5 ${className}`}>
      <h2 className={TYPE.title}>{title}</h2>
      {bars ?? (
        <div className="flex gap-3">
          <div className="flex h-40 w-12 shrink-0 flex-col justify-between text-caption-m text-tertiary" aria-hidden="true">
            <span>100%</span>
            <span>75%</span>
            <span>50%</span>
            <span>25%</span>
            <span>0%</span>
          </div>
          <div className="relative min-h-40 min-w-0 flex-1">
            <svg viewBox="0 0 576 160" className="h-40 w-full" role="img" aria-label={ariaLabel}>
              {[0.25, 0.5, 0.75, 1].map((mark) => (
                <line key={mark} x1="0" x2="576" y1={160 - mark * 160} y2={160 - mark * 160} className="stroke-hairline" strokeWidth="1" />
              ))}
              <line x1="0" x2="576" y1="160" y2="160" className="stroke-primary" strokeWidth="1.5" />
              {plot}
            </svg>
            {hits ? <div className="absolute inset-0">{hits}</div> : null}
            {empty ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
                <Unknown caption={caption} />
              </div>
            ) : null}
          </div>
        </div>
      )}
      {bars ? null : (
        <div className="flex justify-between gap-2 pl-12 text-caption-m text-tertiary" aria-hidden="true">
          {ticks.map((tick, index) => <span key={`${tick.label}-${index}`}>{tick.label}</span>)}
        </div>
      )}
      {legend}
      <table className="sr-only">{table}</table>
    </section>
  );
}
