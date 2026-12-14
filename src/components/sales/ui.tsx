// Presentational building blocks for the Sales portal (KCCC-10). No data and
// no network: markup, classes and small UI-only state (count-up, expand, copy). Colours are the existing
// CedarGrowth tokens (tints use the alpha modifier); icons are lucide-react,
// which the site already ships.

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Copy, Loader2, type LucideIcon } from 'lucide-react';
import { TYPE } from './look';

export type Tone = 'neutral' | 'cedar' | 'pass' | 'attention' | 'fail' | 'ink';

const CHIP_TONE: Record<Tone, { box: string; dot: string }> = {
  neutral: { box: 'bg-bone/70 text-secondary', dot: 'bg-tertiary' },
  cedar: { box: 'bg-cedar/10 text-cedar', dot: 'bg-cedar' },
  pass: { box: 'bg-pass/10 text-pass', dot: 'bg-pass' },
  // Attention amber is too light for small text on a tint, so the text stays ink and the dot carries the colour.
  attention: { box: 'bg-attention/15 text-primary', dot: 'bg-attention' },
  fail: { box: 'bg-fail/10 text-fail', dot: 'bg-fail' },
  ink: { box: 'bg-ink text-inverse', dot: 'bg-inverse' },
};

export function Chip({ tone = 'neutral', dot = true, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  const t = CHIP_TONE[tone];
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 break-words rounded-pill px-2.5 py-1 text-left text-caption font-medium leading-snug ${t.box}`}>
      {dot ? <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-pill ${t.dot}`} /> : null}
      {children}
    </span>
  );
}

export function stageTone(stage: string | null | undefined): Tone {
  if (stage === 'active_account' || stage === 'first_order' || stage === 'won') return 'pass';
  if (stage === 'lapsed' || stage === 'lost' || stage === 'not_a_fit') return 'fail';
  if (stage === 'not_now') return 'neutral';
  if (stage === 'target') return 'neutral';
  return 'cedar';
}

export function priorityTone(priority: string | null | undefined): Tone {
  if (priority === 'A') return 'cedar';
  if (priority === 'B') return 'attention';
  if (priority === 'verify_open') return 'attention';
  return 'neutral';
}

export function trendTone(trend: string | null | undefined): Tone {
  if (trend === 'rising') return 'pass';
  if (trend === 'falling') return 'fail';
  return 'neutral';
}

// Thin progress bar. value is a percent; it is clamped for display only.
export function ProgressBar({ value, label, tone = 'cedar' }: { value: number; label: string; tone?: 'cedar' | 'pass' | 'attention' }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const fill = tone === 'pass' ? 'bg-pass' : tone === 'attention' ? 'bg-attention' : 'bg-cedar';
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 w-full overflow-hidden rounded-pill bg-bone">
      <div className={`h-full rounded-pill ${fill} motion-safe:transition-[width] motion-safe:duration-reveal`} style={{ width: `${pct}%` }} />
    </div>
  );
}

// Segmented bar: parts add up to the whole, each part has its own tone.
export function MixBar({ parts, label }: { parts: { key: string; count: number; className: string }[]; label: string }) {
  const total = parts.reduce((sum, p) => sum + p.count, 0);
  if (total === 0) return null;
  return (
    <div role="img" aria-label={label} className="flex h-2 w-full gap-0.5 overflow-hidden rounded-pill bg-bone">
      {parts.filter((p) => p.count > 0).map((p) => <div key={p.key} className={`h-full ${p.className}`} style={{ width: `${(p.count / total) * 100}%` }} />)}
    </div>
  );
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Counts up to a whole number once, on first show. With reduced motion, or when
// the number is zero, it shows the final value at once. Screen readers always
// get the final value, never the in-between numbers.
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value <= 0 || prefersReducedMotion()) { setShown(value); return; }
    let frame = 0;
    const start = performance.now();
    const length = 700;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / length);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{shown}</span>
    </>
  );
}

// Circular progress. percent is clamped for display only; the centre holds any content.
export function Ring({ percent, label, size = 96, tone = 'cedar', children }: { percent: number; label: string; size?: number; tone?: 'cedar' | 'pass' | 'attention'; children?: ReactNode }) {
  const pct = Math.max(0, Math.min(100, percent));
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = tone === 'pass' ? 'stroke-pass' : tone === 'attention' ? 'stroke-attention' : 'stroke-cedar';
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-bone" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className={`${color} motion-safe:transition-[stroke-dashoffset] motion-safe:duration-image`} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center">{children}</div>
    </div>
  );
}

