'use client';

import { useEffect, useId, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { Compound } from '@/content/research';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { useReveal } from '@/lib/reveal';

// Education compound wheel. Equal slices, a thick colored band, names set
// inside the band in the same uppercase sans the first wheel used. The
// selected slice is the Bond blue and runs a little past the others.
// Selection stays put and fills the panel from the entry on the page.

const RADIAL_FONT = 12;
const RADIAL_STEP = RADIAL_FONT * 0.72;
const RADIAL_START = 74;
const INNER = 54;

const SANS = 'var(--font-inter-tight), system-ui, sans-serif';
const SERIF = 'var(--font-newsreader), Georgia, serif';
const BONE = 'rgb(var(--surface-bone))';
const BONE_DIM = 'rgb(var(--surface-bone) / 0.78)';
const INK = 'rgb(var(--surface-ink))';

type Band = {
  cx: number;
  cy: number;
  inner: number;
  outer: number;
  outerOn: number;
  dash: number;
};

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function donut(band: Band, inner: number, outer: number, start: number, end: number): string {
  const a = polar(band.cx, band.cy, outer, start);
  const b = polar(band.cx, band.cy, outer, end);
  const c = polar(band.cx, band.cy, inner, end);
  const d = polar(band.cx, band.cy, inner, start);
  const large = end - start > 180 ? 1 : 0;
  return [
    `M ${a[0].toFixed(2)} ${a[1].toFixed(2)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${b[0].toFixed(2)} ${b[1].toFixed(2)}`,
    `L ${c[0].toFixed(2)} ${c[1].toFixed(2)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${d[0].toFixed(2)} ${d[1].toFixed(2)}`,
    'Z',
  ].join(' ');
}

// Full page name, including a space as a short gap so "acid" stays part of the word.
function nameUnits(label: string): number {
  let units = 0;
  for (const ch of label.toUpperCase()) units += ch === ' ' ? 0.65 : 1;
  return Math.max(units, 1);
}

function bandFor(labels: string[]): Band {
  const longest = labels.reduce((max, label) => Math.max(max, nameUnits(label)), 1);
  const end = RADIAL_START + Math.max(0, longest - 1) * RADIAL_STEP + RADIAL_FONT * 0.45;
  const outer = Math.ceil(end + 14);
  const outerOn = outer + 18;
  const cx = outerOn + 8;
  return { cx, cy: cx, inner: INNER, outer, outerOn, dash: 42 };
}

function viewBoxFor(band: Band): string {
  const reach = band.outerOn + 6;
  return `${band.cx - reach} ${band.cy - reach} ${reach * 2} ${reach * 2}`;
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

function labelFill(selected: boolean, onColor: boolean): string {
  // Bone type sits on the quiet slices. A light colored slice, including the
  // blue selection, needs ink type.
  return onColor || selected ? INK : BONE_DIM;
}

function RadialLabel({
  text,
  angle,
  selected,
  onColor,
  band,
}: {
  text: string;
  angle: number;
  selected: boolean;
  onColor: boolean;
  band: Band;
}) {
  const chars = text.toUpperCase().split('');
  const norm = ((angle % 360) + 360) % 360;
  // Left-half spokes would paint upside down. Flip those so the tops of the
  // letters stay upward, and keep the word inside the band.
  const flip = norm > 90 && norm < 270;
  const rot = flip ? norm + 180 : norm;
  const advances = chars.map((ch) => (ch === ' ' ? RADIAL_STEP * 0.65 : RADIAL_STEP));
  const span = advances.reduce((sum, step) => sum + step, 0) - (advances[advances.length - 1] ?? 0);
  const fill = labelFill(selected, onColor);
  let cursor = 0;
  return (
    <g pointerEvents="none">
      {chars.map((ch, i) => {
        const along = flip ? span - cursor : cursor;
        cursor += advances[i] ?? RADIAL_STEP;
        if (ch === ' ') return null;
        const [x, y] = polar(band.cx, band.cy, RADIAL_START + along, angle);
        return (
          <text
            key={`${ch}-${i}`}
            x={x.toFixed(2)}
            y={y.toFixed(2)}
            rotate={rot}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={SANS}
            fontSize={RADIAL_FONT}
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
  band,
  baseId,
  label,
  centerTitle,
  centerMark,
  sliceColors,
  selected,
  sliceFocus,
  onSelect,
  onKeyDown,
}: {
  compounds: Compound[];
  labels: string[];
  band: Band;
  baseId: string;
  label: string;
  centerTitle: string;
  centerMark: string;
  sliceColors: (string | null)[];
  selected: number;
  sliceFocus: number;
  onSelect: (index: number) => void;
  onKeyDown: (event: KeyboardEvent<SVGGElement>, index: number) => void;
}) {
  const count = compounds.length;
  const step = 360 / Math.max(count, 1);
  const start0 = -90 - step / 2;
  const gap = Math.min(1.6, step * 0.07);
  const markSize = centerMark.length > 8 ? 8.5 : 11;
  return (
    <svg
      className="cg-wheel block h-auto w-full"
      viewBox={viewBoxFor(band)}
      role="group"
      aria-label={label}
    >
      <g className="cg-wheel-rotor">
        {compounds.map((compound, index) => {
          const a0 = start0 + index * step + gap / 2;
          const a1 = start0 + (index + 1) * step - gap / 2;
          const mid = -90 + index * step;
          const on = index === selected;
          const outer = on ? band.outerOn : band.outer;
          const name = labels[index] ?? compound.name;
          const colorKey = sliceColors[index];
          return (
            <g
              key={compound.key}
              id={`${baseId}-slice-${compound.key}`}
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
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <path
                d={donut(band, band.inner, outer, a0, a1)}
                className={colorKey ? `cg-wheel-cat cg-wheel-cat-${colorKey}` : on ? 'cg-wheel-fill' : 'cg-wheel-plate'}
              />
              <RadialLabel text={name} angle={mid} selected={on} onColor={Boolean(colorKey)} band={band} />
            </g>
          );
        })}
        <g aria-hidden="true">
          <circle
            cx={band.cx}
            cy={band.cy}
            r={band.dash}
            fill="none"
            stroke="rgb(var(--surface-bone) / 0.38)"
            strokeWidth={1}
            strokeDasharray="3 5"
          />
          <text
            x={band.cx}
            y={band.cy - 4}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={SERIF}
            fontSize={18}
            fill={BONE}
          >
            {centerTitle}
          </text>
          <text
            x={band.cx}
            y={band.cy + 13}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={SANS}
            fontSize={markSize}
            fill="rgb(var(--surface-bone) / 0.62)"
            style={{ letterSpacing: centerMark.length > 8 ? '0.1em' : '0.14em' }}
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
  categories,
  lines,
}: {
  compounds: Compound[];
  label: string;
  centerTitle: string;
  centerMark: string;
  kicker: string;
  // Optional category colors. Entries that share a tag share a slice color.
  categories?: { key: string; label: string }[];
  // Extra labels shown under the heading. They do not color the slice.
  lines?: { key: string; label: string }[];
}) {
  const baseId = useId().replace(/:/g, '');
  const { ref, revealed } = useReveal<HTMLElement>();
  const [selected, setSelected] = useState(0);
  const [sliceFocus, setSliceFocus] = useState(0);
  const [nameFocus, setNameFocus] = useState(0);
  const [live, setLive] = useState('');

  const labels = compounds.map((item) => item.name);
  const band = bandFor(labels);
  const compound = compounds[selected] ?? compounds[0];
  const categoryFor = (item: Compound) =>
    categories?.find((category) => item.tags.includes(category.key)) ?? null;
  const sliceColors = compounds.map((item) => categoryFor(item)?.key ?? null);
  const category = compound ? categoryFor(compound) : null;
  const lineLabels = compound
    ? (lines ?? []).filter((line) => compound.tags.includes(line.key))
    : [];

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
      const id = query.matches ? `${baseId}-slice-${key}` : `${baseId}-name-${key}`;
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

  const onSliceKey = (event: KeyboardEvent<SVGGElement>, index: number) => {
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
    document.getElementById(`${baseId}-slice-${item.key}`)?.focus();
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

  const wheelProps = {
    compounds,
    labels,
    band,
    baseId,
    label,
    centerTitle,
    centerMark,
    sliceColors,
    selected,
    sliceFocus,
    onSelect: select,
    onKeyDown: onSliceKey,
  };

  const openEntry = (event: { preventDefault: () => void }) => {
    const hash = `#${compound.key}`;
    if (window.location.hash === hash) {
      event.preventDefault();
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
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
      <div className="grid grid-cols-1 items-start gap-8 min-[1200px]:grid-cols-[minmax(0,1.65fr)_minmax(16rem,1fr)] min-[1200px]:gap-12">
        <div className="min-w-0 min-[1200px]:sticky min-[1200px]:top-6">
          <div className="mx-auto w-full">
            <WheelGraphic {...wheelProps} />
          </div>
          <div className="mt-6 min-[1200px]:hidden" role="group" aria-label={`${label} names`}>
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
                        on
                          ? categoryFor(item)
                            ? `cg-wheel-cat-${categoryFor(item)?.key} border-transparent text-ink`
                            : 'cg-wheel-on border-transparent'
                          : 'border-hairline-inverse text-inverse'
                      }`}
                    >
                      {item.name}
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
            {category ? (
              <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-specimen uppercase tracking-specimen">
                <span className={`cg-wheel-cat-${category.key}`}>{category.label}</span>
                {lineLabels.map((line) => (
                  <span key={line.key} className="text-bone">
                    {line.label}
                  </span>
                ))}
              </p>
            ) : null}
            <p className="mt-4 max-w-editorial text-body-m-m text-bone min-[900px]:text-body-l">{compound.summary}</p>
            {compound.body?.map((paragraph, i) => (
              <p key={i} className="mt-4 max-w-editorial text-body-m-m text-bone min-[900px]:text-body-m">
                {paragraph.text}
                {paragraph.cite ? (
                  <sup className="ml-0.5">
                    <a href={`#ref-${paragraph.cite}`} className="cedar-underline font-mono text-specimen text-bone">
                      {paragraph.cite}
                    </a>
                  </sup>
                ) : null}
              </p>
            ))}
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
            <a
              href={`#${compound.key}`}
              onClick={openEntry}
              className="mt-8 inline-flex min-h-11 items-center border border-bone px-5 font-sans text-body-m text-inverse transition-colors duration-hover ease-cedar hover:bg-bone hover:text-ink focus-visible:outline-cedar"
            >
              Dig Deeper
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
