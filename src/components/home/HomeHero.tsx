'use client';

import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { HeroVideo } from '@/components/home/HeroVideo';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { home } from '@/content/home';
import { ANNOUNCEMENT } from '@/lib/site';

// Below 768px the video frame is 28rem so the phone is not all picture.
// From the md breakpoint up it is the locked 82vh frame. The headline stays
// three lines, and the certificate line is a band on the bottom edge.
export function HomeHero() {
  return (
    <section className="relative flex min-h-[28rem] flex-col justify-end overflow-hidden bg-ink md:min-h-[82vh]">
      <div className="absolute inset-0 h-full w-full">
        <HeroVideo
          src={home.hero.videoSrc}
          poster={home.hero.poster}
          posterWebp={home.hero.posterWebp}
          posterAvif={home.hero.posterAvif}
          className="h-full w-full object-cover object-[50%_50%]"
        />
      </div>
      {/* One feathered veil. Phone fades from ink at the certificate band
          up to clear at 60 percent of the frame. From md up an ellipse sits
          on the lower left and is clear by 55 percent of the width and 50
          percent of the height, still ink where it meets the band. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgb(28_27_25/0.8)_0%,rgb(28_27_25/0.8)_9%,transparent_60%)] md:bg-[radial-gradient(ellipse_55%_50%_at_0%_100%,rgb(28_27_25/0.78)_0%,rgb(28_27_25/0.7)_16%,transparent_100%)]"
      />
      <div className="relative mx-auto flex w-full max-w-content flex-col justify-end px-page-margin-mobile pb-8 pt-4 md:px-page-margin md:pt-5 xl:pt-6">
        <div className="flex max-w-editorial flex-col gap-3 md:gap-4">
          <Rise delay={0.2}>
            <Eyebrow tone="inverse" className="!text-inverse max-md:text-[13px] [text-shadow:0_0_1px_rgb(28_27_25),0_0_2px_rgb(28_27_25),0_0_4px_rgb(28_27_25),0_0_8px_rgb(28_27_25),0_0_14px_rgb(28_27_25_/_0.95)]">{home.hero.eyebrow}</Eyebrow>
          </Rise>
          <h1 className="font-display text-[clamp(34px,calc((100vw-2.5rem)*0.11),44px)] leading-[1.08] md:text-[48px] md:leading-[1.08] xl:text-display-xl xl:leading-[1.05] text-inverse [text-shadow:0_1px_2px_rgb(28_27_25_/_0.7),0_0_16px_rgb(28_27_25_/_0.6)]">
            {home.hero.headlineLines.map((line, index) => (
              <LineReveal key={line} text={line} delay={0.32 + index * 0.08} className="whitespace-nowrap" />
            ))}
          </h1>
          <Rise delay={0.64}>
            <p className="text-pretty text-body-l-m leading-snug text-inverse/90 md:text-body-m xl:text-body-l xl:leading-normal [text-shadow:0_1px_2px_rgb(28_27_25_/_0.75),0_0_14px_rgb(28_27_25_/_0.65)]">
              {home.hero.body}
            </p>
          </Rise>
          <Rise delay={0.8}>
            <div>
              <ButtonLink
                href="/method"
                variant="outline"
                tone="inverse"
                className="!border-inverse !text-bone bg-ink/25 backdrop-blur-sm hover:!bg-inverse hover:!text-primary"
              >
                {home.hero.cta}
              </ButtonLink>
            </div>
          </Rise>
        </div>
      </div>
      <p className="relative border-t border-hairline-inverse bg-ink px-page-margin-mobile py-2 text-center text-caption-m text-inverse/70 md:px-page-margin md:text-caption">
        {ANNOUNCEMENT}
      </p>
    </section>
  );
}
