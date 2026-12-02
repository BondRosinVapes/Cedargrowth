import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { home } from '@/content/home';

// Home Section A, the two inputs band. The header keeps the existing copy.
// Under it, two tall plates follow the numbered-card pattern: an ink field,
// a light numeral on its lower edge, then a serif title, a muted body, and
// the mono specimen line. No still in the repo shows dried and cured sugar
// trim or fresh frozen whole plant (the trim asset is a video, and the other
// photographs are later steps), so both fields stay a plain ink surface.
// Square corners, no shadow. One column below 768, two columns from there.
// The plates rise 100ms apart. Reduced motion keeps the shared reveal off.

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
                  <div className="relative aspect-[3/4] bg-ink">
                    <span
                      aria-hidden="true"
                      className="absolute bottom-4 left-5 font-display text-display-l text-bone md:bottom-6 md:left-6 md:text-display-xl"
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
