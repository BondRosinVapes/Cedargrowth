import type { Metadata } from 'next';
import Image from 'next/image';
import { HeroVideo } from '@/components/home/HeroVideo';
import { Placeholder } from '@/components/shell/Placeholder';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { Unknown } from '@/components/atoms/Unknown';
import {
  SOFT_BADGE,
  SOFT_LABEL,
  SOFT_TILE,
  SOFT_TILE_INVERSE,
} from '@/components/shell/soft';
import {
  METHOD_STEPS,
  METHOD_ECONOMICS,
  METHOD_ABSENCES,
} from '@/lib/method';

export const metadata: Metadata = {
  title: 'Method',
  description:
    'From fresh frozen whole plant to rosin. The eight step protocol for the CedarGrowth solventless line, written like a protocol document.',
};

export default function MethodPage() {
  return (
    <>
      {/* Intro */}
      <section className="bg-parchment py-16 md:py-40">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="reveal flex max-w-editorial flex-col gap-6">
            <Eyebrow>The method</Eyebrow>
            <h1 className="font-display text-display-l-m md:text-display-xl text-primary">
              From fresh frozen whole plant to rosin.
            </h1>
            <p className="text-body-m-m md:text-body-l text-secondary">
              A protocol document, not a story. Eight sequential steps, each one
              stated plainly, from the input material to the third-party
              Certificate of Analysis.
            </p>
          </div>
        </div>
      </section>

      {/* Eight steps */}
      <section className="bg-parchment pb-16 md:pb-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <ol className="flex flex-col gap-6">
            {METHOD_STEPS.map((step) => (
              <li
                key={step.n}
                className={`reveal grid grid-cols-1 items-center gap-6 p-4 md:grid-cols-12 md:gap-12 md:p-8 ${SOFT_TILE}`}
              >
                <div className="md:col-span-5">
                  {step.video ? (
                    <div className="relative aspect-[5/4] overflow-hidden rounded-tile bg-bone">
                      <HeroVideo
                        src={step.video.src}
                        poster={step.video.poster}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    </div>
                  ) : step.image ? (
                    <div className="relative aspect-[5/4] overflow-hidden rounded-tile bg-bone">
                      <Image
                        src={step.image}
                        alt={`Process documentary of ${step.title.toLowerCase()}`}
                        fill
                        sizes="(min-width: 768px) 40vw, 100vw"
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <Placeholder
                      family="process documentary"
                      alt={`Placeholder, process documentary of ${step.title.toLowerCase()}`}
                      className="aspect-[5/4] !rounded-tile"
                      label={false}
                    />
                  )}
                </div>
                <div className="flex flex-col gap-4 md:col-span-7">
                  <span className={SOFT_BADGE}>
                    {step.n}
                  </span>
                  <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
                    {step.title}
                  </h2>
                  <p className="max-w-editorial text-body-m-m md:text-body-l text-secondary">
                    {step.body}
                  </p>
                  {step.unknownFigure ? (
                    <Unknown
                      label={step.unknownFigure.label}
                      caption={step.unknownFigure.caption}
                    />
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Input economics, clinical surface */}
      <section className="bg-clinical py-16 md:py-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="reveal mb-10">Input economics</Eyebrow>
          <div className="reveal grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className={`${SOFT_TILE} flex flex-col items-start gap-3 p-6 md:p-8`}>
              <p className={SOFT_LABEL}>
                Input material
              </p>
              <Unknown caption={METHOD_ECONOMICS.inputCaption} />
            </div>
            <div className={`${SOFT_TILE} flex flex-col items-start gap-3 p-6 md:p-8`}>
              <p className={SOFT_LABEL}>
                Yield
              </p>
              <Unknown caption={METHOD_ECONOMICS.yieldCaption} />
            </div>
            <p className={`${SOFT_TILE} max-w-editorial p-6 text-body-m-m md:p-8 md:text-body-m text-secondary`}>
              {METHOD_ECONOMICS.note}
            </p>
          </div>
        </div>
      </section>

      {/* Closing statement band */}
      <section className="bg-ink py-16 md:py-40">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="reveal flex flex-col gap-8">
            <h2 className="font-display text-heading-m-m md:text-heading-m text-inverse">
              What we do not do.
            </h2>
            <p className="max-w-editorial text-body-l-m md:text-body-l text-inverse">
              These limits describe the CedarGrowth solventless line.
            </p>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
              {METHOD_ABSENCES.map((label) => (
                <li
                  key={label}
                  className={`${SOFT_TILE_INVERSE} p-6 text-body-l-m md:text-body-l text-inverse motion-safe:transition motion-safe:duration-hover hover:border-inverse/30 hover:bg-inverse/10`}
                >
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
