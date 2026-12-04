import type { Metadata } from 'next';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { CaptureForm } from '@/components/shell/CaptureForm';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { FrameWipe } from '@/components/motion/FrameWipe';
import { MarkerTable } from '@/components/dna/MarkerTable';
import { dna, kitsShipping } from '@/content/dna';
import {
  SOFT_BADGE,
  SOFT_CELL,
  SOFT_TILE,
  SOFT_VALUE_MUTED,
} from '@/components/shell/soft';

// CannabisIQ, the DNA test page (CG Prompt 07 v1.1). Built onto the former
// /dna hold page: its headline, body, capture form, consent line, and onward
// links are preserved and reused in the closing block. The page teaches the
// panel and captures intent; it cannot sell (kits are not shipping). It flips
// to commerce by setting content/dna.ts#kitsShipping to true and building the
// purchase branch marked below. Indexed, in the sitemap, age gate applies via
// the layout. All unsupplied values render visibly as UNKNOWN, CITATION
// PENDING, or a bracketed placeholder. Adverse Reaction Risk is not built.

export const metadata: Metadata = {
  title: dna.meta.title,
  description: dna.meta.description,
};

const surfaceClass = (surface: 'parchment' | 'bone') =>
  surface === 'bone' ? 'bg-bone' : 'bg-parchment';

