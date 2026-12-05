import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { Rise } from '@/components/motion/Rise';
import { InputPlateVideo } from '@/components/home/InputPlateVideo';
import { StageHeadline } from '@/components/home/StageHeadline';
import { ProcessLine } from '@/components/home/ProcessLine';
import { home } from '@/content/home';

// Titles name the four plates. Bodies use only sentences already in the
// method page, the home inputs copy, or the FAQ. The ink scrim sits behind
// the type and fades into the plate. Below 768 the plate is 25 percent
// taller than 4:5, and the scrim keeps the same depth as that 4:5 plate
// (64 percent of the taller plate). From 768 it covers the lower 45
// percent, as before. The upper plate stays untinted.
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
    body: 'The fresh frozen plant is agitated in ice water. Cold keeps the resin heads intact and brittle so they separate cleanly.',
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
    title: 'Perfected',
    body: "100% solventless live rosin. That's what goes in Bond.",
    media: {
      mp4: '/inputs/stage-04-tested.mp4',
      webm: '/inputs/stage-04-tested.webm',
      poster: '/inputs/stage-04-tested.webp',
    },
  },
];

// Home Section A. The header is the Bond way line, then four numbered plates.
// Below 768 (the breakpoint where these plates used to stack) they are two
// by two, 16:25 (4:5 made 25 percent taller), with a 30px numeral, 16px
// title, and 12px body. The extra height is video. From 768 the
// previous layout returns: two by two at 3:5, four across from 1024 at 9:16
// (about 1.78), still inside the measured Bond Way range. Corners follow
// that page: 15px, then 1.1vw from 1024. The plates rise 100ms apart.
// Reduced motion keeps the shared reveal off and holds each poster.

export function TwoInputsBand() {
  return (
    <section className="bg-ink pt-16 pb-8 md:pt-24 md:pb-12">
      <div className="mx-auto flex max-w-content flex-col gap-12 px-page-margin-mobile md:gap-16 md:px-page-margin">
        <div className="flex flex-col items-start gap-8 md:gap-10">
          <div className="flex flex-col items-start gap-3">
            <Eyebrow className="!text-bone">{home.twoInputs.eyebrow}</Eyebrow>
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
          <StageHeadline text={home.twoInputs.headline} />
          <p className="max-w-editorial text-body-m-m text-bone/80 md:text-body-l">
            {home.twoInputs.body}
          </p>
        </div>
        <div className="w-full">
          <h2 className="font-display text-[clamp(30px,4vw,56px)] font-normal leading-[1.05] tracking-[0.02em] text-bone">
            The Process
          </h2>
          <ProcessLine />
          <ol className="grid list-none grid-cols-2 gap-gutter-mobile md:grid-cols-2 md:gap-gutter lg:grid-cols-4">
          {STAGES.map((stage, index) => {
            const numeral = String(index + 1).padStart(2, '0');
            return (
              <li key={stage.title} className="min-w-0">
                <Rise delay={index * 0.1} className="[--cg-dur:360ms]">
                  <div className="relative aspect-[16/25] overflow-hidden rounded-[15px] border border-bone/40 bg-ink md:aspect-[3/5] lg:aspect-[9/16] lg:rounded-[1.1vw]">
                    <InputPlateVideo
                      mp4={stage.media.mp4}
                      webm={stage.media.webm}
                      poster={stage.media.poster}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[64%] md:h-[45%]"
                      style={{
                        backgroundImage:
                          'linear-gradient(to top, rgb(var(--surface-ink) / 0.92) 0%, rgb(var(--surface-ink) / 0.92) 68%, transparent 100%)',
                      }}
                    />
                    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-1 px-2.5 pb-2.5 md:gap-2 md:px-5 md:pb-4 lg:px-3">
                      <span
                        aria-hidden="true"
                        className="font-display text-[30px] leading-none text-bone md:text-display-l md:leading-none lg:text-[26px] xl:text-display-xl-m xl:leading-none"
                      >
                        {numeral}
                      </span>
                      <h3 className="whitespace-nowrap font-display text-[16px] leading-none text-bone md:text-[28px] lg:text-[18px] xl:text-[22px]">
                        {stage.title}
                      </h3>
                      <p className="min-h-[7.5em] text-caption-m text-bone/80 md:min-h-[5em] md:text-body-m lg:min-h-[5.7em] lg:text-caption lg:leading-[1.4] xl:min-h-[5em] xl:text-body-m-m">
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
      </div>
    </section>
  );
}
