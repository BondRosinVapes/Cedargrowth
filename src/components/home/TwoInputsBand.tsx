import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { InputPlateVideo } from '@/components/home/InputPlateVideo';
import { home } from '@/content/home';
import { METHOD_STEPS } from '@/lib/method';

// Four stages from the method page, in process order: input, cold water,
// the press, then third-party verification. Titles and bodies are the
// method step text. Verification has no footage, so that plate stays ink.
// Collection and sieving has a clip, and freeze drying and cold cure are
// stills, so they are not these four stages.
const STAGES: {
  step: (typeof METHOD_STEPS)[number];
  media: { mp4: string; poster: string; posterAvif?: string } | null;
}[] = [
  {
    step: METHOD_STEPS[0],
    media: {
      mp4: '/inputs/dried-sugar-trim.mp4',
      poster: '/inputs/dried-sugar-trim.webp',
      posterAvif: '/inputs/dried-sugar-trim.avif',
    },
  },
  {
    step: METHOD_STEPS[1],
    media: {
      mp4: '/inputs/cold-water.mp4',
      poster: '/inputs/cold-water.webp',
    },
  },
  {
    step: METHOD_STEPS[4],
    media: {
      mp4: '/inputs/rosin-press.mp4',
      poster: '/inputs/rosin-press.webp',
    },
  },
  {
    step: METHOD_STEPS[7],
    media: null,
  },
];

// Home Section A. The header keeps the existing eyebrow, heading, lede,
// and link. Under it, four numbered plates: one column on a phone, two by
// two from 768, four across from 1024. An ink scrim sits on each video so
// the bone numeral stays legible. Square corners, no shadow. The plates
// rise 100ms apart. Reduced motion keeps the shared reveal off and holds
// each poster.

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
        <ol className="grid list-none grid-cols-1 gap-10 md:grid-cols-2 md:gap-gutter lg:grid-cols-4">
          {STAGES.map((stage, index) => {
            const numeral = String(index + 1).padStart(2, '0');
            return (
              <li key={stage.step.title} className="min-w-0">
                <Rise delay={index * 0.1} className="flex flex-col [--cg-dur:360ms]">
                  <div className="relative aspect-[3/4] overflow-hidden bg-ink">
                    {stage.media ? (
                      <InputPlateVideo
                        mp4={stage.media.mp4}
                        poster={stage.media.poster}
                        posterAvif={stage.media.posterAvif}
                      />
                    ) : null}
                    {stage.media ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[60%] bg-gradient-to-t from-ink/90 to-transparent"
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-4 left-4 z-10 font-display text-display-l text-bone md:bottom-5 md:left-5"
                    >
                      {numeral}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-heading-s-m text-primary md:text-heading-s">
                    {stage.step.title}
                  </h3>
                  <p className="mt-3 text-body-m-m text-secondary md:text-body-m">
                    {stage.step.body}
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
