// Sales portal look (KCCC-10). Two class sets for the panels that Admin shares
// with Sales (TargetsPanel, ManagerTools): BASE_LOOK is the original square look
// and stays the default, so Admin is unchanged; MODERN_LOOK is passed only by
// /sales. Patterns adapted by hand from 21st.dev references (soft segmented
// tabs, bento stat tiles, card-frame lists with row hover, tinted status chips,
// empty states). Colours are CedarGrowth tokens only; tints use the alpha modifier.

export type Look = { btn: string; card: string; h2: string; input: string; row: string; notice: string };

export const BASE_LOOK: Look = {
  btn: 'min-h-[44px] border px-3 py-2 font-mono text-specimen uppercase',
  card: 'flex flex-col gap-3 border border-hairline bg-clinical p-4',
  h2: 'font-mono text-specimen uppercase tracking-specimen text-tertiary',
  input: 'min-h-[44px] border border-hairline bg-clinical px-3 py-2 text-body-s text-primary',
  row: 'flex flex-wrap items-baseline justify-between gap-3 border-t border-hairline pt-2 text-caption',
  notice: 'border border-ink bg-clinical p-3 text-body-s text-primary',
};

const MOTION = 'motion-safe:transition motion-safe:duration-hover';

/*
  TYPE SCALE (one scale for every Sales tab; reuse it for Admin, Purchasing and
  Marketing). It only uses the existing Tailwind type tokens and families:
    display  Newsreader  tile titles and big figures
    sans     Inter Tight body, labels, buttons, chips
  Every figure is tabular. Colour roles: primary = headings and values,
  secondary = body copy, tertiary = meta and hints (never smaller than caption).
*/
export const TYPE = {
  // Tile / card title.
  title: 'font-display text-heading-s-m font-medium leading-snug text-primary md:text-heading-s',
  // Big KPI figure.
  figure: 'font-display text-display-l-m font-medium leading-none tabular-nums text-primary md:text-display-l',
  // Mid-size figure (ring centre, rank number).
  figureS: 'font-display text-heading-s-m font-medium leading-none tabular-nums text-primary md:text-heading-s',
  // Body copy inside tiles.
  body: 'text-body-s leading-relaxed text-secondary',
  // Strong body copy (values users act on).
  bodyStrong: 'text-body-s font-medium leading-relaxed text-primary',
  // Meta lines and hints.
  meta: 'text-caption leading-normal text-tertiary',
  // Field and group labels.
  label: 'text-caption font-medium leading-normal text-secondary',
  // Section intro line.
  intro: 'text-body-s leading-relaxed text-secondary md:text-body-m',
} as const;

/*
  BUTTONS. Five roles with a visible colour change on hover and press, a focus
  ring from the global focus style, a disabled state, and a loading spinner slot.
  Buttons use enabled:hover so a disabled control never reacts; links use the
  LINK_ variants (an <a> is never :disabled).
*/
export const BTN_BASE = `inline-flex min-h-[44px] items-center justify-center gap-2 rounded-tile border px-4 py-2 text-body-s font-medium leading-none cursor-pointer select-none active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 ${MOTION}`;
// Same metrics as a button. Tabs stay square.
export const TAB_BTN = BTN_BASE.replace('rounded-tile', 'rounded-none');
export const BTN_PRIMARY = 'border-ink bg-ink text-inverse enabled:hover:border-cedar enabled:hover:bg-cedar enabled:hover:shadow-card enabled:active:bg-cedar/85';
export const BTN_OUTLINE = 'border-ink bg-clinical text-primary enabled:hover:border-cedar enabled:hover:bg-cedar/10 enabled:hover:text-cedar enabled:active:bg-cedar/20';
export const BTN_QUIET = 'border-hairline bg-clinical text-primary enabled:hover:border-cedar/50 enabled:hover:bg-cedar/5 enabled:hover:text-cedar enabled:active:bg-cedar/10';
export const BTN_GHOST = 'border-transparent bg-transparent text-secondary enabled:hover:bg-bone enabled:hover:text-primary enabled:active:bg-bone/70';
export const BTN_DANGER = 'border-fail/40 bg-clinical text-fail enabled:hover:border-fail enabled:hover:bg-fail enabled:hover:text-inverse enabled:active:bg-fail/85';
// Same roles for an <a>.
export const LINK_BTN_QUIET = 'border-cedar/30 bg-cedar/5 text-cedar hover:border-cedar hover:bg-cedar hover:text-inverse active:bg-cedar/85';

export const MODERN_LOOK: Look = {
  btn: BTN_BASE,
  card: 'flex flex-col gap-4 rounded-none border border-hairline/60 bg-clinical p-5 shadow-card md:p-6',
  h2: TYPE.title,
  input: `min-h-[44px] rounded-tile border border-hairline bg-clinical px-3 py-2 text-body-s text-primary hover:border-tertiary focus:border-cedar ${MOTION}`,
  row: 'flex flex-wrap items-center justify-between gap-3 rounded-none bg-parchment/70 px-4 py-3 text-caption text-secondary motion-safe:transition hover:bg-bone/60',
  notice: 'rounded-none border border-attention/40 bg-attention/10 p-4 text-body-s text-primary',
};

// A list item tile with a gentle lift and a cedar-tinted edge on hover.
export const ITEM_CARD = `group flex flex-wrap items-center justify-between gap-4 rounded-none border border-hairline/60 bg-clinical p-5 shadow-card motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift ${MOTION}`;
export const ITEM_GRID = 'grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12';
