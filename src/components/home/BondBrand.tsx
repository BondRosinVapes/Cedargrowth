import { ArrowRight } from 'lucide-react';
import { Rise } from '@/components/motion/Rise';
import { BondDevices } from '@/components/home/BondDevices';
import { home } from '@/content/home';

export function BondBrand() {
  const bond = home.bond;

  return (
    <section aria-labelledby="bond-brand" className="overflow-x-clip bg-parchment pt-8 pb-16 md:pt-10 md:pb-24 lg:pt-12 lg:pb-32">
      <div className="mx-auto grid max-w-content items-start gap-12 px-page-margin-mobile md:px-page-margin lg:grid-cols-12 lg:gap-16">
        <div className="flex flex-col items-start gap-6 lg:col-span-5">
          <Rise className="bond-rise">
            <p className="font-sans text-eyebrow-m font-medium uppercase text-secondary md:text-eyebrow">
              {bond.eyebrow}
            </p>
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

        <BondDevices products={bond.products} />
      </div>
    </section>
  );
}
