import type { Metadata } from 'next';
import Image from 'next/image';
import { Placeholder } from '@/components/shell/Placeholder';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { BatchTeaser } from '@/components/home/BatchTeaser';
import { HomeHero } from '@/components/home/HomeHero';
import { IntroReveal } from '@/components/home/IntroReveal';
import { PureByDesign } from '@/components/home/PureByDesign';
import { BondBrand } from '@/components/home/BondBrand';
import { BondNo1Film } from '@/components/home/BondNo1Film';
import { TwoInputsBand } from '@/components/home/TwoInputsBand';
import { TeamSection } from '@/components/home/TeamSection';
import { Rise } from '@/components/motion/Rise';
import { RuleDraw } from '@/components/motion/RuleDraw';
import { Counter } from '@/components/motion/Counter';
import { FrameWipe } from '@/components/motion/FrameWipe';
import { ABSENCES } from '@/lib/lines';
import { MOTION } from '@/lib/motion';
import { SITE_URL } from '@/lib/site';
import { home } from '@/content/home';

// Home page metadata (spec Section C item 2). Title is absolute so it does
// not run through the root layout's "%s, CedarGrowth Organics" template.
// The Open Graph image is a documented placeholder path, not a real asset:
// see task-4-report.md for the outstanding-asset note.
export const metadata: Metadata = {
  title: { absolute: home.meta.title },
  description: home.meta.description,
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: home.meta.title,
    description: home.meta.description,
    url: SITE_URL,
    siteName: home.meta.title,
    type: 'website',
    images: [
      {
        url: `${SITE_URL}${home.meta.ogImagePath}`,
        width: 1200,
        height: 630,
        alt: home.meta.ogImageAlt,
      },
    ],
  },
};

function AbsenceFigures({
  item,
  index,
}: {
  item: (typeof ABSENCES)[number];
  index: number;
}) {
  return (
    <>
      <Counter
        mode="countDown"
        from={item.ceiling}
        to={0}
        pad={1}
        ariaHidden
        delay={MOTION.duration.slow + index * MOTION.stagger}
        className="font-mono text-data text-inverse/50"
      />
      <Rise
        delay={MOTION.duration.slow + index * MOTION.stagger + MOTION.duration.fast}
        className="text-body-l-m text-inverse md:text-body-l"
      >
        {item.label}
      </Rise>
    </>
  );
}

