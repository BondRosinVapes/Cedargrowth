'use client';

import { useEffect, useId, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { Compound } from '@/content/research';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { useReveal } from '@/lib/reveal';

// Education compound wheel. Geometry follows the Bond No. 2 aroma donut:
// equal slices, bone outlines, the selected slice filled and a little longer,
// a dashed inner circle, labels outside the ring. Selection stays put and
// fills the panel from the compound already on the page. No lab lookup.

const CX = 160;
const CY = 160;
const INNER = 67.2;
const OUTER = 105.6;
const OUTER_ON = 128;
const DASH_R = 57.6;
const LABEL_R = 148;

const SANS = 'var(--font-inter-tight), system-ui, sans-serif';
const SERIF = 'var(--font-newsreader), Georgia, serif';

type Mode = 'horizontal' | 'radial';
type Variant = 'wide' | 'tight';

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function donut(inner: number, outer: number, start: number, end: number): string {
  const a = polar(CX, CY, outer, start);
  const b = polar(CX, CY, outer, end);
  const c = polar(CX, CY, inner, end);
  const d = polar(CX, CY, inner, start);
  const large = end - start > 180 ? 1 : 0;
  return [
    `M ${a[0].toFixed(2)} ${a[1].toFixed(2)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`,
    `L ${c[0].toFixed(2)} ${c[1].toFixed(2)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${d[0].toFixed(2)} ${d[1].toFixed(2)}`,
    'Z',
  ].join(' ');
}

// Short ring text. Cannabinoids already carry THC, CBD, and the rest.
// Terpene names drop a leading isomer prefix so the ring can stay readable.
// The panel and the button name keep the full entry title.
function ringText(compound: Compound): string {
  if (compound.abbr) return compound.abbr;
  const stripped = compound.name.replace(/^(Alpha-|Beta-|Delta-3-)/, '');
  if (stripped === compound.name) return compound.name;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

function chooseMode(labels: string[], count: number): { mode: Mode; font: number } {
  if (count < 1) return { mode: 'horizontal', font: 12 };
  const widest = labels.reduce((max, label) => Math.max(max, label.length), 1);
  const arc = (2 * Math.PI * LABEL_R) / count;
  // Uppercase sans plus a little tracking. Horizontal labels win when they
  // fit the arc at a size that still reads. Otherwise the word runs outward.
  const font = (arc * 0.82) / (widest * 0.7);
  if (font >= 10) return { mode: 'horizontal', font: Math.min(font, 12) };
  return { mode: 'radial', font: 12 };
}

function radialFont(length: number): number {
  if (length <= 8) return 12;
  if (length <= 11) return 10.5;
  return 9;
}

function radialSpan(label: string): number {
  const font = radialFont(label.length);
  return Math.max(0, label.length - 1) * font * 0.78 + font * 0.5;
}

function viewBoxFor(labels: string[], mode: Mode, font: number, tight: boolean): string {
  if (tight) {
    const reach = OUTER_ON + 14;
    return `${CX - reach} ${CY - reach} ${reach * 2} ${reach * 2}`;
  }
  let reach = OUTER_ON + 16;
  if (mode === 'horizontal') {
    const widest = labels.reduce((max, label) => Math.max(max, label.length), 1);
    const halfW = (widest * font * 0.62) / 2 + font * 0.4;
    const halfH = font * 0.7;
    for (let i = 0; i < labels.length; i += 1) {
      const step = 360 / labels.length;
      const mid = -90 + i * step;
      const [x, y] = polar(0, 0, LABEL_R, mid);
      const corners = [
        [x - halfW, y - halfH],
        [x + halfW, y - halfH],
        [x - halfW, y + halfH],
        [x + halfW, y + halfH],
      ];
      for (const [px, py] of corners) {
        reach = Math.max(reach, Math.hypot(px, py) + 10);
      }
    }
  } else {
    for (const label of labels) reach = Math.max(reach, LABEL_R + radialSpan(label) + 12);
  }
  return `${CX - reach} ${CY - reach} ${reach * 2} ${reach * 2}`;
}

function neighbor(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

function Pending({ text }: { text: string }) {
  return (
    <span className="font-mono text-specimen uppercase tracking-specimen text-bone/75">{text}</span>
  );
}

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-hairline-inverse py-3 min-[900px]:grid-cols-[10.5rem_minmax(0,1fr)] min-[900px]:items-baseline min-[900px]:gap-6">
      <dt className="font-mono text-specimen uppercase tracking-specimen text-bone/75">{label}</dt>
      <dd className="min-w-0 text-body-m-m text-inverse min-[900px]:text-body-m">{children}</dd>
    </div>
  );
}

function HorizontalLabel({
  text,
  angle,
  font,
  selected,
}: {
  text: string;
  angle: number;
  font: number;
  selected: boolean;
}) {
  const [x, y] = polar(CX, CY, LABEL_R, angle);
  return (
    <text
      x={x.toFixed(2)}
      y={y.toFixed(2)}
      textAnchor="middle"
      dominantBaseline="central"
      fontFamily={SANS}
      fontSize={font}
      fill={selected ? 'rgb(var(--surface-bone))' : 'rgb(var(--surface-bone) / 0.72)'}
      style={{ letterSpacing: '0.06em' }}
      pointerEvents="none"
    >
      {text.toUpperCase()}
    </text>
  );
}

function RadialLabel({ text, angle, selected }: { text: string; angle: number; selected: boolean }) {
  const chars = text.toUpperCase().split('');
  const font = radialFont(chars.length);
  const step = font * 0.78;
  const norm = ((angle % 360) + 360) % 360;
  // Left-half spokes would paint upside down. Flip those so the tops of the
  // letters stay upward, and run the word back toward the ring.
  const flip = norm > 90 && norm < 270;
  const rot = flip ? norm + 180 : norm;
  const span = Math.max(0, chars.length - 1) * step;
  const fill = selected ? 'rgb(var(--surface-bone))' : 'rgb(var(--surface-bone) / 0.72)';
  return (
    <g pointerEvents="none">
      {chars.map((ch, i) => {
        const along = flip ? span - i * step : i * step;
        const [x, y] = polar(CX, CY, LABEL_R + along, angle);
        return (
          <text
            key={`${ch}-${i}`}
            x={x.toFixed(2)}
            y={y.toFixed(2)}
            rotate={rot}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={SANS}
            fontSize={font}
            fill={fill}
          >
            {ch}
          </text>
        );
      })}
    </g>
  );
}

function WheelGraphic({
  compounds,
  labels,
  mode,
  font,
  variant,
  baseId,
  label,
  centerTitle,
  centerMark,
  selected,
  sliceFocus,
  onSelect,
  onKeyDown,
}: {
  compounds: Compound[];
  labels: string[];
  mode: Mode;
  font: number;
  variant: Variant;
  baseId: string;
  label: string;
  centerTitle: string;
  centerMark: string;
  selected: number;
  sliceFocus: number;
  onSelect: (index: number) => void;
  onKeyDown: (event: KeyboardEvent<SVGGElement>, index: number, variant: Variant) => void;
}) {
  const count = compounds.length;
  const tight = variant === 'tight';
  const step = 360 / Math.max(count, 1);
  const start0 = -90 - step / 2;
  const gap = Math.min(2.4, step * 0.1);
  const markSize = centerMark.length > 8 ? 8.5 : 11;
  return (
    <svg
      className="cg-wheel block h-auto w-full"
      viewBox={viewBoxFor(labels, mode, font, tight)}
      role="group"
      aria-label={label}
    >
      <g className="cg-wheel-rotor">
        {compounds.map((compound, index) => {
          const a0 = start0 + index * step + gap / 2;
          const a1 = start0 + (index + 1) * step - gap / 2;
          const mid = -90 + index * step;
          const on = index === selected;
          const outer = on ? OUTER_ON : OUTER;
          const hitOuter = tight
            ? OUTER_ON + 8
            : mode === 'radial'
              ? LABEL_R + radialSpan(labels[index] ?? '')
              : LABEL_R + font;
          return (
            <g
              key={compound.key}
              id={`${baseId}-${variant}-${compound.key}`}
              className="cg-wheel-slice cursor-pointer"
              style={{ '--slice-i': index } as CSSProperties}
              role="button"
              tabIndex={sliceFocus === index ? 0 : -1}
              aria-pressed={on}
              aria-controls={`${baseId}-panel`}
              aria-label={compound.name}
              data-compound={compound.key}
              data-wheel-control="slice"
              onClick={() => onSelect(index)}
              onKeyDown={(event) => onKeyDown(event, index, variant)}
            >
              <path d={donut(INNER, outer, a0, a1)} className={on ? 'cg-wheel-fill' : 'cg-wheel-line'} />
              <path d={donut(INNER, hitOuter, start0 + index * step, start0 + (index + 1) * step)} fill="transparent" />
              {tight ? null : mode === 'horizontal' ? (
                <HorizontalLabel text={labels[index] ?? compound.name} angle={mid} font={font} selected={on} />
              ) : (
                <RadialLabel text={labels[index] ?? compound.name} angle={mid} selected={on} />
              )}
            </g>
          );
        })}
        <g aria-hidden="true">
          <circle
            cx={CX}
            cy={CY}
            r={DASH_R}
            fill="none"
            stroke="rgb(var(--surface-bone) / 0.38)"
            strokeWidth={1}
            strokeDasharray="3 5"
          />
          <text
            x={CX}
            y={CY - 5}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={SERIF}
            fontSize={18}
            fill="rgb(var(--surface-bone))"
          >
            {centerTitle}
          </text>
          <text
            x={CX}
            y={CY + 14}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={SANS}
            fontSize={markSize}
            fill="rgb(var(--surface-bone) / 0.62)"
            style={{ letterSpacing: centerMark.length > 8 ? '0.12em' : '0.16em' }}
          >
            {centerMark}
          </text>
        </g>
      </g>
    </svg>
  );
}

export function CompoundWheel({
  compounds,
  label,
  centerTitle,
  centerMark,
  kicker,
}: {
  compounds: Compound[];
  label: string;
  centerTitle: string;
  centerMark: string;
  kicker: string;
}) {
  const baseId = useId().replace(/:/g, '');
  const { ref, revealed } = useReveal<HTMLElement>();
  const [selected, setSelected] = useState(0);
  const [sliceFocus, setSliceFocus] = useState(0);
  const [nameFocus, setNameFocus] = useState(0);
  const [live, setLive] = useState('');

  const labels = compounds.map(ringText);
  const { mode, font } = chooseMode(labels, compounds.length);
  const compound = compounds[selected] ?? compounds[0];

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (!hash) return;
      const index = compounds.findIndex((item) => item.key === hash);
      if (index < 0) return;
      setSelected(index);
      setSliceFocus(index);
      setNameFocus(index);
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [compounds]);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)');
    const onChange = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || active.getClientRects().length > 0) return;
      const host = active.closest('.cg-compound-wheel');
      if (!host || host !== ref.current) return;
      const key = active.getAttribute('data-compound');
      if (!key) return;
      const id = query.matches ? `${baseId}-wide-${key}` : `${baseId}-name-${key}`;
      document.getElementById(id)?.focus();
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [baseId, ref]);

  if (!compound) return null;

  const select = (index: number) => {
    const next = compounds[index];
    if (!next) return;
    setSelected(index);
    setSliceFocus(index);
    setNameFocus(index);
    setLive(`${next.name} selected. ${next.summary}`);
  };

  const onSliceKey = (event: KeyboardEvent<SVGGElement>, index: number, variant: Variant) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select(index);
      return;
    }
    const next = neighbor(event.key, index, compounds.length);
    if (next === null) return;
    event.preventDefault();
    const item = compounds[next];
    if (!item) return;
    setSliceFocus(next);
    document.getElementById(`${baseId}-${variant}-${item.key}`)?.focus();
  };

  const onNameKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = neighbor(event.key, index, compounds.length);
    if (next === null) return;
    event.preventDefault();
    const item = compounds[next];
    if (!item) return;
    setNameFocus(next);
    document.getElementById(`${baseId}-name-${item.key}`)?.focus();
  };

  // Long radial names do not stay readable on a phone, so that layout drops
  // them and uses the list. Short horizontal names stay on the ring, and the
  // list is still there so every compound has a 44px target.
  const hideRingLabels = mode === 'radial';
  const wheelProps = {
    compounds,
    labels,
    mode,
    font,
    baseId,
    label,
    centerTitle,
    centerMark,
    selected,
    sliceFocus,
    onSelect: select,
    onKeyDown: onSliceKey,
  };
  const kickerText = compound.abbr ?? kicker;

  return (
    <section
      ref={ref}
      aria-label={label}
      className={`cg-compound-wheel bg-ink px-5 py-8 text-inverse min-[900px]:px-8 min-[900px]:py-10${revealed ? ' cg-in' : ''}`}
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {live}
      </p>
      <div className="grid grid-cols-1 items-start gap-8 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[900px]:gap-12">
        <div className="min-w-0 min-[900px]:sticky min-[900px]:top-6">
          {hideRingLabels ? (
            <div className="mx-auto w-full max-w-[420px] min-[900px]:hidden">
              <WheelGraphic {...wheelProps} variant="tight" />
            </div>
          ) : null}
          <div className={hideRingLabels ? 'mx-auto hidden w-full min-[900px]:block' : 'mx-auto w-full max-w-[440px] min-[900px]:max-w-none'}>
            <WheelGraphic {...wheelProps} variant="wide" />
          </div>
          <div className="mt-6 min-[900px]:hidden" role="group" aria-label={`${label} names`}>
              <div className="flex flex-wrap gap-2">
                {compounds.map((item, index) => {
                  const on = index === selected;
                  return (
                    <button
                      key={item.key}
                      id={`${baseId}-name-${item.key}`}
                      type="button"
                      aria-pressed={on}
                      aria-controls={`${baseId}-panel`}
                      tabIndex={nameFocus === index ? 0 : -1}
                      data-compound={item.key}
                      data-wheel-control="name"
                      onClick={() => select(index)}
                      onKeyDown={(event) => onNameKey(event, index)}
                      aria-label={item.name}
                      className={`min-h-11 border px-3 py-2 text-left font-sans text-body-m-m ${
                        on ? 'cg-wheel-on border-transparent' : 'border-hairline-inverse text-inverse'
                      }`}
                    >
                      {item.abbr ?? item.name}
                    </button>
                  );
                })}
              </div>
            </div>
        </div>

        <div id={`${baseId}-panel`} role="region" aria-labelledby={`${baseId}-title`} className="min-w-0" data-wheel-panel={compound.key}>
          <div key={compound.key} className="cg-wheel-panel">
            <p className="cg-wheel-kicker font-sans text-eyebrow-m font-medium uppercase min-[900px]:text-eyebrow">
              {kickerText}
            </p>
            <h2 id={`${baseId}-title`} className="mt-3 font-display text-display-l-m text-inverse min-[900px]:text-display-l">
              {compound.name}
            </h2>
            <p className="mt-4 max-w-editorial text-body-m-m text-bone min-[900px]:text-body-l">{compound.summary}</p>
            <dl className="mt-6 border-t border-hairline-inverse">
              {compound.fields.map((field) => (
                <FieldRow key={field.label} label={field.label}>
                  {field.value ?? <Pending text="UNKNOWN" />}
                </FieldRow>
              ))}
              <FieldRow label="Evidence">
                {compound.tier ? <EvidenceChip tier={compound.tier} /> : <Pending text="UNKNOWN" />}
              </FieldRow>
              <FieldRow label="Sources">
                {compound.sources && compound.sources.length > 0 ? (
                  <ol className="flex flex-col gap-2">
                    {compound.sources.map((source, index) => (
                      <li key={`${compound.key}-source-${index}`} className="flex gap-3">
                        <span className="font-mono text-specimen text-bone/75">{index + 1}</span>
                        <span className="break-words">{source}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Pending text="CITATION PENDING" />
                )}
              </FieldRow>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
