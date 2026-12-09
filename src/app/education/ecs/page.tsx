import type { Metadata } from 'next';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { Rise } from '@/components/motion/Rise';
import { LineReveal } from '@/components/motion/LineReveal';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { BackToResearch } from '@/components/research/BackToResearch';
import { CompoundIndex } from '@/components/research/CompoundIndex';
import { CompoundWheel } from '@/components/research/CompoundWheel';
import { ECS, ECS_INDEX, ecsIndex, BATCH1_REFERENCES } from '@/content/research';
import { STRUCTURES } from '@/content/research-structures';

export const metadata: Metadata = {
  title: 'The endocannabinoid system . CedarGrowth Education',
  description:
    'The receptors a cannabinoid binds, the molecules the body makes to bind them, and the enzymes that clear them. Mechanism, at the level of the cell.',
};

const closing = ECS.sections.find((section) => section.key === 'what-this-does-not-tell-you');

// The primer, arranged as the same index as the terpene and cannabinoid pages.
// Every paragraph is sliced from ECS. Nothing is rewritten.
export default function EcsPage() {
  return (
    <article className="bg-parchment py-16 md:py-24">
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="flex flex-col gap-6">
          <BackToResearch />
          <Eyebrow>{ECS.eyebrow}</Eyebrow>
          <h1 className="font-display text-display-l-m md:text-display-xl text-primary">
            <LineReveal text={ECS.headline} />
          </h1>

          <dl className="grid grid-cols-1 gap-3 border border-hairline bg-clinical p-6 sm:grid-cols-3">
            <div className="flex flex-col gap-2">
              <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
                Evidence
              </dt>
              <dd>
                <EvidenceChip tier={ECS.tier} />
              </dd>
            </div>
            <div className="flex flex-col gap-2">
              <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
                Sources
              </dt>
              <dd className="font-mono text-data text-primary">{ECS.sources.length}</dd>
            </div>
            <div className="flex flex-col gap-2">
              <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
                Category
              </dt>
              <dd className="font-mono text-data uppercase tracking-specimen text-primary">
                {ECS.category}
              </dd>
            </div>
          </dl>

          {ECS.intro.map((p, i) => (
            <Rise key={i} className="text-body-m-m md:text-body-l text-secondary">
              {p}
            </Rise>
          ))}
        </div>

        <div className="mt-12">
          <CompoundWheel
            compounds={ECS_INDEX}
            label="Endocannabinoid system wheel"
            centerTitle="Index"
            centerMark="ECS"
            kicker="Pharmacology"
            categories={ecsIndex.filters}
          />
        </div>

        <div className="mt-12">
          <CompoundIndex
            compounds={ECS_INDEX}
            filters={ecsIndex.filters}
            groups={ecsIndex.groups}
            structures={{ anandamide: STRUCTURES.anandamide }}
          />
        </div>

        {closing ? (
          <section className="mt-10 flex flex-col gap-4 border-t border-hairline pt-8">
            <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
              {closing.heading}
            </h2>
            {closing.blocks.map((block, i) =>
              block.kind === 'p' ? (
                <p key={i} className="text-body-m-m md:text-body-l text-secondary">
                  {block.text}
                </p>
              ) : null,
            )}
          </section>
        ) : null}

        <section className="mt-6 border-t border-hairline pt-8">
          <h2 className="mb-4 font-mono text-specimen uppercase tracking-specimen text-tertiary">
            References
          </h2>
          <ol className="flex flex-col gap-3">
            {ECS.sources.map((id) => (
              <li
                key={id}
                id={`ref-${id}`}
                className="flex scroll-mt-28 gap-3 text-body-m-m md:text-body-m text-secondary"
              >
                <span className="font-mono text-specimen text-tertiary">{id}</span>
                <span>{BATCH1_REFERENCES[id]}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </article>
  );
}
