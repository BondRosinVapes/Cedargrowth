import Image from 'next/image';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { home } from '@/content/home';

// Still from the sugar trim method video at 1.00s, cropped to the plate.
// The fresh frozen card has no still, so it stays an ink field.
const DRIED_TRIM = {
  avif: '/inputs/dried-sugar-trim.avif',
  webp: '/inputs/dried-sugar-trim.webp',
  alt: 'Dried and cured sugar trim',
};

// Home Section A, the two inputs band. The header keeps the existing copy.
// Under it, two tall plates follow the numbered-card pattern: a field, a
// light numeral on its lower edge, then a serif title, a muted body, and
// the mono specimen line. Card 01 carries the trim still. An ink scrim
// covers the lower part of that photo so the bone numeral stays legible.
// Card 02 stays a plain ink surface. Square corners, no shadow. One column
// below 768, two columns from there. The plates rise 100ms apart. Reduced
// motion keeps the shared reveal off.

export function TwoInputsBand() {
  return (
    <section className="bg-parchment py-16 md:py-24">
      <div className="mx-auto flex max-w-content flex-col gap-12 px-page-margin-mobile md:gap-16 md:px-page-margin">
        <div className="flex max-w-editorial flex-col items-start gap-6">
          <Eyebrow>{home.twoInputs.eyebrow}</Eyebrow>
          <h2 className="font-display text-heading-m-m text-primary md:text-heading-m">
            <LineReveal text={home.twoInputs.headline} />
          </h2>
          <p className="text-body-m-m text-secondary md:text-body-l">
            {home.twoInputs.body}
          </p>
          <ButtonLink href="/method" variant="ghost">
            {home.twoInputs.cta}
          </ButtonLink>
        </div>
        <ol className="grid list-none grid-cols-1 gap-10 md:grid-cols-2 md:gap-gutter">
          {home.twoInputs.entries.map((entry, index) => {
            const numeral = String(index + 1).padStart(2, '0');
            return (
              <li key={entry.heading} className="min-w-0">
                <Rise delay={index * 0.1} className="flex flex-col [--cg-dur:360ms]">
                  <div className="relative aspect-[3/4] overflow-hidden bg-ink">
                    {index === 0 ? (
                      <picture className="absolute inset-0">
                        <source srcSet={DRIED_TRIM.avif} type="image/avif" />
                        <Image
                          src={DRIED_TRIM.webp}
                          alt={DRIED_TRIM.alt}
                          fill
                          sizes="(min-width: 768px) calc((min(100vw, 1280px) - 8rem - 1.5rem) / 2), calc(100vw - 2.5rem)"
                          className="object-cover"
                        />
                      </picture>
                    ) : null}
                    {index === 0 ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-ink/90 to-transparent"
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-4 left-5 z-10 font-display text-display-l text-bone md:bottom-6 md:left-6 md:text-display-xl"
                    >
                      {numeral}
                    </span>
                  </div>
                  <h3 className="mt-6 font-display text-heading-m-m text-primary md:text-heading-m">
                    {entry.heading}
                  </h3>
                  <p className="mt-3 text-body-m-m text-secondary md:text-body-m">
                    {entry.body}
                  </p>
                  <p className="mt-3 font-mono text-specimen uppercase tracking-specimen text-tertiary">
                    {entry.specimen}
                  </p>
                </Rise>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
