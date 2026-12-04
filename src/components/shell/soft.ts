// Public-site soft look (P18). One small set of class strings that carries the
// portal design language (rounded tiles and cards, a gentle shadow, a lift and a
// cedar-tinted edge on hover, pill chips, rounded inputs) onto the public pages,
// so the site and the portals read as one product. It is server-safe on purpose
// (no 'use client'), so server pages and client components can both import it.
// Colours are existing CedarGrowth tokens only; tints use the alpha modifier.
// The header, footer, nav, hero treatment, brand colours and fonts are not part
// of this set.

const MOTION = 'motion-safe:transition motion-safe:duration-hover motion-safe:ease-cedar';

// A card on any band: soft edge, soft shadow.
export const SOFT_TILE = 'rounded-card border border-hairline/60 bg-clinical shadow-card';
// Same, for a surface the reader can open: lifts and tints its edge on hover.
export const SOFT_TILE_LINK = `${SOFT_TILE} motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift focus-visible:border-cedar/60 focus-visible:shadow-lift ${MOTION}`;
// A smaller tile nested inside a card (a spec cell, a list row).
export const SOFT_CELL = 'rounded-tile bg-parchment/70 px-4 py-3';
export const SOFT_CELL_HOVER = `hover:bg-bone/70 ${MOTION}`;
// The same pair for a tile on the ink surface.
export const SOFT_TILE_INVERSE = 'rounded-card border border-inverse/10 bg-inverse/5';
export const SOFT_CELL_INVERSE = 'rounded-tile bg-inverse/5 px-4 py-3';

// Small sans label and value for a label and value pair (replaces the mono
// uppercase specimen rows). Case is unchanged: labels were already uppercase.
export const SOFT_LABEL = 'font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase text-tertiary';
export const SOFT_LABEL_INVERSE = 'font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase text-inverse/70';
export const SOFT_VALUE = 'font-sans text-specimen-m md:text-specimen font-medium uppercase text-primary';
export const SOFT_VALUE_MUTED = 'font-sans text-specimen-m md:text-specimen font-medium uppercase text-tertiary';

// A pill chip, static.
export const SOFT_CHIP = 'inline-flex items-center rounded-pill bg-bone px-3 py-1 font-sans text-specimen-m md:text-specimen font-medium uppercase text-secondary';
export const SOFT_CHIP_INVERSE = 'inline-flex items-center rounded-pill bg-inverse/10 px-3 py-1 font-sans text-specimen-m md:text-specimen font-medium uppercase text-inverse/90';

// A filter chip (button): rest, hover and pressed all change colour.
export const SOFT_FILTER_BASE = `inline-flex min-h-[44px] cursor-pointer items-center rounded-pill border px-4 py-2 font-sans text-specimen-m md:min-h-[36px] md:py-1 md:text-specimen font-medium uppercase active:translate-y-px ${MOTION}`;
export const SOFT_FILTER_ON = 'border-ink bg-ink text-inverse hover:border-cedar hover:bg-cedar';
export const SOFT_FILTER_OFF = 'border-hairline bg-clinical text-secondary hover:border-cedar/50 hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20';

// A form field.
export const SOFT_FIELD_LABEL = 'font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase text-tertiary';
export const SOFT_INPUT = `min-h-[48px] w-full rounded-tile border border-hairline bg-clinical px-4 py-3 text-body-m-m md:text-body-m text-primary placeholder:text-tertiary hover:border-tertiary focus:border-cedar focus-visible:outline-cedar ${MOTION}`;
// Inline notices.
export const SOFT_NOTICE_FAIL = 'rounded-tile border border-fail/40 bg-fail/10 px-4 py-3 text-caption-m md:text-caption text-fail';
export const SOFT_NOTICE_OK = 'rounded-tile border border-pass/40 bg-pass/10 px-4 py-3 text-body-m-m md:text-body-m text-primary';

// A round step or count badge.
export const SOFT_BADGE = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-bone font-sans text-data-m md:text-data font-medium tabular-nums text-primary';
