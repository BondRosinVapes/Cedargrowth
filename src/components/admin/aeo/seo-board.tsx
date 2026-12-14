import { CAPTION_UNMEASURED, emptySeoKpis } from '@/lib/admin/aeo/analytics';
import type { AxisTick } from '@/lib/admin/aeo/types';
import { Unknown } from '@/components/atoms/Unknown';
import { BENTO_GRID, TABLE, TABLE_FRAME, TD, TH } from '@/components/sales/ui';
import { KpiStrip } from './kpi-strip';
import { ChartFrame } from './chart-frame';

function BlankTable({ title, first, second }: { title: string; first: string; second: string }) {
  return (
    <section className="md:col-span-3 xl:col-span-6">
      <h2 className="mb-3 font-display text-heading-s-m font-medium text-primary md:text-heading-s">{title}</h2>
      <div className={TABLE_FRAME}>
        <table className={TABLE}>
          <caption className="sr-only">{title}. {CAPTION_UNMEASURED}</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>{first}</th>
              <th scope="col" className={TH}>{second}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={TD} colSpan={2}><Unknown caption={CAPTION_UNMEASURED} /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function SeoBoard({ ticks }: { ticks: AxisTick[] }) {
  return (
    <div className="flex flex-col gap-4 motion-safe:animate-fade">
      <KpiStrip cards={emptySeoKpis()} />
      <div className={BENTO_GRID}>
        <ChartFrame
          title="Search trend"
          className="md:col-span-6 xl:col-span-12"
          empty
          caption={CAPTION_UNMEASURED}
          ariaLabel={`Search trend. ${CAPTION_UNMEASURED}`}
          ticks={ticks}
          table={(
            <>
              <caption>{CAPTION_UNMEASURED}</caption>
              <tbody><tr><td>{CAPTION_UNMEASURED}</td></tr></tbody>
            </>
          )}
        />
        <BlankTable title="Top queries" first="Query" second="Clicks" />
        <BlankTable title="Top pages" first="Page" second="Clicks" />
      </div>
    </div>
  );
}