export default function HomePage() {
  return (
    <>
      <HomeHero />
      <PureByDesign />

      {/* Block 2, position statement. SectionHeader wraps `sub` in a <p>, so
          Rise (which renders a div) cannot go through that prop without
          nesting a div inside a p (invalid HTML, hydration mismatch). This
          block is inlined with SectionHeader's own default classes
          (as="h2", align="center", tone="light") so the body copy can be a
          Rise div directly. */}
      <IntroReveal
        headline={home.position.headline}
        sub={home.position.sub}
        detail={home.position.subDetail}
      />

      <BondBrand />

      {/* Section A, the process band */}
      <TwoInputsBand />

      {/* Block 4, the five absences. Below 768 the five cards travel right to
          left in one continuous loop. At 768 and up they stay five columns:
          the 4 interior verticals draw together (RuleDraw, 720ms), then the
          counters count down from their ceiling to 0 staggered 80ms apart,
          and each label rises 240ms after its own counter starts. */}
      <section className="bg-ink md:pb-6">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow tone="inverse" className="mb-8">
            The CedarGrowth solventless line.
          </Eyebrow>
          <div className="relative hidden md:block">
            <ul className="grid grid-cols-5 border-t border-b border-hairline-inverse">
              {ABSENCES.map((item, index) => (
                <li
                  key={item.label}
                  className="flex flex-col items-center justify-center gap-3 border-b-0 px-6 py-8 text-center"
                >
                  <AbsenceFigures item={item} index={index} />
                </li>
              ))}
            </ul>
            {/* Exactly 4 interior verticals for the 5 cells. The grid has no
                gap, so each rule sits flush on a column boundary. */}
            <div
              className="pointer-events-none absolute inset-0 grid grid-cols-5"
              aria-hidden="true"
            >
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="relative" style={{ gridColumnStart: i + 1 }}>
                  <RuleDraw
                    axis="y"
                    duration={MOTION.duration.slow}
                    className="absolute right-0 top-0 h-full w-px bg-hairline-inverse"
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="md:hidden">
            <div
              className="min-w-0 max-w-full overflow-hidden pb-6 motion-reduce:hidden"
              role="region"
              aria-label="The CedarGrowth solventless line"
            >
              <ul className="absence-marquee flex w-max">
                {ABSENCES.map((item, index) => (
                  <li
                    key={item.label}
                    className="mr-4 flex w-[65vw] shrink-0 flex-col items-center justify-center gap-4 rounded-tile border border-hairline-inverse px-6 py-8 text-center"
                  >
                    <AbsenceFigures item={item} index={index} />
                  </li>
                ))}
                {ABSENCES.map((item) => (
                  <li
                    key={`${item.label}-loop`}
                    aria-hidden="true"
                    className="mr-4 flex w-[65vw] shrink-0 flex-col items-center justify-center gap-4 rounded-tile border border-hairline-inverse px-6 py-8 text-center"
                  >
                    <span className="font-mono text-data text-inverse/50">0</span>
                    <span className="text-body-l-m text-inverse">{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="hidden border-t border-hairline-inverse pb-6 motion-reduce:grid">
              {ABSENCES.map((item, index) => (
                <li
                  key={item.label}
                  className="flex flex-col items-center justify-center gap-3 border-b border-hairline-inverse py-8 text-center"
                >
                  <AbsenceFigures item={item} index={index} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <BondNo1Film film={home.bondFilm} />

      {/* Block 6, transparency band */}
      <section className="bg-ink py-16 md:py-24">
        <div className="mx-auto grid max-w-content grid-cols-1 gap-8 px-page-margin-mobile md:grid-cols-2 md:items-end md:px-page-margin">
          <div className="flex flex-col gap-4">
            <Eyebrow tone="inverse">{home.transparency.eyebrow}</Eyebrow>
            <p className="max-w-editorial text-body-l-m md:text-body-l text-inverse">
              {home.transparency.body}
            </p>
          </div>
          <BatchTeaser />
        </div>
      </section>

      {/* Block 5, the DNA test. The kit bleeds off the left edge and fades toward the copy. */}
      <section className="relative overflow-hidden bg-parchment lg:h-[540px]">
        <div className="cg-traits-mask pointer-events-none relative -mb-8 h-72 w-full md:h-80 lg:absolute lg:inset-y-0 lg:left-0 lg:mb-0 lg:h-full lg:w-[52%]">
          {home.placeholders.dna.image ? (
            <Image
              src={home.placeholders.dna.image}
              alt={home.placeholders.dna.alt}
              fill
              sizes="(min-width: 1024px) 52vw, 100vw"
              className="object-cover object-[center_28%] lg:object-[center_42%]"
            />
          ) : (
            <Placeholder
              family={home.placeholders.dna.family}
              alt={home.placeholders.dna.alt}
              className="h-full w-full"
            />
          )}
        </div>
        <div className="relative z-10 mx-auto flex w-full max-w-content items-center px-page-margin-mobile pb-16 md:px-page-margin md:pb-20 lg:h-full lg:pb-0">
          <div className="flex w-full flex-col items-start gap-6 lg:ml-auto lg:w-[48%] lg:max-w-editorial">
            <Eyebrow>{home.dna.eyebrow}</Eyebrow>
            <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
              {home.dna.headline}
            </h2>
            <p className="max-w-editorial text-body-m-m md:text-body-l text-secondary">
              {home.dna.body}
            </p>
            <ButtonLink href="/dna" variant="ghost">
              {home.dna.cta}
            </ButtonLink>
          </div>
        </div>
        <style>{`
          .cg-traits-mask {
            -webkit-mask-image: linear-gradient(to bottom, #000 45%, transparent 92%);
            mask-image: linear-gradient(to bottom, #000 45%, transparent 92%);
          }
          @media (min-width: 1024px) {
            .cg-traits-mask {
              -webkit-mask-image: linear-gradient(to left, transparent 0%, #000 38%);
              mask-image: linear-gradient(to left, transparent 0%, #000 38%);
            }
          }
        `}</style>
      </section>

      {/* Section B, the team section */}
      <TeamSection />

      {/* Manufacturing partners, between the people cards and research */}
      <section className="bg-ink py-16 md:py-40">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="flex max-w-editorial flex-col gap-6">
            <Eyebrow className="!text-bone/80">{home.partners.eyebrow}</Eyebrow>
            <h2 className="font-display text-heading-m-m text-bone md:text-heading-m">
              {home.partners.headline}
            </h2>
            <Rise>
              <p className="text-body-l-m text-bone/80 md:text-body-l">{home.partners.body}</p>
            </Rise>
            <a
              href={home.partners.href}
              className="inline-flex min-h-11 items-center self-start font-sans text-body-m-m text-bone underline underline-offset-4 hover:text-bone/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bone md:text-body-l"
            >
              {home.partners.linkLabel}
            </a>
          </div>
        </div>
      </section>

      {/* Block 7, research teaser */}
      <section className="bg-parchment py-16 md:py-40">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="flex flex-col gap-6">
            <Eyebrow>{home.research.eyebrow}</Eyebrow>
            <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
              {home.research.headline}
            </h2>
            {/* Single empty-state row (no published research entries exist
                in content yet, so there is no repeating list of dated
                items and no date field to run through Resolve). The
                border-t moves off the div and onto its own RuleDraw so the
                hairline draws instead of appearing static. */}
            <div className="pb-8">
              <RuleDraw delay={0} className="h-px w-full bg-hairline" />
              <Rise delay={0} className="pt-8">
                <p className="text-body-m-m md:text-body-m text-tertiary">
                  {home.research.emptyNote}
                </p>
              </Rise>
            </div>
            <ButtonLink href="/education" variant="ghost">
              {home.research.cta}
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Block 8, find */}
      <section className="relative overflow-hidden bg-bone">
        <div className="mx-auto grid max-w-content grid-cols-1 items-center gap-10 px-page-margin-mobile py-16 md:grid-cols-2 md:gap-16 md:px-page-margin md:py-40">
          <div className="order-2 flex flex-col items-start gap-6 md:order-1">
            <Eyebrow>{home.find.eyebrow}</Eyebrow>
            <Rise delay={0}>
              <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
                {home.find.headline}
              </h2>
            </Rise>
            <Rise delay={0.16}>
              <ButtonLink href="/find" variant="outline">
                {home.find.cta}
              </ButtonLink>
            </Rise>
          </div>
          {/* Same border approach as the five-lines cards: border moves onto
              FrameWipe's className, Placeholder's internal border dropped via
              bordered={false} so the wipe reveals it once instead of
              doubling it. */}
          <FrameWipe className="order-1 aspect-[4/3] border border-hairline md:order-2">
            <Placeholder
              family={home.placeholders.find.family}
              alt={home.placeholders.find.alt}
              className="h-full w-full"
              bordered={false}
            />
          </FrameWipe>
        </div>
      </section>
    </>
  );
}
