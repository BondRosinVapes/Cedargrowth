import { aeoSpan } from '@/lib/admin/aeo/analytics';
import type { KpiModel } from '@/lib/admin/aeo/types';
import { Unknown } from '@/components/atoms/Unknown';
import { BENTO_GRID, BENTO_TILE } from '@/components/sales/ui';
import { TYPE } from '@/components/sales/look';

export function KpiStrip({ cards }: { cards: KpiModel[] }) {
  return (
    <div className={BENTO_GRID}>
      {cards.map((card, index) => (
        <article key={card.id} className={`${BENTO_TILE} flex min-w-0 flex-col gap-3 p-5 ${aeoSpan('kpi', index, cards.length)}`}>
          <h2 className={TYPE.label}>{card.label}</h2>
          {card.value === null ? <Unknown caption={card.caption} /> : <p className={TYPE.figure}>{card.value}</p>}
          {card.delta ? <p className="text-caption-m text-tertiary">{card.delta}</p> : null}
        </article>
      ))}
    </div>
  );
}
