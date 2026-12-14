import { ENGINES } from '@/lib/admin/aeo/catalog';
import { aeoSpan } from '@/lib/admin/aeo/analytics';
import type { AeoModel, HeatStep } from '@/lib/admin/aeo/types';
import { Unknown } from '@/components/atoms/Unknown';
import { BENTO_TILE, TABLE, TABLE_FRAME, TD, TH } from '@/components/sales/ui';
import { TYPE } from '@/components/sales/look';

const STEP: Record<Exclude<HeatStep, null>, string> = {
  0: 'bg-clinical text-primary',
  1: 'bg-bone text-primary',
  2: 'bg-hairline text-primary',
  3: 'bg-secondary text-inverse',
  4: 'bg-ink text-inverse',
};

export function Heatmap({ model }: { model: AeoModel }) {
  const empty = model.heat.length === 0;
  return (
    <section className={`${BENTO_TILE} flex min-w-0 flex-col gap-4 p-5 ${aeoSpan('chart', 3, 4)}`}>
      <h2 className={TYPE.title}>Prompt by engine</h2>
      <div className={TABLE_FRAME}>
        <table className={TABLE}>
          <caption className="sr-only">{empty ? model.emptyCaption : 'Mention rate by prompt and engine'}</caption>
          <thead>
            <tr>
              <th scope="col" className={TH}>Prompt</th>
              {ENGINES.map((engine) => (
                <th key={engine.id} scope="col" className={TH}>
                  <span className="inline-flex h-12 w-12 items-center justify-center font-mono text-caption">{engine.mark}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {empty ? (
              <tr>
                <td className={TD} colSpan={ENGINES.length + 1}><Unknown caption={model.emptyCaption} /></td>
              </tr>
            ) : model.heat.map((row) => (
              <tr key={row.id}>
                <th scope="row" className={`${TD} max-w-[16rem] truncate text-left font-medium text-primary`} title={row.label}>{row.label}</th>
                {row.cells.map((cell, index) => (
                  <td key={ENGINES[index]?.id ?? index} className={`${TD} text-center ${cell.step === null ? 'text-tertiary' : STEP[cell.step]}`}>
                    <span className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-caption-m">{cell.text}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
