'use client';

import { useState, type MouseEvent } from 'react';
import Image from 'next/image';
import type { TeamMember } from '@/content/team';

// The bio opens under this portrait only, at this card's width. Hover, focus,
// and a tap on touch screens all use the same open state.

export function TeamCard({ member }: { member: TeamMember }) {
  const [open, setOpen] = useState(false);

  function finePointer() {
    return window.matchMedia('(hover: hover)').matches;
  }

  function leave(event: MouseEvent) {
    if (!finePointer()) return;
    const next = event.relatedTarget;
    if (next instanceof Element && next.closest('[data-team-card]') === event.currentTarget) return;
    setOpen(false);
  }

  return (
    <article
      data-team-card
      className="mx-auto flex w-full max-w-[280px] flex-col items-stretch lg:w-[280px] lg:max-w-none"
      onMouseEnter={() => {
        if (finePointer()) setOpen(true);
      }}
      onMouseLeave={leave}
    >
      <div
        tabIndex={0}
        className="relative aspect-[5/4] w-full overflow-hidden rounded-tile bg-bone focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar lg:max-h-[34svh]"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => {
          if (!finePointer()) setOpen((value) => !value);
        }}
      >
        <picture className="absolute inset-0">
          <source srcSet={member.portrait.avif} type="image/avif" />
          <source srcSet={member.portrait.webp} type="image/webp" />
          <Image
            src={member.portrait.jpg}
            alt={`${member.name}, ${member.role} of CedarGrowth`}
            fill
            quality={90}
            sizes="(min-width: 1024px) 280px, (min-width: 768px) 45vw, 100vw"
            className="object-cover object-[center_36%]"
          />
        </picture>
        <div className="cg-team-scrim pointer-events-none absolute inset-x-0 bottom-0 h-[46%]" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-1 px-3 pb-3">
          <h3 className="font-display text-heading-s-m text-inverse lg:text-heading-s">{member.name}</h3>
          <p className="font-mono text-eyebrow uppercase tracking-eyebrow text-inverse">{member.role}</p>
        </div>
      </div>
      <div className={`cg-team-bio ${open ? 'is-open' : ''}`}>
        <div>
          <div className="flex flex-col gap-2 pt-2">
            {member.bio.map((paragraph) => (
              <p key={paragraph} className="font-sans text-caption text-secondary">
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
