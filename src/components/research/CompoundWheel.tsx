'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import type { Compound } from '@/content/research';
import { WEDGE_FOCUS } from '@/content/wedge-photos';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { useReveal } from '@/lib/reveal';

// Education compound wheel. Separated wedges on the parchment page.
// A wedge rests as its photograph. Hover, press, and selection lay a
// translucent color highlight on the photograph. The picture stays visible.
// Drag or scroll turns the wheel.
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
  labelPad: number;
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

function bandFor(_labels: string[], _count: number): Band {
  const outer = 188;
  const outerOn = outer + 10;
  const cx = outerOn + 6;
  return {
    cx,
    cy: cx,
    inner: INNER,
    outer,
    outerOn,
    dash: 42,
    font: 14,
    advance: 11,
    labelPad: 24,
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

function labelTokens(text: string): string[] {
  const out: string[] = [];
  for (const word of text.toUpperCase().split(/\s+/)) {
    const cut = word.lastIndexOf('-');
    const left = word.slice(0, cut);
    const right = word.slice(cut + 1);
    if (cut > 0 && left.replace(/-/g, '').length >= 4 && right.length >= 4) {
      out.push(`${left}-`, right);
    } else if (word) out.push(word);
  }
  return out;
}

function labelLines(text: string): string[] {
  const words = labelTokens(text);
  if (words.length <= 1) return [words[0] ?? text.toUpperCase()];
  let best = 1;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const score = Math.abs(nameUnits(words.slice(0, i).join(' ')) - nameUnits(words.slice(i).join(' ')));
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  const first = words.slice(0, best).join(' ');
  const second = words.slice(best).join(' ');
  if (nameUnits(first) < 4) return [words.join(' ')];
  return [first, second];
}

function breakToFit(line: string, maxUnits: number): string[] {
  if (nameUnits(line) <= maxUnits || line.length <= 1) return [line];
  const hy = line.indexOf('-');
  const cut = hy >= 2 && hy <= line.length - 3 ? hy + 1 : Math.ceil(line.length / 2);
  return [...breakToFit(line.slice(0, cut), maxUnits), ...breakToFit(line.slice(cut), maxUnits)];
}

// Inter Tight advance widths in ems for the 500 cut. The loaded faces are 400
// and 500, so a request for 650 paints the 500 cut. The server uses these
// advances, then the browser measures the same face and only moves a label
// when the real length would change its size or radius.
const GLYPH_EM: Record<string, number> = {
  A: 0.65723,
  B: 0.61182,
  C: 0.69336,
  D: 0.6792,
  E: 0.56055,
  F: 0.54395,
  G: 0.70703,
  H: 0.69922,
  I: 0.22705,
  J: 0.50879,
  K: 0.62256,
  L: 0.52197,
  M: 0.8584,
  N: 0.70557,
  O: 0.72607,
  P: 0.59668,
  Q: 0.72656,
  R: 0.60303,
  S: 0.60107,
  T: 0.6084,
  U: 0.69531,
  V: 0.65723,
  W: 0.94043,
  X: 0.62354,
  Y: 0.64258,
  Z: 0.59668,
  '0': 0.604,
  '1': 0.37012,
  '2': 0.57129,
  '3': 0.60205,
  '4': 0.61133,
  '5': 0.5752,
  '6': 0.58887,
  '7': 0.52734,
  '8': 0.58789,
  '9': 0.58887,
  '-': 0.41992,
  ' ': 0.22266,
};

const SPOKE_TRACK = 0.05;
const SPOKE_DROP = 0.048;
const GLYPH_FALLBACK_EM = 0.62;

function glyphLength(text: string, font: number): number {
  let em = text.length * SPOKE_TRACK;
  for (const ch of text) em += GLYPH_EM[ch] ?? GLYPH_FALLBACK_EM;
  return em * font;
}

// Reading direction follows the spoke, then turns over on the left half so the
// caps stay upright. A near vertical spoke is pinned to 270 so float noise at
// the top and bottom cannot flip the word.
function uprightSpokeRotation(angle: number): number {
  const cosine = Math.cos((angle * Math.PI) / 180);
  if (Math.abs(cosine) <= 0.02) return 270;
  return cosine > 0 ? angle : angle + 180;
}

type SpokeFit = { font: number; rc: number };

// Size comes from the resting band only. A selected slice grows outward, and
// the caller shifts the center by half that growth so the word stays in the
// middle of the taller band without changing size or rotation.
function fitSpoke(
  text: string,
  halfAngle: number,
  innerR: number,
  outerR: number,
  lengthAt: (font: number) => number,
): SpokeFit {
  const units = Math.max(nameUnits(text), 1);
  const pad = Math.max(12, (outerR - innerR) * 0.07);
  const room = Math.max(24, outerR - innerR - pad * 2);
  const sine = Math.max(Math.sin(halfAngle), 0.001);
  const sideLimit = (innerR + pad) * 2 * sine * 0.58;
  const lengthLimit = room / (units * 0.72);
  let font = Math.min(13, sideLimit, lengthLimit);
  const rc0 = (innerR + outerR) / 2;
  for (let i = 0; i < 12; i += 1) {
    const span = lengthAt(font);
    const halfInk = 0.364 * font + 0.8;
    const rc = Math.max(rc0, (halfInk + 2.5) / sine + span / 2);
    if (span <= room && rc + span / 2 <= outerR - 6) return { font, rc };
    font *= 0.96;
  }
  const span = lengthAt(font);
  const halfInk = 0.364 * font + 0.8;
  return { font, rc: Math.max(rc0, (halfInk + 2.5) / sine + span / 2) };
}

function faceReady(node: SVGTextElement): boolean {
  const style = getComputedStyle(node);
  const primary = style.fontFamily.split(',')[0]?.trim().replace(/^["']|["']$/g, '');
  if (!primary) return false;
  const sample = node.textContent || 'M';
  const quoted = `"${primary}"`;
  for (const weight of [style.fontWeight, '500', '400']) {
    try {
      if (document.fonts.check(`${weight} ${style.fontSize} ${quoted}`, sample)) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// Cap center sits this far above the baseline. The rotate attribute spins each
// glyph about its baseline origin, so the origin is shifted until that center
// lands on the spoke. tokens.css clears the CSS transform property under
// reduced motion, which is why this does not use a transform attribute.
const CAP_CENTER = 0.36377;

function spin(x: number, y: number, deg: number): [number, number] {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [x * c - y * s, x * s + y * c];
}

function GlyphRun({
  text,
  cx,
  cy,
  reading,
  font,
  widthScale,
  fill,
  stroke,
  strokeWidth,
  opacity,
  halo,
  measureRef,
}: {
  text: string;
  cx: number;
  cy: number;
  reading: number;
  font: number;
  widthScale: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  halo?: boolean;
  measureRef?: { current: SVGTextElement | null };
}) {
  const chars = [...text];
  const track = SPOKE_TRACK * font * widthScale;
  const widths = chars.map((ch) => (GLYPH_EM[ch] ?? GLYPH_FALLBACK_EM) * font * widthScale);
  const span = widths.reduce((sum, w) => sum + w, 0) + track * Math.max(0, chars.length - 1);
  const [dirX, dirY] = spin(1, 0, reading);
  const [dropX, dropY] = spin(0, SPOKE_DROP * font, reading);
  const cap = CAP_CENTER * font;
  let cursor = -span / 2;
  const nodes: ReactNode[] = [];
  chars.forEach((ch, i) => {
    const width = widths[i] ?? font * GLYPH_FALLBACK_EM;
    const along = cursor + width / 2;
    cursor += width + track;
    if (ch === ' ') return;
    const [ox, oy] = spin(width / 2, -cap, reading);
    const x = cx + along * dirX + dropX - ox;
    const y = cy + along * dirY + dropY - oy;
    const shared = {
      x: x.toFixed(2),
      y: y.toFixed(2),
      rotate: Number(reading.toFixed(2)),
      textAnchor: 'start' as const,
      dominantBaseline: 'alphabetic' as const,
      fontFamily: SANS,
      fontSize: font,
      fontWeight: 650,
    };
    if (halo) {
      nodes.push(
        <text
          key={`halo-${ch}-${i}`}
          {...shared}
          fill="rgb(var(--surface-parchment))"
          stroke="rgb(var(--surface-parchment))"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          opacity={opacity}
        >
          {ch}
        </text>,
      );
    }
    nodes.push(
      <text
        key={`${ch}-${i}`}
        ref={i === 0 ? measureRef : undefined}
        {...shared}
        fill={fill}
        stroke={stroke}
        strokeWidth={stroke ? strokeWidth : undefined}
        strokeLinejoin="round"
        paintOrder={stroke ? 'stroke' : undefined}
      >
        {ch}
      </text>,
    );
  });
  return <g pointerEvents="none">{nodes}</g>;
}

function SpokeLabel({
  text,
  angle,
  band,
  innerR,
  restingOuter,
  outerR,
  halfAngle,
}: {
  text: string;
  angle: number;
  band: Band;
  innerR: number;
  restingOuter: number;
  outerR: number;
  halfAngle: number;
}) {
  const upper = text.toUpperCase();
  const nodeRef = useRef<SVGTextElement>(null);
  const [lengthScale, setLengthScale] = useState(1);
  const fit = fitSpoke(upper, halfAngle, innerR, restingOuter, (font) => glyphLength(upper, font) * lengthScale);
  const growth = Math.max(0, outerR - restingOuter);
  const rc = fit.rc + growth / 2;
  const [x, y] = polar(band.cx, band.cy, rc, angle);
  const rot = uprightSpokeRotation(angle);
  const font = Number(fit.font.toFixed(2));
  const sample = upper.trim()[0] ?? 'M';

  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    let cancel = false;
    const measure = () => {
      if (cancel || !nodeRef.current) return;
      const el = nodeRef.current;
      if (!faceReady(el)) return;
      const estimated = (GLYPH_EM[sample] ?? GLYPH_FALLBACK_EM) * font;
      if (estimated <= 0) return;
      const ratio = el.getComputedTextLength() / estimated;
      if (!Number.isFinite(ratio) || Math.abs(ratio - lengthScale) < 0.008) return;
      const next = fitSpoke(upper, halfAngle, innerR, restingOuter, (size) => glyphLength(upper, size) * ratio);
      if (Math.abs(next.font - fit.font) < 0.02 && Math.abs(next.rc - fit.rc) < 0.2) return;
      setLengthScale(ratio);
    };
    measure();
    const fonts = document.fonts;
    const onDone = () => measure();
    fonts.addEventListener('loadingdone', onDone);
    fonts.ready.then(onDone).catch(() => undefined);
    return () => {
      cancel = true;
      fonts.removeEventListener('loadingdone', onDone);
    };
  }, [upper, font, halfAngle, innerR, restingOuter, lengthScale, fit.font, fit.rc, sample]);

  return (
    <GlyphRun
      text={upper}
      cx={x}
      cy={y}
      reading={rot}
      font={font}
      widthScale={lengthScale}
      fill={INK}
      stroke="rgb(var(--surface-parchment))"
      strokeWidth={Math.max(1.4, font * 0.14)}
      measureRef={nodeRef}
    />
  );
}

function RadialLabel({
  text,
  angle,
  band,
  innerR,
  restingOuter,
  outerR,
  halfAngle,
}: {
  text: string;
  angle: number;
  band: Band;
  innerR: number;
  restingOuter: number;
  outerR: number;
  halfAngle: number;
}) {
  if (text.trim().toLowerCase() !== 'anandamide and 2-ag') {
    return (
      <SpokeLabel
        text={text}
        angle={angle}
        band={band}
        innerR={innerR}
        restingOuter={restingOuter}
        outerR={outerR}
        halfAngle={halfAngle}
      />
    );
  }
  // Horizontal label. Radius and size stay on the resting wedge, including
  // while the slice is selected, so the word does not shift or scale.
  const norm = ((angle % 360) + 360) % 360;
  const tangent = (norm + 90) % 360;
  const flip = tangent > 90 && tangent < 270;
  const rot = (flip ? tangent + 180 : tangent) % 360;
  const o2 = restingOuter * restingOuter;
  const i2 = innerR * innerR;
  const midR = (2 / 3) * ((restingOuter * o2 - innerR * i2) / Math.max(o2 - i2, 1));
  const chord = 2 * midR * Math.sin(halfAngle);
  const usable = chord * 0.74;
  // ANANDAMIDE is 10 units and is the approved fit. Longer words break further.
  const maxUnits = Math.max(10, usable / (9 * 0.56));
  const lines = labelLines(text).flatMap((line) => breakToFit(line, maxUnits));
  const longer = lines.reduce((max, line) => Math.max(max, nameUnits(line)), 1);
  const font = Math.min(15, usable / Math.max(longer * 0.56, 1));
  const lineHeight = font * 1.2;
  const block = (lines.length - 1) * lineHeight;
  const sized = Number(font.toFixed(2));
  return (
    <g pointerEvents="none">
      {lines.map((line, index) => {
        const signed = flip ? -1 : 1;
        const offset = lines.length === 1 ? 0 : signed * (block / 2 - index * lineHeight);
        const [x, y] = polar(band.cx, band.cy, midR + offset, angle);
        return (
          <GlyphRun
            key={`${line}-${index}`}
            text={line}
            cx={x}
            cy={y}
            reading={rot}
            font={sized}
            widthScale={1}
            fill={INK}
            strokeWidth={Math.max(2, sized * 0.16)}
            opacity={0.94}
            halo
          />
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
              {photo ? (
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
                  {lit ? (
                    <path
                      d={wedge}
                      className={
                        colorKey
                          ? `cg-wheel-highlight cg-wheel-cat cg-wheel-cat-${colorKey}`
                          : 'cg-wheel-highlight cg-wheel-fill'
                      }
                      pointerEvents="none"
                    />
                  ) : null}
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
              <RadialLabel
                text={name}
                angle={mid}
                band={band}
                innerR={band.inner}
                restingOuter={band.outer}
                outerR={outer}
                halfAngle={((a1 - a0) / 2) * (Math.PI / 180)}
              />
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

function SummaryLine({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  if (words.length < 3) return <>{text}</>;
  const last = words[words.length - 1];
  const lead = words.slice(0, -1).join(' ');
  return (
    <>
      {lead} <span className="inline-block">{last}</span>
    </>
  );
}

function InFull({ compound }: { compound: Compound }) {
  const paragraphs = compound.body ?? [];
  const fields = compound.fields;
  if (paragraphs.length === 0 && fields.length === 0) {
    return <p>{compound.summary}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {paragraphs.map((paragraph, i) => (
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
      {fields.map((field) => (
        <div key={field.label} className="grid grid-cols-1 gap-1 border-t border-t-[rgb(var(--line-hairline))] pt-3">
          <p className="font-mono text-specimen uppercase tracking-specimen text-tertiary">{field.label}</p>
          <p>{field.value ?? <Pending text="UNKNOWN" />}</p>
        </div>
      ))}
    </div>
  );
}

const CANNABINOID_INDEX = '/education/cannabinoids';

// Longer names first so THCA is not also counted as THC.
const CANNABINOID_TOKENS: { key: string; pattern: RegExp }[] = [
  { key: 'thcp', pattern: /\b(?:thcp|tetrahydrocannabiphorol)\b/gi },
  { key: 'thcv', pattern: /\b(?:thcv|tetrahydrocannabivarin)\b/gi },
  { key: 'thcb', pattern: /\bthcb\b/gi },
  { key: 'thca', pattern: /\b(?:thca|tetrahydrocannabinolic acid)\b/gi },
  { key: 'thc', pattern: /\b(?:thc|tetrahydrocannabinol)\b/gi },
  { key: 'cbdp', pattern: /\bcbdp\b/gi },
  { key: 'cbdva', pattern: /\bcbdva\b/gi },
  { key: 'cbdv', pattern: /\b(?:cbdv|cannabidivarin)\b/gi },
  { key: 'cbdb', pattern: /\bcbdb\b/gi },
  { key: 'cbda', pattern: /\b(?:cbda|cannabidiolic acid)\b/gi },
  { key: 'cbd', pattern: /\b(?:cbd|cannabidiol)\b/gi },
  { key: 'cbcv', pattern: /\b(?:cbcv|cannabichromevarin)\b/gi },
  { key: 'cbca', pattern: /\b(?:cbca|cannabichromenic acid)\b/gi },
  { key: 'cbc', pattern: /\b(?:cbc|cannabichromene)\b/gi },
  { key: 'cbgv', pattern: /\b(?:cbgv|cannabigerovarin)\b/gi },
  { key: 'cbga', pattern: /\b(?:cbga|cannabigerolic acid)\b/gi },
  { key: 'cbg', pattern: /\b(?:cbg|cannabigerol)\b/gi },
  { key: 'cbn', pattern: /\b(?:cbn|cannabinol)\b/gi },
  { key: 'cbe', pattern: /\bcbe\b/gi },
  { key: 'cbl', pattern: /\bcbl\b/gi },
  { key: 'cbt', pattern: /\bcbt\b/gi },
];

function namedCannabinoids(text: string): string[] {
  const hits: { index: number; end: number; key: string }[] = [];
  for (const token of CANNABINOID_TOKENS) {
    for (const match of text.matchAll(token.pattern)) {
      if (match.index === undefined) continue;
      hits.push({ index: match.index, end: match.index + match[0].length, key: token.key });
    }
  }
  hits.sort((a, b) => a.index - b.index || b.end - b.index - (a.end - a.index));
  const found = new Set<string>();
  let cursor = -1;
  for (const hit of hits) {
    if (hit.index < cursor) continue;
    found.add(hit.key);
    cursor = hit.end;
  }
  return [...found];
}

function entryCopy(compound: Compound): string {
  return [
    compound.name,
    compound.abbr ?? '',
    compound.summary,
    ...(compound.body ?? []).map((paragraph) => paragraph.text),
    ...compound.fields.map((field) => `${field.label} ${field.value ?? ''}`),
  ].join('\n');
}

function digDeeperHref(compound: Compound): string {
  if (CANNABINOID_TOKENS.some((token) => token.key === compound.key)) {
    return `${CANNABINOID_INDEX}#${compound.key}`;
  }
  const named = namedCannabinoids(entryCopy(compound));
  // 5-HT1A also contrasts THC. The entry names CBD as the compound that acts at the receptor.
  if (compound.key === '5-ht1a' && named.includes('cbd')) {
    return `${CANNABINOID_INDEX}#cbd`;
  }
  if (named.length === 1) return `${CANNABINOID_INDEX}#${named[0]}`;
  return CANNABINOID_INDEX;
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
        <div className="min-w-0 min-[1200px]:sticky min-[1200px]:top-6">
          <div className="mx-auto w-full min-w-0 max-w-full">
            <WheelGraphic {...wheelProps} />
          </div>
        </div>

        <div
          id={`${baseId}-panel`}
          role="region"
          aria-labelledby={`${baseId}-title`}
          className="min-w-0 max-w-full pr-page-margin-mobile md:pr-page-margin"
          data-wheel-panel={compound.key}
        >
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
            <p className="mt-4 max-w-full text-body-m-m text-secondary min-[900px]:text-body-l">
              <SummaryLine text={compound.summary} />
            </p>
            <div className="mt-6 border-t border-t-[rgb(var(--line-hairline))]">
              <DetailToggle
                label="In full"
                open={openRows.includes('In full')}
                onToggle={() => toggleRow('In full')}
              >
                <InFull compound={compound} />
              </DetailToggle>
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
            <Link
              href={digDeeperHref(compound)}
              className="cedar-underline mt-8 inline-flex min-h-11 w-fit items-center font-mono text-specimen uppercase tracking-specimen text-primary"
            >
              Dig Deeper
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