export default function DnaPage() {
  return (
    <>
      {/* Block 1, hero. Split layout. The form is deliberately not here. */}
      <section className="bg-bone py-16 md:py-40">
        <div className="mx-auto grid max-w-content grid-cols-1 items-center gap-10 px-page-margin-mobile md:grid-cols-2 md:gap-16 md:px-page-margin">
          <FrameWipe className="relative aspect-[4/5] overflow-hidden rounded-card border border-hairline/60 bg-parchment shadow-card">
            <div
              role="img"
              aria-label={dna.hero.placeholder.alt}
              className="flex h-full w-full items-end p-4"
            >
              <span className={SOFT_VALUE_MUTED}>
                {dna.hero.placeholder.caption}
              </span>
            </div>
          </FrameWipe>
          <div className="flex flex-col items-start gap-6">
            <Eyebrow>{dna.hero.eyebrow}</Eyebrow>
            <h1 className="font-display text-display-l-m md:text-display-xl text-primary">
              <LineReveal text={dna.hero.headline} />
            </h1>
            <Rise delay={0.16} className="max-w-editorial text-body-m-m md:text-body-l text-secondary">
              {dna.hero.body}
            </Rise>
            <ButtonLink href="#panel" variant="ghost">
              {dna.hero.panelLink}
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Block 2, the problem. Statement band, centered, 720px measure. */}
      <section className="bg-parchment py-16 md:py-40">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="mx-auto flex max-w-[720px] flex-col items-center gap-6 text-center">
            <Eyebrow>{dna.problem.eyebrow}</Eyebrow>
            <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
              <LineReveal text={dna.problem.headline} />
            </h2>
            <Rise delay={0.12} className="text-body-m-m md:text-body-l text-secondary">
              {dna.problem.body}
            </Rise>
          </div>
        </div>
      </section>

      {/* Block 3, how it will work. Future tense. Both bracketed values render
          literally. */}
      <section className="bg-bone py-16 md:py-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="mb-10">{dna.process.eyebrow}</Eyebrow>
          <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {dna.process.steps.map((step) => (
              <li
                key={step.n}
                className={`flex flex-col gap-4 p-6 md:p-8 ${SOFT_TILE} motion-safe:transition motion-safe:duration-hover motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift`}
              >
                <span className={SOFT_BADGE}>{step.n}</span>
                <p className="font-display text-heading-s-m font-medium text-primary md:text-heading-s">
                  {step.title}
                </p>
                <p className="text-body-m-m md:text-body-m text-secondary">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Block 4, the panel. Three domain bands on alternating surfaces. */}
      {dna.panel.domains.map((domain, i) => (
        <section
          key={domain.key}
          id={i === 0 ? 'panel' : undefined}
          className={`${surfaceClass(domain.surface)} py-16 md:py-24`}
          aria-labelledby={`domain-${domain.key}`}
        >
          <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
            {i === 0 ? <Eyebrow className="mb-10">{dna.panel.eyebrow}</Eyebrow> : null}
            <h2
              id={`domain-${domain.key}`}
              className="font-display text-heading-m-m md:text-heading-m text-primary"
            >
              <LineReveal text={domain.title} />
            </h2>
            {domain.explanation ? (
              <Rise delay={0.12} className="mt-4 max-w-editorial text-body-m-m md:text-body-l text-secondary">
                {domain.explanation}
              </Rise>
            ) : (
              <p className={`mt-4 ${SOFT_CELL} inline-block ${SOFT_VALUE_MUTED}`}>
                PENDING CLINICAL REVIEW
              </p>
            )}
            <div className="mt-10">
              <MarkerTable domain={domain} />
            </div>
          </div>
        </section>
      ))}

      {/* Block 4 closing paragraph, beneath the three domains. */}
      <section className="bg-parchment pb-16 md:pb-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Rise className="max-w-editorial text-body-m-m md:text-body-l text-secondary">
            {dna.panel.closing}
          </Rise>
        </div>
      </section>

      {/* Block 5, what this is and what it is not. The page's primary legal
          protection. Never collapsed, never below the fold on mobile.
          [COUNSEL: review alongside Terms Section 5.] */}
      <section className="bg-clinical py-16 md:py-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="mb-6">What this is, and what it is not</Eyebrow>
          <div className={`flex max-w-editorial flex-col gap-5 p-6 md:p-8 ${SOFT_TILE}`}>
            <p className="font-display text-heading-s-m md:text-heading-s text-primary">
              {dna.scope.lead}
            </p>
            <p className="text-body-m-m md:text-body-l text-secondary">{dna.scope.body}</p>
            <p className="text-body-m-m md:text-body-l text-secondary">{dna.scope.tail}</p>
          </div>
        </div>
      </section>

      {/* Block 6, privacy, placed before the ask. */}
      <section className="bg-bone py-16 md:py-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow>{dna.privacy.eyebrow}</Eyebrow>
          <h2 className="mt-6 font-display text-heading-m-m md:text-heading-m text-primary">
            <LineReveal text={dna.privacy.headline} />
          </h2>
          <ul className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
            {dna.privacy.points.map((point) => (
              <li
                key={point}
                className={`p-6 text-body-m-m md:p-8 md:text-body-l text-secondary ${SOFT_TILE} motion-safe:transition motion-safe:duration-hover motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift`}
              >
                {point}
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <ButtonLink href={dna.privacy.link.href} variant="ghost">
              {dna.privacy.link.label}
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Block 7, the closing block, built from the existing hold page. The
          headline, body, form, consent line, button, and onward links are
          preserved. kitsShipping flips this between waitlist and purchase. */}
      <section className="bg-parchment py-16 md:py-40">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <div className="flex max-w-editorial flex-col gap-6">
            <Eyebrow>{dna.closing.eyebrow}</Eyebrow>
            <h2 className="font-display text-display-l-m md:text-display-xl text-primary">
              <LineReveal text={dna.closing.headline} />
            </h2>
            <Rise className="text-body-m-m md:text-body-l text-secondary">
              {dna.closing.body}
            </Rise>

            {kitsShipping ? (
              // PURCHASE MODE. Not built now, by design (no ship date). When kits
              // ship, build the purchase block here: price, quantity, add to
              // cart or checkout. The waitlist branch below is then removed.
              // Nothing renders in purchase mode until that block exists.
              null
            ) : (
              // WAITLIST MODE. The form is preserved exactly from the hold page:
              // optional name, required email, verbatim consent line, and the
              // "Tell me when kits ship" button. It does not animate on entry.
              <div className={`flex flex-col gap-6 p-6 md:p-8 ${SOFT_TILE}`}>
                <CaptureForm
                  intent={dna.closing.capture.intent}
                  fields={{ name: true }}
                  submitLabel={dna.closing.capture.submitLabel}
                  consent={dna.closing.capture.consent}
                />
                <p className="text-caption-m md:text-caption text-tertiary">
                  {dna.closing.ageLine}
                </p>
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-8">
              {dna.closing.onward.map((link) => (
                <ButtonLink key={link.href} href={link.href} variant="ghost">
                  {link.label}
                </ButtonLink>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Block 8, references. No citations supplied, so the whole block renders
          CITATIONS PENDING with no fabricated structure. */}
      <section id="references" className="bg-bone py-16 md:py-24">
        <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
          <Eyebrow className="mb-6">References</Eyebrow>
          {dna.references.length === 0 ? (
            <p className={`${SOFT_CELL} inline-block ${SOFT_VALUE_MUTED}`}>
              CITATIONS PENDING
            </p>
          ) : (
            <ol className="flex max-w-editorial flex-col gap-2">
              {dna.references.map((ref) => (
                <li
                  key={ref.n}
                  id={`ref-${ref.n}`}
                  className={`${SOFT_CELL} flex gap-4 text-body-m-m md:text-body-m text-secondary`}
                >
                  <span className="font-sans text-specimen-m md:text-specimen font-medium tabular-nums text-tertiary">{ref.n}</span>
                  <span>{ref.text}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </>
  );
}
