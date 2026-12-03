import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { InputPlateVideo } from '@/components/home/InputPlateVideo';
import { home } from '@/content/home';

// Titles name the four plates. Bodies use only sentences already in the
// method page, the home inputs copy, or the FAQ. Every plate needs the ink
// scrim: bone type fails on the bright lower edge of each loop.
const STAGES: {
  title: string;
  body: string;
  media: { mp4: string; webm: string; poster: string };
}[] = [
  {
    title: 'Fresh frozen',
    body: 'Whole plant taken to freezing within hours. Fresh frozen keeps the aromatics that drying takes away.',
    media: {
      mp4: '/inputs/stage-01-fresh-frozen.mp4',
      webm: '/inputs/stage-01-fresh-frozen.webm',
      poster: '/inputs/stage-01-fresh-frozen.webp',
    },
  },
  {
    title: 'Ice water',
    body: 'The trim is agitated in ice water. Cold keeps the resin heads intact and brittle so they separate cleanly.',
    media: {
      mp4: '/inputs/stage-02-ice-water.mp4',
      webm: '/inputs/stage-02-ice-water.webm',
      poster: '/inputs/stage-02-ice-water.webp',
    },
  },
  {
    title: 'The press',
    body: 'The dried hash is pressed between heated plates, held to a stated temperature and pressure window.',
    media: {
      mp4: '/inputs/stage-03-press.mp4',
      webm: '/inputs/stage-03-press.webm',
      poster: '/inputs/stage-03-press.webp',
    },
  },
  {
    title: 'Tested',
    body: 'Every batch is sent to an independent laboratory. Nothing ships before its Certificate of Analysis is complete.',
    media: {
      mp4: '/inputs/stage-04-tested.mp4',
      webm: '/inputs/stage-04-tested.webm',
      poster: '/inputs/stage-04-tested.webp',
    },
  },
];

// Home Section A. The header is the Bond way line, then four numbered plates.
// Under them, four numbered plates: one column on a phone, two by two from
// 768, four across from 1024. Square corners, no shadow. The plates rise
// 100ms apart. Reduced motion keeps the shared reveal off and holds each poster.

export function TwoInputsBand() {
  return (
    <section className="bg-ink py-16 md:py-24">
      <div className="mx-auto flex max-w-content flex-col gap-12 px-page-margin-mobile md:gap-16 md:px-page-margin">
        <div className="flex max-w-editorial flex-col items-start gap-6">
          <Eyebrow className="!text-bone">{home.twoInputs.eyebrow}</Eyebrow>
          <h2 className="font-display text-heading-m-m text-bone md:text-heading-m">
            <LineReveal text={home.twoInputs.headline} />
          </h2>
          <p className="text-body-m-m text-bone/80 md:text-body-l">
            {home.twoInputs.body}
          </p>
          <ButtonLink
            href="https://www.bondvapes.com/about"
            variant="ghost"
            target="_blank"
            rel="noopener"
            className="!text-bone focus-visible:!outline-bone"
          >
            {home.twoInputs.cta}
          </ButtonLink>
        </div>
        <ol className="grid list-none grid-cols-1 gap-10 md:grid-cols-2 md:gap-gutter lg:grid-cols-4">
          {STAGES.map((stage, index) => {
            const numeral = String(index + 1).padStart(2, '0');
            return (
              <li key={stage.title} className="min-w-0">
                <Rise delay={index * 0.1} className="[--cg-dur:360ms]">
                  <div className="relative aspect-[2/3] overflow-hidden border border-bone/50 bg-ink">
                    <InputPlateVideo
                      mp4={stage.media.mp4}
                      webm={stage.media.webm}
                      poster={stage.media.poster}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgb(28_27_25/0.85)_0%,rgb(28_27_25/0.85)_62%,transparent_100%)]"
                    />
                    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-1.5 px-4 pb-4 md:px-5 md:pb-5">
                      <span
                        aria-hidden="true"
                        className="font-display text-display-l leading-none text-bone"
                      >
                        {numeral}
                      </span>
                      <h3 className="font-display text-heading-m-m text-bone md:text-heading-m lg:text-heading-s xl:text-heading-m">
                        {stage.title}
                      </h3>
                      <p className="text-body-m-m text-bone/80 md:text-body-m lg:text-body-m-m xl:text-body-m">
                        {stage.body}
                      </p>
                    </div>
                  </div>
                </Rise>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
