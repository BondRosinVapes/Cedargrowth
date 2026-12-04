'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Placeholder } from '@/components/shell/Placeholder';
import { FrameWipe } from '@/components/motion/FrameWipe';
import { PRODUCTS, FORMAT_GROUPS, type Product } from '@/lib/products';
import {
  SOFT_CELL,
  SOFT_FILTER_BASE,
  SOFT_FILTER_OFF,
  SOFT_FILTER_ON,
  SOFT_LABEL,
  SOFT_TILE,
  SOFT_TILE_LINK,
  SOFT_VALUE,
  SOFT_VALUE_MUTED,
} from '@/components/shell/soft';

// The Products index (CG Prompt 11). Two composing chip rows filter by line and
// by input. An active filter narrows the groups rather than reordering them, and
// a product whose line or input is UNKNOWN is excluded from a filtered view
// rather than guessed into one. Each entry renders name plus a mono specimen
// block; no descriptor is written here (they are supplied), no price, no cart,
// no per-entry action. Entries link to their detail page, which is a real route.

const LINE_FILTERS = ['REST', 'RELIEF', 'FOCUS', 'CALM', 'RESTORE'] as const;
const INPUT_FILTERS = ['CURED TRIM', 'FRESH FROZEN'] as const;

// P18: the portal filter-chip look (rounded pill, colour change on hover and
// when pressed). Behaviour is unchanged.
function chipClass(on: boolean): string {
  return `${SOFT_FILTER_BASE} focus-visible:outline-cedar ${on ? SOFT_FILTER_ON : SOFT_FILTER_OFF}`;
}

// A label and value pair as a small soft cell instead of a ruled row.
function SpecRow({
  label,
  value,
  wide = false,
}: {
  label: string;
  value?: string;
  wide?: boolean;
}) {
  return (
    <div className={`${SOFT_CELL} flex min-w-0 flex-col gap-1 ${wide ? 'col-span-2' : ''}`}>
      <dt className={SOFT_LABEL}>{label}</dt>
      <dd className={`break-words ${value ? SOFT_VALUE : SOFT_VALUE_MUTED}`}>
        {value ?? 'UNKNOWN'}
      </dd>
    </div>
  );
}

function Entry({ product, index }: { product: Product; index: number }) {
  return (
    <li className="flex">
      <Link
        href={`/products/${product.slug}`}
        className={`group flex w-full flex-col gap-4 p-3 ${SOFT_TILE_LINK}`}
      >
        <FrameWipe delay={index * 0.08}>
          <Placeholder
            family="specimen plate"
            alt={`Placeholder, specimen plate of ${product.name}`}
            className="aspect-[4/5] rounded-tile"
            label={false}
          />
        </FrameWipe>
        <h3 className="px-2 font-display text-heading-s-m font-medium leading-snug text-primary motion-safe:transition motion-safe:duration-hover group-hover:text-cedar md:text-heading-s">
          {product.name}
        </h3>
        <dl className="grid grid-cols-2 gap-2">
          <SpecRow label="Line" value={product.line} />
          <SpecRow label="Input" value={product.input} />
          <SpecRow label="Format" value={product.spec} wide />
          <SpecRow label="Terpenes" value={product.terpenes} wide />
        </dl>
      </Link>
    </li>
  );
}

export function ProductsGrid() {
  const [lines, setLines] = useState<Set<string>>(new Set());
  const [inputs, setInputs] = useState<Set<string>>(new Set());

  const toggle = (
    set: Set<string>,
    setSet: (s: Set<string>) => void,
    value: string,
  ) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    setSet(next);
  };

  const filtering = lines.size > 0 || inputs.size > 0;

  const matches = (p: Product): boolean => {
    if (lines.size > 0 && !(p.line && lines.has(p.line.toUpperCase()))) return false;
    if (inputs.size > 0 && !(p.input && inputs.has(p.input.toUpperCase()))) return false;
    return true;
  };

  return (
    <div className="flex flex-col gap-12">
      {/* Two composing chip rows */}
      <div className={`${SOFT_TILE} flex flex-col gap-4 p-5 md:p-6`}>
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter by line"
        >
          <span className={`mr-2 ${SOFT_LABEL}`}>Line</span>
          {LINE_FILTERS.map((f) => {
            const on = lines.has(f);
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(lines, setLines, f)}
                className={chipClass(on)}
              >
                {f}
              </button>
            );
          })}
        </div>
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter by input"
        >
          <span className={`mr-2 ${SOFT_LABEL}`}>Input</span>
          {INPUT_FILTERS.map((f) => {
            const on = inputs.has(f);
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(inputs, setInputs, f)}
                className={chipClass(on)}
              >
                {f}
              </button>
            );
          })}
        </div>
      </div>

      {/* Three format groups, in the fixed order. Filtering narrows entries
          within each group; groups keep their place. */}
      {FORMAT_GROUPS.map((group) => {
        const all = PRODUCTS.filter((p) => p.format === group.format);
        const shown = all.filter(matches);
        return (
          <section key={group.format} className="flex flex-col gap-6">
            <h2 className={SOFT_LABEL}>
              {group.label === 'Vape'
                ? 'Vapes'
                : group.label === 'Infused pre-roll'
                  ? 'Infused pre-rolls'
                  : 'Gummies'}
            </h2>
            {shown.length > 0 ? (
              <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 md:grid-cols-3">
                {shown.map((product, i) => (
                  <Entry key={product.slug} product={product} index={i} />
                ))}
              </ul>
            ) : (
              <p className={`${SOFT_CELL} ${SOFT_VALUE_MUTED}`}>
                {filtering
                  ? 'No products carry this filter yet'
                  : 'None'}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
