import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { Chip } from '@/components/sales/ui';
import { BTN_BASE, LINK_BTN_QUIET, TYPE } from '@/components/sales/look';
import { SOFT_CELL, SOFT_LABEL, SOFT_TILE } from '@/components/shell/soft';
import { LINES, PIGMENT_MARK } from '@/lib/lines';
import { showcase } from '@/content/products-showcase';

// The /products showcase (P19), in the portal bento look: rounded tiles with a
// soft shadow and a lift on hover, chips, the TYPE scale and the BTN roles. All
// copy comes from content/products-showcase.ts. No price, no purchase action.

const TILE_HOVER =
  'motion-safe:transition motion-safe:duration-hover motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift';

type BondProduct = (typeof showcase.releasing.products)[number];

function BondTile({ product }: { product: BondProduct }) {
  const r = showcase.releasing;
  return (
    <li className="flex">
      <article className={`group flex w-full flex-col gap-5 p-3 ${SOFT_TILE} ${TILE_HOVER}`}>
        <div className="relative aspect-[3/4] overflow-hidden rounded-tile bg-ink">
          {/* Bond's own published mood image and device image, saved locally. */}
          <Image
            src={product.mood}
            alt=""
            fill
            sizes="(min-width: 768px) 33vw, 100vw"
            className="object-cover motion-safe:transition-transform motion-safe:duration-hover motion-safe:group-hover:scale-105"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-ink/25" />
          <a
            href={product.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View ${product.name} on bondvapes.com`}
            className="absolute inset-y-[7%] left-1/2 block h-[86%] w-auto max-w-none -translate-x-1/2 border-0 bg-transparent p-0 text-inherit no-underline shadow-none motion-safe:transition-transform motion-safe:duration-hover motion-safe:group-hover:-translate-y-1 hover:border-0 hover:bg-transparent hover:text-inherit hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar"
          >
            <Image
              src={product.device}
              alt={product.alt}
              width={412}
              height={1600}
              sizes="140px"
              className="h-full w-auto max-w-none"
            />
          </a>
          <span className="absolute left-3 top-3 rounded-pill bg-ink/70 px-3 py-1 text-caption font-medium text-inverse">
            {product.number}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-4 px-2 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="cedar">{r.chip}</Chip>
            <Chip tone="neutral" dot={false}>
              {r.meta}
            </Chip>
          </div>
          <h3 className={TYPE.title}>{product.name}</h3>
          <p className={TYPE.body}>{product.description}</p>
          <div className={`${SOFT_CELL} flex flex-col gap-1`}>
            <span className={SOFT_LABEL}>{r.aromaLabel}</span>
            <span className={TYPE.bodyStrong}>{product.aroma}</span>
          </div>
          <a
            href={product.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${r.linkLabel}: ${product.name}`}
            className={`mt-auto self-start ${BTN_BASE} ${LINK_BTN_QUIET}`}
          >
            {r.linkLabel}
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          </a>
        </div>
      </article>
    </li>
  );
}

export function BondReleasing() {
  const r = showcase.releasing;
  return (
    <section className="bg-bone py-16 md:py-24">
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="flex max-w-editorial flex-col gap-6">
          <Eyebrow>{r.eyebrow}</Eyebrow>
          <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
            {r.headline}
          </h2>
          <p className="text-body-m-m md:text-body-l text-secondary">{r.lede}</p>
        </div>
        <ul className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          {r.products.map((p) => (
            <BondTile key={p.key} product={p} />
          ))}
        </ul>

        <div className={`mt-4 flex flex-col gap-4 p-6 md:p-8 ${SOFT_TILE}`}>
          <h3 className={TYPE.title}>{r.standardHeading}</h3>
          <dl className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-5">
            {r.standard.map((s) => (
              <div key={s.label} className={`${SOFT_CELL} flex min-w-0 flex-col gap-1`}>
                <dt className={SOFT_LABEL}>{s.label}</dt>
                <dd className={TYPE.bodyStrong}>{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={`mt-4 flex flex-col gap-3 p-6 md:p-8 ${SOFT_TILE}`}>
          <h3 className={TYPE.label}>{r.noticesHeading}</h3>
          <ul className="flex flex-col gap-2">
            {r.notices.map((n) => (
              <li key={n} className={TYPE.meta}>
                {n}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function ComingSoon() {
  const c = showcase.comingSoon;
  return (
    <section className="bg-parchment py-16 md:py-24">
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="flex max-w-editorial flex-col gap-6">
          <Eyebrow>{c.eyebrow}</Eyebrow>
          <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
            {c.headline}
          </h2>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className={`flex flex-col items-start gap-4 p-6 md:p-8 ${SOFT_TILE} ${TILE_HOVER}`}>
            <Chip tone="attention">{c.chip}</Chip>
            <h3 className={TYPE.title}>{c.name}</h3>
            <p className={TYPE.body}>{c.line}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Pipeline() {
  const p = showcase.pipeline;
  return (
    <section className="bg-bone py-16 md:py-24">
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="flex max-w-editorial flex-col gap-6">
          <Eyebrow>{p.eyebrow}</Eyebrow>
          <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
            {p.headline}
          </h2>
          <p className="text-body-m-m md:text-body-l text-secondary">{p.line}</p>
        </div>
        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {LINES.map((line) => (
            <li key={line.key} className="flex">
              <div className={`flex w-full flex-col items-start gap-4 p-6 ${SOFT_TILE} ${TILE_HOVER}`}>
                <div
                  className={`h-1.5 w-12 rounded-pill ${PIGMENT_MARK[line.pigment]}`}
                  aria-hidden="true"
                />
                <h3 className={TYPE.title}>{line.name}</h3>
                <Chip tone="attention">{p.chip}</Chip>
                <div className="flex flex-wrap gap-2">
                  {p.formats.map((f) => (
                    <Chip key={f} tone="neutral" dot={false}>
                      {f}
                    </Chip>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
