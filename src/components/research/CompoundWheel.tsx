'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Compound } from '@/content/research';
import { WEDGE_FOCUS } from '@/content/wedge-photos';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { useReveal } from '@/lib/reveal';

// Education compound wheel. Separated wedges on the parchment page.
// A wedge rests as its photograph. Hover, press, and selection cover the
// photograph with the wedge color. Drag or scroll turns the wheel.
// Details open as rows.

const INNER = 54;

const SANS = 'var(--font-inter-tight), system-ui, sans-serif';
const SERIF = 'var(--font-newsreader), Georgia, serif';
const INK = 'rgb(var(--surface-ink))';

type Band = {
  cx: number;
  cy: number;
  inner: number;
  outer: number;
  outerOn: number;
  dash: number;
  font: number;
  advance: number;
  labelStart: number;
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

function bandFor(labels: string[], count: number): Band {
  const longest = labels.reduce((max, label) => Math.max(max, nameUnits(label)), 1);
  const stepDeg = 360 / Math.max(count, 1);
  const gap = Math.min(5.5, Math.max(2.6, stepDeg * 0.18));
  const half = ((stepDeg - gap) / 2) * (Math.PI / 180);
  const chord = 2 * Math.sin(half);
  // One line, inset from the hub and the rim, and narrow enough that the
  // letters stay off the cut edges of the wedge.
  const font = 13.5;
  const start = Math.max(INNER + 30, (font * 1.9) / Math.max(chord, 0.2));
  const advance = font * 0.78;
  const end = start + Math.max(0, longest - 1) * advance + font * 0.7;
  const outer = Math.ceil(end + 20);
  const outerOn = outer + 14;
  const cx = outerOn + 8;
  return {
    cx,
    cy: cx,
    inner: INNER,
    outer,
    outerOn,
    dash: 42,
    font,
    advance,
    labelStart: start,
  };
}

function viewBoxFor(band: Band): string {
  const reach = band.outerOn + 6;
  return `${band.cx - reach} ${band.cy - reach} ${reach * 2} ${reach * 2}`;
}

function norm360(deg: number): number {
  const n = deg % 360;
  return n < 0 ? n + 360 : n;
}

function angDist(a: number, b: number): number {
  const d = Math.abs(norm360(a) - norm360(b));
  return Math.min(d, 360 - d);
}

function nearestIndex(rot: number, count: number): number {
  const step = 360 / Math.max(count, 1);
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < count; i += 1) {
    const d = angDist(-90 + i * step + rot, -90);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function rotationForIndex(rot: number, index: number, count: number): number {
  const step = 360 / Math.max(count, 1);
  const target = -index * step;
  const turns = Math.round((rot - target) / 360);
  return target + turns * 360;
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

function RadialLabel({
  text,
  angle,
  band,
}: {
  text: string;
  angle: number;
  band: Band;
}) {
  const chars = text.toUpperCase().split('');
  const norm = ((angle % 360) + 360) % 360;
  // Left-half spokes would paint upside down. Flip those so the tops of the
  // letters stay upward, and keep the word inside the band.
  const flip = norm > 90 && norm < 270;
  const rot = flip ? norm + 180 : norm;
  const advances = chars.map((ch) => (ch === ' ' ? band.advance * 0.65 : band.advance));
  const span = advances.reduce((sum, step) => sum + step, 0) - (advances[advances.length - 1] ?? 0);
  let cursor = 0;
  return (
    <g pointerEvents="none">
      {chars.map((ch, i) => {
        const along = flip ? span - cursor : cursor;
        cursor += advances[i] ?? band.advance;
        if (ch === ' ') return null;
        const [x, y] = polar(band.cx, band.cy, band.labelStart + along, angle);
        const shared = {
          x: x.toFixed(2),
          y: y.toFixed(2),
          rotate: rot,
          textAnchor: 'middle' as const,
          dominantBaseline: 'central' as const,
          fontFamily: SANS,
          fontSize: band.font,
          fontWeight: 650,
        };
        return (
          <g key={`${ch}-${i}`}>
            <text
              {...shared}
              fill="rgb(var(--surface-parchment))"
              stroke="rgb(var(--surface-parchment))"
              strokeWidth={2.4}
              strokeLinejoin="round"
              opacity={0.94}
            >
              {ch}
            </text>
            <text {...shared} fill={INK}>
              {ch}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function WheelGraphic({
  compounds,
  labels,
  images,
  band,
  baseId,
  label,
  centerTitle,
  centerMark,
  sliceColors,
  rotation,
  hovered,
  pressed,
  selected,
  sliceFocus,
  svgRef,
  onSelect,
  onHover,
  onKeyDown,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  compounds: Compound[];
  labels: string[];
  images?: Record<string, string>;
  band: Band;
  baseId: string;
  label: string;
  centerTitle: string;
  centerMark: string;
  sliceColors: (string | null)[];
  rotation: number;
  hovered: number | null;
  pressed: number | null;
  selected: number;
  sliceFocus: number;
  svgRef: { current: SVGSVGElement | null };
  onSelect: (index: number) => void;
  onHover: (index: number | null) => void;
  onKeyDown: (event: KeyboardEvent<SVGGElement>, index: number) => void;
  onPointerDown: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: ReactPointerEvent<SVGSVGElement>) => void;
}) {
  const count = compounds.length;
  const step = 360 / Math.max(count, 1);
  const start0 = -90 - step / 2;
  const gap = Math.min(5.5, Math.max(2.6, step * 0.18));
  const markSize = centerMark.length > 8 ? 8.5 : 11;
  return (
    <svg
      ref={svgRef}
      data-count={count}
      className="cg-wheel block h-auto w-full min-w-0 max-w-full touch-none"
      viewBox={viewBoxFor(band)}
      role="group"
      aria-label={`${label}. Drag or scroll to turn.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => onHover(null)}
    >
      <g className="cg-wheel-rotor">
        {compounds.map((compound, index) => {
          const a0 = start0 + index * step + gap / 2 + rotation;
          const a1 = start0 + (index + 1) * step - gap / 2 + rotation;
          const mid = -90 + index * step + rotation;
          const on = index === selected;
          const lit = on || index === hovered || index === pressed;
          const outer = on ? band.outerOn : band.outer;
          const name = labels[index] ?? compound.name;
          const colorKey = sliceColors[index];
          const photo = images?.[compound.key];
          const clipId = `${baseId}-clip-${compound.key}`;
          const wedge = donut(band, band.inner, outer, a0, a1);
          const bisector = (a0 + a1) / 2;
          const midR = (band.inner + outer) / 2;
          const [ix, iy] = polar(band.cx, band.cy, midR, bisector);
          const radial = outer - band.inner;
          const half = (((a1 - a0) / 2) * Math.PI) / 180;
          const tangential = Math.max(28, 2 * outer * Math.sin(half));
          const focus = WEDGE_FOCUS[compound.key] ?? { x: 0.5, y: 0.5, zoom: 1.7 };
          const photoSize = Math.max(radial, tangential) * focus.zoom;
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
              onMouseEnter={() => onHover(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {photo && !lit ? (
                <>
                  <clipPath id={clipId}>
                    <path d={wedge} />
                  </clipPath>
                  <g clipPath={`url(#${clipId})`} pointerEvents="none">
                    <image
                      href={photo}
                      x={(-focus.x * photoSize).toFixed(2)}
                      y={(-focus.y * photoSize).toFixed(2)}
                      width={photoSize}
                      height={photoSize}
                      preserveAspectRatio="none"
                      pointerEvents="none"
                      transform={`translate(${ix.toFixed(2)} ${iy.toFixed(2)}) rotate(${(bisector - 90).toFixed(2)})`}
                    />
                  </g>
                  <path d={wedge} className="cg-wheel-photo-edge" pointerEvents="none" />
                  <path d={wedge} fill="#000" fillOpacity={0} stroke="none" pointerEvents="all" />
                </>
              ) : (
                <path
                  d={wedge}
                  className={
                    lit
                      ? colorKey
                        ? `cg-wheel-cat cg-wheel-cat-${colorKey}`
                        : 'cg-wheel-fill'
                      : 'cg-wheel-rest'
                  }
                />
              )}
              <RadialLabel text={name} angle={mid} band={band} />
            </g>
          );
        })}
        <g aria-hidden="true">
          <circle
            cx={band.cx}
            cy={band.cy}
            r={band.dash}
            fill="none"
            stroke="rgb(var(--text-primary) / 0.35)"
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
            fill={INK}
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
            fill="rgb(var(--text-tertiary))"
            style={{ letterSpacing: centerMark.length > 8 ? '0.1em' : '0.14em' }}
          >
            {centerMark}
          </text>
        </g>
      </g>
    </svg>
  );
}

function DetailToggle({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-b-[rgb(var(--line-hairline))]">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="group flex min-h-11 w-full items-center justify-between gap-4 py-5 text-left transition-colors duration-hover ease-cedar hover:bg-ink focus-visible:bg-ink focus-visible:outline-cedar"
      >
        <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary transition-colors duration-hover ease-cedar group-hover:text-bone group-focus-visible:text-bone">
          {label}
        </span>
        <ChevronDown
          size={18}
          strokeWidth={1.5}
          aria-hidden="true"
          className={`shrink-0 text-primary transition-[transform,color] duration-[240ms] ease-cedar group-hover:text-bone group-focus-visible:text-bone motion-reduce:transition-none ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      <div
        className={`grid transition-[grid-template-rows] duration-[480ms] ease-cedar motion-reduce:transition-none ${
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden">
          <div className="pb-5 text-body-m-m text-secondary md:text-body-m">{children}</div>
        </div>
      </div>
    </div>
  );
}

function FitHeading({ id, text }: { id: string; text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const fit = () => {
      const limit = parent.clientWidth;
      let size = 40;
      el.style.fontSize = `${size}px`;
      while (el.scrollWidth > limit && size > 18) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [text]);
  return (
    <h2
      ref={ref}
      id={id}
      className="mt-3 max-w-full whitespace-nowrap font-display leading-[1.15] tracking-[-0.01em] text-primary"
      style={{ fontSize: 28 }}
    >
      {text}
    </h2>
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
  images,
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
  images?: Record<string, string>;
}) {
  const baseId = useId().replace(/:/g, '');
  const { ref, revealed } = useReveal<HTMLElement>();
  const [selected, setSelected] = useState(0);
  const [sliceFocus, setSliceFocus] = useState(0);
  const [live, setLive] = useState('');
  const [openRows, setOpenRows] = useState<string[]>([]);
  const [rotation, setRotation] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pressed, setPressed] = useState<number | null>(null);
  const rotationRef = useRef(0);
  const selectedRef = useRef(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ pointer: number; startAngle: number; startRot: number } | null>(null);
  const spunRef = useRef(false);
  const animRef = useRef(0);
  const compoundsRef = useRef(compounds);
  compoundsRef.current = compounds;

  const labels = compounds.map((item) => item.name);
  const band = bandFor(labels, compounds.length);
  const compound = compounds[selected] ?? compounds[0];
  const categoryFor = (item: Compound) =>
    categories?.find((category) => item.tags.includes(category.key)) ?? null;
  const sliceColors = compounds.map((item) => categoryFor(item)?.key ?? null);
  const category = compound ? categoryFor(compound) : null;
  const lineLabels = compound
    ? (lines ?? []).filter((line) => compound.tags.includes(line.key))
    : [];

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    let timer = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const count = Number(el.dataset.count || '1');
      const next = rotationRef.current + event.deltaY * 0.28;
      rotationRef.current = next;
      setRotation(next);
      const index = nearestIndex(next, count);
      if (index !== selectedRef.current) {
        selectedRef.current = index;
        setSelected(index);
        setSliceFocus(index);
        setOpenRows([]);
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const i = nearestIndex(rotationRef.current, count);
        const target = rotationForIndex(rotationRef.current, i, count);
        const from = rotationRef.current;
        window.cancelAnimationFrame(animRef.current);
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!reduce && Math.abs(target - from) >= 0.4) {
          const start = performance.now();
          const tick = (now: number) => {
            const t = Math.min(1, (now - start) / 420);
            const eased = 1 - Math.pow(1 - t, 3);
            const value = from + (target - from) * eased;
            rotationRef.current = value;
            setRotation(value);
            if (t < 1) animRef.current = window.requestAnimationFrame(tick);
          };
          animRef.current = window.requestAnimationFrame(tick);
        } else {
          rotationRef.current = target;
          setRotation(target);
        }
        const item = compoundsRef.current[i];
        if (item) setLive(`${item.name} selected. ${item.summary}`);
      }, 120);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(timer);
      window.cancelAnimationFrame(animRef.current);
    };
  }, [compounds.length]);

  useEffect(() => {
    setOpenRows([]);
  }, [selected]);

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (!hash) return;
      const index = compounds.findIndex((item) => item.key === hash);
      if (index < 0) return;
      setSelected(index);
      setSliceFocus(index);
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
      document.getElementById(`${baseId}-slice-${key}`)?.focus();
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [baseId, ref]);

  if (!compound) return null;

  const spinTo = (target: number) => {
    const from = rotationRef.current;
    window.cancelAnimationFrame(animRef.current);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || Math.abs(target - from) < 0.4) {
      rotationRef.current = target;
      setRotation(target);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 420);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = from + (target - from) * eased;
      rotationRef.current = value;
      setRotation(value);
      if (t < 1) animRef.current = window.requestAnimationFrame(tick);
    };
    animRef.current = window.requestAnimationFrame(tick);
  };

  const select = (index: number) => {
    const next = compounds[index];
    if (!next) return;
    selectedRef.current = index;
    setSelected(index);
    setSliceFocus(index);
    setOpenRows([]);
    setLive(`${next.name} selected. ${next.summary}`);
    spinTo(rotationForIndex(rotationRef.current, index, compounds.length));
  };

  const pointerAngle = (event: ReactPointerEvent<SVGSVGElement>) => {
    const el = svgRef.current;
    if (!el) return 0;
    const box = el.getBoundingClientRect();
    return (Math.atan2(event.clientY - (box.top + box.height / 2), event.clientX - (box.left + box.width / 2)) * 180) / Math.PI;
  };

  const sliceIndexAt = (event: ReactPointerEvent<SVGSVGElement>) => {
    const hit = event.target instanceof Element ? event.target.closest('[data-wheel-control="slice"]') : null;
    const key = hit?.getAttribute('data-compound');
    return compounds.findIndex((item) => item.key === key);
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    const index = sliceIndexAt(event);
    setPressed(index >= 0 ? index : null);
    dragRef.current = { pointer: event.pointerId, startAngle: pointerAngle(event), startRot: rotationRef.current };
    spunRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    let delta = pointerAngle(event) - drag.startAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (Math.abs(delta) > 4) {
      spunRef.current = true;
      setPressed(null);
    }
    const next = drag.startRot + delta;
    rotationRef.current = next;
    setRotation(next);
    const index = nearestIndex(next, compounds.length);
    if (index !== selectedRef.current) {
      selectedRef.current = index;
      setSelected(index);
      setSliceFocus(index);
      setOpenRows([]);
    }
  };

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    setPressed(null);
    if (!drag || drag.pointer !== event.pointerId) return;
    dragRef.current = null;
    if (!spunRef.current) {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const slice = hit instanceof Element ? hit.closest('[data-wheel-control="slice"]') : null;
      const key = slice?.getAttribute('data-compound');
      const index = compounds.findIndex((item) => item.key === key);
      if (index >= 0) select(index);
      return;
    }
    const index = nearestIndex(rotationRef.current, compounds.length);
    const item = compounds[index];
    selectedRef.current = index;
    setSelected(index);
    setSliceFocus(index);
    setOpenRows([]);
    if (item) setLive(`${item.name} selected. ${item.summary}`);
    spinTo(rotationForIndex(rotationRef.current, index, compounds.length));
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
    select(next);
    const item = compounds[next];
    if (item) document.getElementById(`${baseId}-slice-${item.key}`)?.focus();
  };

  const wheelProps = {
    compounds,
    labels,
    images,
    band,
    baseId,
    label,
    centerTitle,
    centerMark,
    sliceColors,
    rotation,
    hovered,
    pressed,
    selected,
    sliceFocus,
    svgRef,
    onSelect: (index: number) => {
      if (spunRef.current) {
        spunRef.current = false;
        return;
      }
      select(index);
    },
    onHover: (index: number | null) => {
      if (dragRef.current) return;
      setHovered(index);
    },
    onKeyDown: onSliceKey,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };

  const toggleRow = (row: string) =>
    setOpenRows((rows) => (rows.includes(row) ? rows.filter((item) => item !== row) : [...rows, row]));

  const kickerText = compound.abbr ?? kicker;

  return (
    <section
      ref={ref}
      aria-label={label}
      className={`cg-compound-wheel max-w-full overflow-x-clip py-8${revealed ? ' cg-in' : ''}`}
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {live}
      </p>
      <div className="grid min-w-0 grid-cols-1 items-start gap-8 min-[1200px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] min-[1200px]:gap-16">
        <div className="min-w-0 overflow-hidden min-[1200px]:sticky min-[1200px]:top-6">
          <div className="mx-auto w-full min-w-0 max-w-full">
            <WheelGraphic {...wheelProps} />
          </div>
        </div>

        <div id={`${baseId}-panel`} role="region" aria-labelledby={`${baseId}-title`} className="min-w-0 max-w-full" data-wheel-panel={compound.key}>
          <div key={compound.key} className="cg-wheel-panel max-w-full">
            <p className="font-sans text-eyebrow-m font-medium uppercase text-tertiary min-[900px]:text-eyebrow">
              {kickerText}
            </p>
            <FitHeading id={`${baseId}-title`} text={compound.name} />
            {category ? (
              <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-specimen uppercase tracking-specimen">
                <span className="text-primary">{category.label}</span>
                {lineLabels.map((line) => (
                  <span key={line.key} className="text-primary">
                    {line.label}
                  </span>
                ))}
              </p>
            ) : null}
            <p className="mt-4 max-w-full text-body-m-m text-secondary min-[900px]:text-body-l">{compound.summary}</p>
            <div className="mt-6 border-t border-t-[rgb(var(--line-hairline))]">
              {compound.body && compound.body.length > 0 ? (
                <DetailToggle
                  label="In full"
                  open={openRows.includes('In full')}
                  onToggle={() => toggleRow('In full')}
                >
                  <div className="flex flex-col gap-4">
                    {compound.body.map((paragraph, i) => (
                      <p key={i}>
                        {paragraph.text}
                        {paragraph.cite ? (
                          <sup className="ml-0.5">
                            <a href={`#ref-${paragraph.cite}`} className="cedar-underline font-mono text-specimen text-primary">
                              {paragraph.cite}
                            </a>
                          </sup>
                        ) : null}
                      </p>
                    ))}
                  </div>
                </DetailToggle>
              ) : null}
              {compound.fields.map((field) => (
                <DetailToggle
                  key={field.label}
                  label={field.label}
                  open={openRows.includes(field.label)}
                  onToggle={() => toggleRow(field.label)}
                >
                  {field.value ?? <Pending text="UNKNOWN" />}
                </DetailToggle>
              ))}
              <DetailToggle
                label="Evidence"
                open={openRows.includes('Evidence')}
                onToggle={() => toggleRow('Evidence')}
              >
                {compound.tier ? <EvidenceChip tier={compound.tier} /> : <Pending text="UNKNOWN" />}
              </DetailToggle>
              <DetailToggle
                label="Sources"
                open={openRows.includes('Sources')}
                onToggle={() => toggleRow('Sources')}
              >
                {compound.sources && compound.sources.length > 0 ? (
                  <ol className="flex flex-col gap-2">
                    {compound.sources.map((source, index) => (
                      <li key={`${compound.key}-source-${index}`} className="flex gap-3">
                        <span className="font-mono text-specimen text-tertiary">{index + 1}</span>
                        <span className="break-words">{source}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Pending text="CITATION PENDING" />
                )}
              </DetailToggle>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
