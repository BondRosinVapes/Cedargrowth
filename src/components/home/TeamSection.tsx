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
    <section className="bg-bone py-8 md:py-10">
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="flex flex-col gap-4 pb-4 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-2">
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
        <div className="mx-auto grid w-full grid-cols-1 gap-x-4 pt-5 lg:w-fit lg:grid-cols-[260px_260px_260px]">
          {team.map((member, index) => (
            <TeamCard key={member.name} member={member} column={(index + 1) as 1 | 2 | 3} />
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
        .cg-team-bio.is-open {
          grid-template-rows: 1fr;
        }
        .cg-team-bio > div {
          min-height: 0;
          overflow: hidden;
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
