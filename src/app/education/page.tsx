import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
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
      {/* Index header */}
      <section className="bg-parchment py-12 md:pt-24 md:pb-12">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="flex max-w-editorial flex-col gap-6">
            <Eyebrow>{research.eyebrow}</Eyebrow>
            <h1 className="font-display text-display-l-m md:text-display-xl text-primary">
              <LineReveal text={research.headline} />
            </h1>
            <Rise delay={0.16} className="max-w-[640px] text-body-m-m md:text-body-l text-secondary">
              {research.body}
            </Rise>
          </div>
        </div>
      </section>

      {/* Pillars, as entries with data-driven counts */}
      <section className="bg-bone py-12 md:py-12">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="mb-8 !text-secondary">Pillars</Eyebrow>
          <ul className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-[auto_auto]">
            {research.pillars.map((p) => (
              <li key={p.key} className="flex lg:grid lg:row-span-2 lg:grid-rows-subgrid">
                <Link
                  href={p.href}
                  className={`group flex w-full flex-col gap-4 p-6 md:p-8 lg:grid lg:row-span-2 lg:grid-rows-subgrid ${SOFT_TILE_LINK}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="font-display text-heading-s-m font-medium text-primary motion-safe:transition motion-safe:duration-hover group-hover:text-cedar md:text-heading-s">
                      {p.title}
                    </h2>
                    <ArrowRight
                      size={18}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="mt-1 shrink-0 text-tertiary motion-safe:transition-transform motion-safe:duration-hover group-hover:translate-x-1 group-hover:text-cedar"
                    />
                  </div>
                  <p className="text-body-m-m md:text-body-m text-secondary">
                    {p.count != null ? (
                      <span className="font-mono text-data text-primary">{p.count} </span>
                    ) : null}
                    {p.description}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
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
