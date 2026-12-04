import type { EvidenceTier } from '@/content/dna';

// The evidence tier chip. P18: a rounded pill with a soft tint of its colour
// (it was a 2px-radius outline). Never conveyed by color alone: the chip always
// carries its text label. Established green, Supported amber, Emerging grey.
// Literal class strings per tier so Tailwind keeps them through JIT.
const TIER_CLASS: Record<EvidenceTier, string> = {
  Established: 'border-pass/40 bg-pass/10 text-pass',
  Supported: 'border-attention/40 bg-attention/10 text-attention',
  Emerging: 'border-hairline bg-bone text-tertiary',
};

export function EvidenceChip({ tier }: { tier: EvidenceTier }) {
  return (
    <span
      className={`inline-block rounded-pill border px-3 py-1 font-sans text-specimen-m md:text-specimen font-medium uppercase ${TIER_CLASS[tier]}`}
    >
      {tier}
    </span>
  );
}
