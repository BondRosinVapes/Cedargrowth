import { ArrowRight } from 'lucide-react';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { Rise } from '@/components/motion/Rise';
import { home } from '@/content/home';

// Intrinsic size of the splash device files (207 by 800, transparent).
const DEVICE_WIDTH = 207;
const DEVICE_HEIGHT = 800;

export function BondBrand() {
  const bond = home.bond;

  return (
    <section aria-labelledby="bond-brand" className="overflow-x-clip bg-bone py-16 md:py-24 lg:py-32">
      <div className="mx-auto grid max-w-content items-center gap-12 px-page-margin-mobile md:px-page-margin lg:grid-cols-12 lg:gap-16">
        <div className="flex flex-col items-start gap-6 lg:col-span-5">
          <Rise className="bond-rise">
            <Eyebrow>{bond.eyebrow}</Eyebrow>
          </Rise>
          <Rise className="bond-rise" delay={0.06}>
            <h2
              id="bond-brand"
              className="font-display text-display-l-m text-primary md:text-display-l lg:text-display-xl"
            >
              {bond.wordmark}
            </h2>
          </Rise>
          <Rise className="bond-rise" delay={0.1}>
            <p className="max-w-editorial text-body-m-m text-primary md:text-body-l">
              {bond.body}
            </p>
          </Rise>
          <Rise className="bond-rise" delay={0.14}>
            <p className="max-w-editorial text-caption-m text-secondary md:text-caption">
              {bond.note}
            </p>
          </Rise>
          <Rise className="bond-rise" delay={0.18}>
            <a
              className="cg-btn group self-start"
              href={bond.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {bond.cta}
              <ArrowRight
                size={16}
                strokeWidth={1.5}
                aria-hidden="true"
                className="transition-transform duration-hover ease-cedar group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              />
            </a>
          </Rise>
        </div>

        <ul
          aria-label="The Bond collection"
          className="flex min-w-0 snap-x snap-mandatory gap-4 overflow-x-auto pb-2 md:grid md:grid-cols-3 md:overflow-visible md:pb-0 lg:col-span-7"
        >
          {bond.products.map((product, index) => (
            <li key={product.name} className="w-[78%] shrink-0 snap-start md:w-auto md:min-w-0">
              <Rise className="bond-rise h-full" delay={0.12 + index * 0.06}>
                <figure className="bond-card flex h-full flex-col gap-4">
                  <div className="flex h-72 items-end justify-center border border-hairline bg-parchment px-4 pb-6 pt-8 md:h-80 lg:h-[28rem]">
                    <picture>
                      <source srcSet={product.avif} type="image/avif" />
                      <img
                        src={product.webp}
                        alt={product.alt}
                        width={DEVICE_WIDTH}
                        height={DEVICE_HEIGHT}
                        loading="lazy"
                        decoding="async"
                        className="h-56 w-auto md:h-64 lg:h-96"
                      />
                    </picture>
                  </div>
                  <figcaption className="text-center font-mono text-specimen-m text-secondary md:text-specimen">
                    {product.name}
                  </figcaption>
                </figure>
              </Rise>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
