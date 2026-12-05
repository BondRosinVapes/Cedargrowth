// Rotating OCM warning. Run:
// node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/ocm-rotate-selftest.ts

import { OCM_ROTATING_WARNINGS } from '../content/ocmWarning.ts';
import { pickWarningIndex } from '../src/lib/ocmRotate.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}

const expected = [
  'Cannabis can be addictive.',
  'Cannabis can impair concentration and coordination. Do not operate a vehicle or machinery under the influence of cannabis.',
  'There may be health risks associated with consumption of this product.',
  'Cannabis is not recommended for use by persons who are pregnant or nursing.',
];

check(OCM_ROTATING_WARNINGS.length === 4, 'there are four rotating warnings');
check(
  expected.every((line, index) => OCM_ROTATING_WARNINGS[index] === line),
  'the four warnings match the approved sentences',
);
check(new Set(OCM_ROTATING_WARNINGS).size === 4, 'each warning is distinct');

const probes = [0, 0.25, 0.5, 0.75];
check(
  probes.map((value) => pickWarningIndex(value)).join(',') === '0,1,2,3',
  'each warning is selectable',
);
check(pickWarningIndex(0.999) === 3 && pickWarningIndex(1) === 3, 'the top of the range stays on the last warning');

const draws = 4000;
const counts = [0, 0, 0, 0];
for (let i = 0; i < draws; i += 1) counts[pickWarningIndex(i / draws)] += 1;
check(
  counts.every((count) => count === draws / 4),
  `uniform inputs split evenly (${counts.join(', ')})`,
);

let seed = 1;
function nextRandom(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const sample = 8000;
const sampled = [0, 0, 0, 0];
for (let i = 0; i < sample; i += 1) sampled[pickWarningIndex(nextRandom())] += 1;
const low = sample / 4 * 0.85;
const high = sample / 4 * 1.15;
check(
  sampled.every((count) => count >= low && count <= high),
  `a long random sample stays near even (${sampled.join(', ')})`,
);

if (failed > 0) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('ocm rotate selftest passed');
