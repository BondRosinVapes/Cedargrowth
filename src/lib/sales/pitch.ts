// What a rep can say about price. CedarGrowth's product list records format
// and weight only. The Hoodie pricing-target table is created empty on purpose.
// Nothing here invents a wholesale price, a retail price, a margin or a case size.

import { PRODUCTS } from '@/lib/products';

export const PITCH_PRICE_STATUS = 'not_on_file' as const;

export const PITCH_PRICE_NOTE =
  'Wholesale and retail prices are not on file. The product list has formats and weights only, and no case size is confirmed.';

export function pitchFormats(): string[] {
  return PRODUCTS.filter((item) => item.format === 'vape' || item.format === 'preroll').map((item) => `${item.name} (${item.netWeight})`);
}

export function pitchPoints(input: { buyer: string | null; city: string | null; why: string; nextStep: string }): { heading: string; text: string }[] {
  return [
    { heading: 'Who to see', text: input.buyer ? `Ask for ${input.buyer}.` : 'No buyer is on file yet. Ask who buys flower and vape.' },
    { heading: 'Open with', text: input.city ? `CedarGrowth live rosin, for the shelf in ${input.city}.` : 'CedarGrowth live rosin, for the shelf they already keep.' },
    { heading: 'Why this account', text: input.why },
    { heading: 'The numbers', text: PITCH_PRICE_NOTE },
    { heading: 'Formats on file', text: pitchFormats().join(', ') },
    { heading: 'The ask', text: input.nextStep },
  ];
}
