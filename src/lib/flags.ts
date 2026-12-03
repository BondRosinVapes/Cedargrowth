// Typed feature-flag helpers. Mirrors the env pattern in src/lib/supabase.ts:
// read a NEXT_PUBLIC_ prefixed var directly, default to the safe state when
// it is unset. Each flag defaults OFF, and only an exact 'true' or '1' turns
// it on, so a blank, misspelled, or otherwise malformed value never
// accidentally enables behavior.

function readBooleanFlag(value: string | undefined): boolean {
  return value === 'true' || value === '1';
}

// Age gate (spec Section C item 6). Defaults OFF. Do not set
// NEXT_PUBLIC_AGE_GATE_ENABLED in any environment until the gate is
// reviewed and explicitly signed off for launch. Gate consumers should
// branch on this at the mount site (do not render the gate component and
// have it return null) so a flag-off site has zero added DOM.
export function isAgeGateEnabled(): boolean {
  return readBooleanFlag(process.env.NEXT_PUBLIC_AGE_GATE_ENABLED);
}

// Three portals (Sales, Purchasing, Admin). Server-side only: read from
// PORTALS_ENABLED at request time (not a NEXT_PUBLIC_ var, so it is not baked
// into the browser bundle and a deploy is not needed to flip it).
//
// Gary, Dec 3 2026: "start full data mode with features on". The flag is ON
// by default on the development site only, cedargrowth.vercel.app (Vercel sets
// VERCEL_PROJECT_PRODUCTION_URL to the project's production host). Everywhere
// else it defaults OFF. PORTALS_ENABLED='true' or '1' turns it on anywhere;
// PORTALS_ENABLED='false' or '0' is the kill switch and turns it off even on
// the development site. Any other value is ignored.
export const PORTALS_DEV_HOST = 'cedargrowth.vercel.app';

export function isPortalsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env.PORTALS_ENABLED;
  if (raw === 'false' || raw === '0') return false;
  if (readBooleanFlag(raw)) return true;
  return (env.VERCEL_PROJECT_PRODUCTION_URL ?? '').trim().toLowerCase() === PORTALS_DEV_HOST;
}
