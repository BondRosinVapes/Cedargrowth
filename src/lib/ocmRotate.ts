import { OCM_ROTATING_WARNINGS } from '../../content/ocmWarning';

// Uniform pick in [0, 1). 0 maps to the first warning. 1 is outside the
// range Math.random returns, and is treated as the last warning.

export function pickWarningIndex(random: number): number {
  const count = OCM_ROTATING_WARNINGS.length;
  if (!(random >= 0)) return 0;
  const index = Math.floor(random * count);
  if (index >= count) return count - 1;
  return index;
}

// One draw per browser page load, shared by every bar on that load
// (footer and age gate). The server render always uses index 0.
let drawn: number | null = null;

export function drawForThisLoad(random: () => number = Math.random): number {
  if (drawn === null) drawn = pickWarningIndex(random());
  return drawn;
}

export function longestRotatingWarning(): string {
  return OCM_ROTATING_WARNINGS.reduce((longest, line) =>
    line.length > longest.length ? line : longest,
  );
}
