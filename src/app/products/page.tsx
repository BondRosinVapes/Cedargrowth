import type { Metadata } from 'next';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { LineReveal } from '@/components/motion/LineReveal';
import { BondPrerollBanner } from '@/components/products/BondPrerollBanner';
import { HeroLoopMedia } from '@/components/products/HeroLoopMedia';
import { BondReleasing, Pipeline } from '@/components/products/ProductsShowcase';
import { SOFT_TILE } from '@/components/shell/soft';
import { showcase } from '@/content/products-showcase';

export const metadata: Metadata = {
  title: showcase.meta.title,
  description: showcase.meta.description,
};

// The Products page (P19): what is on. Three sections, in order: the three Bond
// vapes coming soon, the Bond pre-roll banner, and the CedarGrowth pipeline
// (names and formats only). The Where to buy tile and the age gate and footer
// warnings from the site shell are unchanged. The product detail pages at
// /products/[slug] are real routes and are untouched.
export default function ProductsPage() {
  return (
    <>
      <section className="relative flex flex-col overflow-hidden bg-parchment py-16 md:py-32 lg:min-h-[560px] lg:flex-row lg:items-center lg:py-16">
        <link
          rel="preload"
          as="image"
          href="/media/products-hero/poster-720.avif"
          type="image/avif"
          media="(max-width: 767px)"
          fetchPriority="high"
        />
        <link
          rel="preload"
          as="image"
          href="/media/products-hero/poster-1080.avif"
          type="image/avif"
          media="(min-width: 768px)"
          fetchPriority="high"
        />
        <div className="relative z-10 order-2 mx-auto w-full max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="flex max-w-editorial flex-col gap-6">
            <div className="flex items-baseline justify-between gap-4">
              <Eyebrow>{showcase.hero.eyebrow}</Eyebrow>
              <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-primary lg:hidden">
                CONCEPT RENDER
              </p>
            </div>
            <LineReveal
              text={showcase.hero.headline}
              className="font-display text-display-l-m md:text-display-xl text-primary"
            />
            <p className="text-body-m-m md:text-body-l text-secondary">{showcase.hero.body}</p>
          </div>
        </div>
        <HeroLoopMedia />
        <p className="pointer-events-none absolute bottom-6 right-6 z-10 hidden font-mono text-[11px] uppercase tracking-[0.04em] text-primary lg:block">
          CONCEPT RENDER
        </p>
      </section>

      <BondReleasing />
      <BondPrerollBanner />
      <Pipeline />

      <section className="bg-parchment py-16 md:py-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className={`${SOFT_TILE} flex flex-col gap-6 p-6 md:p-10`}>
            <Eyebrow>Where to buy</Eyebrow>
            <p className="text-body-m-m md:text-body-l text-secondary max-w-editorial">
              CedarGrowth does not sell directly. Find the nearest licensed
              dispensary that carries these products.
            </p>
            <div>
              <ButtonLink href="/find" variant="outline">
                Find these products
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