// Bento grid and tile. Spans are chosen by the caller (BENTO_SPAN helpers below).
export const BENTO_GRID = 'grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12';
export const BENTO_TILE = 'rounded-card border border-hairline/60 bg-clinical shadow-card';
export const BENTO_TILE_HOVER = 'motion-safe:hover:-translate-y-0.5 hover:border-hairline hover:shadow-lift motion-safe:transition motion-safe:duration-hover';

// Varied spans for a list of tiles on the 12-column bento grid: the first two
// are wide, the middle rows are thirds, and the last row is sized so no hole is
// left. Below xl the grid has 6 columns and every tile takes half.
export function bentoSpan(index: number, total: number): string {
  const HALF = 'md:col-span-3 xl:col-span-6';
  const THIRD = 'md:col-span-3 xl:col-span-4';
  if (total === 1) return 'md:col-span-6 xl:col-span-12';
  if (index < 2) return HALF;
  const rest = total - 2;
  const pos = index - 2;
  const tail = rest % 3 === 0 ? 0 : rest % 3 === 1 ? (rest === 1 ? 1 : 4) : 2;
  if (tail > 0 && pos >= rest - tail) return tail === 1 ? 'md:col-span-6 xl:col-span-12' : HALF;
  return THIRD;
}

// KPI tile: icon, label, big count-up number, optional hint and ring.
export function StatTile({ icon: Icon, label, value, hint, tone = 'cedar', ring, className = '' }: { icon: LucideIcon; label: string; value: number; hint?: ReactNode; tone?: 'cedar' | 'pass' | 'attention' | 'neutral'; ring?: { percent: number; label: string }; className?: string }) {
  const bubble = tone === 'pass' ? 'bg-pass/10 text-pass' : tone === 'attention' ? 'bg-attention/15 text-primary' : tone === 'neutral' ? 'bg-bone text-secondary' : 'bg-cedar/10 text-cedar';
  return (
    <div className={`${BENTO_TILE} ${BENTO_TILE_HOVER} flex items-center justify-between gap-4 p-5 md:p-6 ${className}`}>
      <div className="flex min-w-0 flex-col gap-2">
        <span className="flex items-center gap-2 text-body-s font-medium leading-relaxed text-secondary">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-tile ${bubble}`}><Icon aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} /></span>
          {label}
        </span>
        <span className={TYPE.figure}><CountUp value={value} /></span>
        {hint ? <span className={TYPE.meta}>{hint}</span> : null}
      </div>
      {ring ? <Ring percent={ring.percent} label={ring.label} tone={tone === 'neutral' ? 'cedar' : tone}><span className={TYPE.figureS}>{Math.round(ring.percent)}%</span></Ring> : null}
    </div>
  );
}

// Tile whose body can be folded away. The header button is the only control.
export function CollapsibleTile({ title, icon: Icon, defaultOpen = true, className = '', children }: { title: string; icon?: LucideIcon; defaultOpen?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`${BENTO_TILE} ${className}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-card px-5 py-4 text-left md:px-6">
        <span className={`flex items-center gap-3 ${TYPE.title}`}>
          {Icon ? <span className="flex h-8 w-8 items-center justify-center rounded-tile bg-cedar/10 text-cedar"><Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} /></span> : null}
          {title}
        </span>
        <ChevronDown aria-hidden="true" className={`h-5 w-5 text-tertiary motion-safe:transition motion-safe:duration-hover ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? <div className="flex flex-col gap-3 px-5 pb-5 md:px-6 md:pb-6">{children}</div> : null}
    </div>
  );
}

// Filter / sort chip button. aria-pressed carries the state.
export function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-pill border px-4 py-2 text-body-s font-medium leading-none active:translate-y-px motion-safe:transition motion-safe:duration-hover md:min-h-[36px] md:py-1 ${active ? 'border-ink bg-ink text-inverse hover:border-cedar hover:bg-cedar' : 'border-hairline bg-clinical text-secondary hover:border-cedar/50 hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20'}`}>
      {children}
    </button>
  );
}

