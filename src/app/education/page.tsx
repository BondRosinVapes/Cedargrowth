import type { Metadata } from 'next';
import Link from 'next/link';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { Resolve } from '@/components/motion/Resolve';
import { research, NOTES } from '@/content/research';
import { SOFT_CHIP, SOFT_TILE_LINK } from '@/components/shell/soft';

export const metadata: Metadata = {
  title: 'Education',
  description:
    'What we know, and how well we know it. Every claim in the library carries its evidence tier and its sources.',
};

const recentNotes = [...NOTES].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);

export default function ResearchPage() {
  return (
    <>
      {/* Index header. Laptop padding is tighter so the heading, the
          intro, and both pillar rows share one screen. */}
      <section className="bg-parchment py-12 md:pt-24 md:pb-12 lg:pt-8 lg:pb-4">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="flex max-w-editorial flex-col gap-6 lg:gap-3">
            <Eyebrow>{research.eyebrow}</Eyebrow>
            <h1 className="font-display text-display-l-m md:text-display-xl lg:text-display-l text-primary">
              <LineReveal text={research.headline} />
            </h1>
            <Rise delay={0.16} className="max-w-[640px] text-body-m-m md:text-body-l lg:text-body-m text-secondary">
              {research.body}
            </Rise>
          </div>
        </div>
      </section>

      {/* Pillars. Two by two. Phone plates stay 16:25. From md they are
          square. From lg they are a short landscape so both rows sit under
          the heading on a laptop. Corners stay 15px, then 1.1vw from lg.
          The ink fill stands in for a later background image or video. */}
      <section className="bg-bone py-12 md:py-12 lg:py-4">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="mb-8 !text-secondary lg:mb-3">Pillars</Eyebrow>
          <ol className="grid list-none grid-cols-2 gap-gutter-mobile md:gap-gutter lg:gap-3">
            {research.pillars.map((p, index) => {
              const numeral = String(index + 1).padStart(2, '0');
              return (
                <li key={p.key} className="min-w-0">
                  <Link
                    href={p.href}
                    className="group relative block aspect-[16/25] overflow-hidden rounded-[15px] border border-bone/40 bg-ink motion-safe:transition-colors motion-safe:duration-hover hover:border-bone md:aspect-[1/1] lg:aspect-auto lg:h-[156px] lg:rounded-[1.1vw]"
                  >
                    <div className="absolute inset-0 bg-ink" data-pillar-media="" aria-hidden="true" />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-full md:h-[88%] lg:h-full"
                      style={{
                        backgroundImage:
                          'linear-gradient(to top, rgb(var(--surface-ink) / 0.92) 0%, rgb(var(--surface-ink) / 0.92) 78%, transparent 100%)',
                      }}
                    />
                    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-1 px-2.5 pb-2.5 md:gap-2 md:px-5 md:pb-4 lg:gap-1 lg:px-5 lg:pb-3">
                      <span
                        aria-hidden="true"
                        className="font-display text-[30px] leading-none text-bone md:text-display-l md:leading-none lg:text-[36px]"
                      >
                        {numeral}
                      </span>
                      <h2 className="font-display text-[16px] leading-tight text-bone md:text-[28px] md:leading-[1.15] lg:text-[20px] lg:leading-tight">
                        {p.title}
                      </h2>
                      <p className="text-caption-m text-bone md:text-body-m lg:text-caption">
                        {p.count != null ? (
                          <span className="font-mono text-data text-bone">{p.count} </span>
                        ) : null}
                        {p.description}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Notes, three most recent */}
      <section className="bg-parchment py-12 md:py-12">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="mb-8">Notes</Eyebrow>
          <ul className="flex flex-col gap-4">
            {recentNotes.map((note, i) => (
              <li key={note.slug}>
                <Link
                  href={note.redirectTo ?? `/education/notes/${note.slug}`}
                  className={`group grid grid-cols-1 items-start gap-3 p-6 md:grid-cols-[auto_1fr] md:gap-8 md:p-8 ${SOFT_TILE_LINK}`}
                >
                  <span className="flex flex-wrap items-center gap-2 md:w-56 md:flex-col md:items-start">
                    <span className="font-sans text-specimen-m md:text-specimen font-medium tabular-nums text-tertiary">
                      <Resolve text={note.date} delay={i * 0.08} />
                    </span>
                    <span className={SOFT_CHIP}>{note.category}</span>
                  </span>
                  <span className="flex flex-col gap-2">
                    <span className="font-display text-heading-s-m font-medium text-primary motion-safe:transition motion-safe:duration-hover group-hover:text-cedar md:text-heading-s">
                      {note.title}
                    </span>
                    <span className="text-body-m-m md:text-body-m text-secondary">
                      {note.abstract}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <ButtonLink href="/education/notes" variant="ghost">
              All research notes
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Facility placeholder, kept in place */}
      <section className="bg-bone py-12 md:pt-12 md:pb-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div
            role="img"
            aria-label="Placeholder, facility interior in winter light"
            className="flex aspect-[16/9] w-full items-end rounded-card border border-hairline/60 bg-parchment p-4 shadow-card"
          >
            <span className="font-sans text-specimen-m md:text-specimen font-medium uppercase text-tertiary">
              {research.facilityCaption}
            </span>
          </div>
        </div>
      </section>
    </>
  );
}
