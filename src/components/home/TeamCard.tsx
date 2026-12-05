'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { TeamMember } from '@/content/team';

// Hover (and keyboard focus) grows the bio in normal flow. Touch screens
// have no hover, so a tap toggles the same open state.

export function TeamCard({ member }: { member: TeamMember }) {
  const [open, setOpen] = useState(false);

  return (
    <article
      tabIndex={0}
      className={`cg-team-card flex flex-col focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar ${open ? 'is-open' : ''}`}
      onClick={() => {
        if (window.matchMedia('(hover: none)').matches) {
          setOpen((value) => !value);
        }
      }}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-tile bg-bone">
        <picture className="absolute inset-0">
          <source srcSet={member.portrait.avif} type="image/avif" />
          <source srcSet={member.portrait.webp} type="image/webp" />
          <Image
            src={member.portrait.jpg}
            alt={`${member.name}, ${member.role} of CedarGrowth`}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 46vw, 100vw"
            className="object-cover"
          />
        </picture>
        <div className="cg-team-scrim pointer-events-none absolute inset-x-0 bottom-0 h-[48%]" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-1 px-4 pb-4">
          <h3 className="font-display text-heading-m-m text-inverse">{member.name}</h3>
          <p className="font-mono text-eyebrow uppercase tracking-eyebrow text-inverse">{member.role}</p>
        </div>
      </div>
      <div className="cg-team-bio">
        <div>
          <div className="flex flex-col gap-3 pt-4">
            {member.bio.map((paragraph) => (
              <p key={paragraph} className="text-body-m-m text-secondary md:text-body-m">
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
