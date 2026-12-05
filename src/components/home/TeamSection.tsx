import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { RuleDraw } from '@/components/motion/RuleDraw';
import { LineReveal } from '@/components/motion/LineReveal';
import { TeamCard } from '@/components/home/TeamCard';
import { home } from '@/content/home';
import { team } from '@/content/team';

// Home People. The heading stays. Each portrait is the card: name and title
// sit on the photo, and the bio grows under that photo on hover.

export function TeamSection() {
  return (
    <section className="bg-bone py-16 md:py-40">
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="flex flex-col gap-6 pb-8 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-4">
            <Eyebrow>{home.team.eyebrow}</Eyebrow>
            <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
              <LineReveal text={home.team.headline} />
            </h2>
          </div>
          <ButtonLink href="/about" variant="ghost">
            {home.team.cta}
          </ButtonLink>
        </div>
        <RuleDraw className="h-px w-full bg-hairline" />
        <div className="grid grid-cols-1 items-start gap-10 pt-10 md:grid-cols-2 md:gap-8 md:pt-12 lg:grid-cols-3">
          {team.map((member) => (
            <TeamCard key={member.name} member={member} />
          ))}
        </div>
      </div>
      <style>{`
        .cg-team-scrim {
          background: linear-gradient(
            to top,
            rgb(var(--surface-ink) / 0.94) 0%,
            rgb(var(--surface-ink) / 0.9) 28%,
            rgb(var(--surface-ink) / 0) 100%
          );
        }
        .cg-team-bio {
          display: grid;
          grid-template-rows: 0fr;
          transition: grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .cg-team-bio > div {
          min-height: 0;
          overflow: hidden;
        }
        @media (hover: hover) {
          .cg-team-card:hover .cg-team-bio,
          .cg-team-card:focus-within .cg-team-bio {
            grid-template-rows: 1fr;
          }
        }
        @media (hover: none) {
          .cg-team-card.is-open .cg-team-bio,
          .cg-team-card:focus-visible .cg-team-bio {
            grid-template-rows: 1fr;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .cg-team-bio {
            transition: none;
          }
        }
      `}</style>
    </section>
  );
}