// Copies text that is already on screen. Browser-only; no request is made.
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  if (!text) return null;
  return (
    <button
      type="button"
      aria-label={done ? `Copied ${label}` : `Copy ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); }).catch(() => undefined);
      }}
      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill text-tertiary hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20 motion-safe:transition motion-safe:duration-hover md:h-8 md:w-8"
    >
      {done ? <Check aria-hidden="true" className="h-4 w-4 text-pass" /> : <Copy aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
}

// Loading placeholder. The text is kept for screen readers.
export function SkeletonBlock({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: rows }, (_, i) => <div key={i} className="h-28 rounded-card bg-bone/70 motion-safe:animate-pulse" />)}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-hairline bg-parchment/50 px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-clinical text-cedar shadow-card"><Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} /></span>
      <p className={`max-w-prose ${TYPE.intro}`}>{children}</p>
    </div>
  );
}

export function SectionHeader({ icon: Icon, title, children }: { icon?: LucideIcon; title?: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {Icon ? <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-tile bg-cedar/10 text-cedar"><Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} /></span> : null}
      <div className="flex flex-col gap-0.5">
        {title ? <h2 className={TYPE.title}>{title}</h2> : null}
        {children ? <p className={TYPE.intro}>{children}</p> : null}
      </div>
    </div>
  );
}

// A quiet message strip (status lines, errors).
export const NOTICE = 'rounded-tile border border-hairline bg-clinical p-4 text-body-s leading-relaxed text-primary shadow-card';

// Spinner for a button whose action is already running (UI state only).
export function Spinner() {
  return <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />;
}

// ---- Added for the Admin pass (KCCC-11). Sales does not use these.

// Tab button classes, same look as the Sales tab bar.
// Below 768 the bar is two equal columns with an 8px gap. From 768 it is the
// original wrapping row. Hover and press tints run only for a fine pointer,
// so a tap cannot leave a highlight on a tab that is not selected.
const FINE = '[@media(hover:hover)_and_(pointer:fine)]';
export const TAB_BAR = 'grid w-full grid-cols-2 gap-2 rounded-card border border-hairline/60 bg-bone/50 p-2 md:flex md:flex-wrap md:items-center md:gap-1.5 md:p-1.5';
export function tabSpanClass(index: number, count: number): string {
  return index === count - 1 && count % 2 === 1 ? ' col-span-2 md:col-auto' : '';
}

export function tabClass(active: boolean): string {
  const base = `inline-flex min-h-[44px] w-full min-w-0 cursor-pointer items-center justify-start gap-2 whitespace-nowrap rounded-tile px-1.5 py-2 font-medium leading-none max-md:text-caption-m max-md:tracking-[0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar motion-safe:transition motion-safe:duration-hover md:w-auto md:px-3.5 md:text-body-s ${FINE}:active:translate-y-px`;
  return active
    ? `${base} bg-clinical text-primary shadow-card ring-1 ring-hairline/70 ${FINE}:hover:bg-clinical ${FINE}:hover:text-cedar`
    : `${base} text-secondary ${FINE}:hover:bg-cedar/10 ${FINE}:hover:text-cedar ${FINE}:active:bg-cedar/20`;
}

// Card-framed table: rounded frame, calm header, roomy rows, row hover.
export const TABLE_FRAME = 'overflow-x-auto rounded-card border border-hairline/60 bg-clinical';
export const TABLE = 'w-full min-w-[640px] border-collapse text-left';
export const TH = 'bg-parchment/70 px-4 py-3 text-caption font-medium text-tertiary';
export const TR = 'border-t border-hairline/50 align-top hover:bg-cedar/5 motion-safe:transition motion-safe:duration-hover';
export const TD = 'px-4 py-3 text-body-s leading-relaxed text-secondary';
export const TD_STRONG = 'px-4 py-3 text-body-s font-medium leading-relaxed text-primary';

// Sortable column header. The caller sorts rows it already holds.
export function SortHead({ label, active, dir, onSort }: { label: string; active: boolean; dir: 'asc' | 'desc'; onSort: () => void }) {
  return (
    <th scope="col" aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={`${TH} p-0`}>
      <button type="button" onClick={onSort} className={`flex min-h-[44px] w-full cursor-pointer items-center gap-1.5 px-4 py-3 text-left text-caption font-medium hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20 motion-safe:transition motion-safe:duration-hover ${active ? 'text-primary' : 'text-tertiary'}`}>
        {label}
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 motion-safe:transition motion-safe:duration-hover ${active ? 'opacity-100' : 'opacity-30'} ${active && dir === 'asc' ? 'rotate-180' : ''}`} />
      </button>
    </th>
  );
}

// A label and a value on one line, with an optional share bar underneath.
export function StatRow({ label, value, share }: { label: ReactNode; value: ReactNode; share?: number }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-tile px-3 py-2 hover:bg-cedar/5 motion-safe:transition motion-safe:duration-hover">
      <p className="flex items-baseline justify-between gap-3">
        <span className={TYPE.body}>{label}</span>
        <span className={`${TYPE.bodyStrong} text-right tabular-nums`}>{value}</span>
      </p>
      {share !== undefined ? <ProgressBar value={share} label={typeof label === 'string' ? `${label} share` : 'Share'} /> : null}
    </div>
  );
}

// Initials in a soft circle, for people tiles.
export function Avatar({ name }: { name: string }) {
  const letters = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  return <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-cedar/10 text-cedar ${TYPE.figureS}`}>{letters}</span>;
}
