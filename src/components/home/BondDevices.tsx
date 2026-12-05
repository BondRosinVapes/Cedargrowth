'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Rise } from '@/components/motion/Rise';
import { home } from '@/content/home';

const DEVICE_WIDTH = 207;
const DEVICE_HEIGHT = 800;

type Product = (typeof home.bond.products)[number];

export function BondDevices({ products }: { products: readonly Product[] }) {
  const scroller = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>('[data-bond-device]')];
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const index = Number((visible.target as HTMLElement).dataset.bondDevice);
        if (!Number.isNaN(index)) setActive(index);
      },
      { root, threshold: [0.55, 0.8] },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [products]);

  function show(index: number) {
    const root = scroller.current;
    const item = root?.querySelector<HTMLElement>(`[data-bond-device="${index}"]`);
    if (!item) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    item.scrollIntoView({
      inline: 'start',
      block: 'nearest',
      behavior: reduce ? 'auto' : 'smooth',
    });
  }

  return (
    <div className="min-w-0 lg:col-span-7">
      <ul
        ref={scroller}
        id="bond-devices"
        aria-label="The Bond collection"
        className="-mr-page-margin-mobile flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 pr-page-margin-mobile md:mr-0 md:grid md:grid-cols-3 md:items-end md:overflow-visible md:pr-0 md:pb-0"
      >
        {products.map((product, index) => (
          <li
            key={product.name}
            data-bond-device={index}
            className="w-max shrink-0 snap-start md:w-auto md:min-w-0"
          >
            <Rise className="bond-rise h-full" delay={0.12 + index * 0.06}>
              <figure className="bond-card flex h-full w-[13.5rem] flex-col items-center gap-4 md:w-auto">
                <div className="bond-stage">
                  <Link
                    href="/products#bond-vapes"
                    aria-label={`See ${product.name} on the products page`}
                    className="inline-block border-0 bg-transparent p-0 text-inherit no-underline shadow-none hover:border-0 hover:bg-transparent hover:text-inherit hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar"
                  >
                    <picture>
                      <source srcSet={product.avif} type="image/avif" />
                      <img
                        src={product.webp}
                        alt={product.alt}
                        width={DEVICE_WIDTH}
                        height={DEVICE_HEIGHT}
                        loading="lazy"
                        decoding="async"
                        className="bond-device h-64 w-auto md:h-64 lg:h-96"
                      />
                    </picture>
                  </Link>
                </div>
                <figcaption className="text-center font-mono text-specimen-m text-secondary md:text-specimen">
                  {product.name}
                </figcaption>
              </figure>
            </Rise>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-start gap-1 md:hidden" role="group" aria-label="Bond devices">
        {products.map((product, index) => (
          <button
            key={product.name}
            type="button"
            aria-current={index === active ? 'true' : undefined}
            aria-controls="bond-devices"
            aria-label={`${product.name}, ${index + 1} of ${products.length}`}
            onClick={() => show(index)}
            className="inline-flex h-11 w-11 items-center justify-center"
          >
            <span
              aria-hidden="true"
              className={`block h-2 w-2 ${index === active ? 'bg-ink' : 'bg-ink/30'}`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
