'use client';

import { useState, type MouseEvent } from 'react';
import Image from 'next/image';
import type { TeamMember } from '@/content/team';

// Hover, keyboard focus, and a tap on touch screens open the bio. The bio
// sits in the row under every portrait so a long bio stays readable, and the
// growth pushes the next section down.

const COLUMN = {
  1: 'lg:col-start-1 lg:row-start-1',
  2: 'lg:col-start-2 lg:row-start-1',
  3: 'lg:col-start-3 lg:row-start-1',
} as const;

export function TeamCard({ member, column }: { member: TeamMember; column: 1 | 2 | 3 }) {
  const [open, setOpen] = useState(false);
  const person = member.name;

  function hoveringFinePointer() {
    return window.matchMedia('(hover: hover)').matches;
  }

  function leave(event: MouseEvent) {
    if (!hoveringFinePointer()) return;
    const next = event.relatedTarget;
    if (next instanceof Element && next.closest(`[data-person="${CSS.escape(person)}"]`)) return;
    setOpen(false);
  }

  return (
    <>
      <div
        data-person={person}
        tabIndex={0}
        className={`cg-team-card relative mx-auto aspect-[5/4] w-full max-w-[280px] overflow-hidden rounded-tile bg-bone focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar lg:w-[260px] lg:max-w-none lg:max-h-[36svh] ${COLUMN[column]} ${open ? 'is-open' : ''}`}
        onMouseEnter={() => {
          if (hoveringFinePointer()) setOpen(true);
        }}
        onMouseLeave={leave}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => {
          if (!hoveringFinePointer()) setOpen((value) => !value);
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
            sizes="(min-width: 1024px) 260px, (min-width: 768px) 45vw, 100vw"
            className="object-cover object-[center_36%]"
          />
        </picture>
        <div className="cg-team-scrim pointer-events-none absolute inset-x-0 bottom-0 h-[46%]" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-1 px-3 pb-3">
          <h3 className="font-display text-heading-s text-inverse">{member.name}</h3>
          <p className="font-mono text-eyebrow uppercase tracking-eyebrow text-inverse">{member.role}</p>
        </div>
      </div>
      <div
        data-person={person}
        onMouseEnter={() => {
          if (hoveringFinePointer()) setOpen(true);
        }}
        onMouseLeave={leave}
        className={`cg-team-bio mb-8 lg:col-span-3 lg:col-start-1 lg:row-start-2 lg:mb-0 ${open ? 'is-open' : ''}`}
      >
        <div>
          <div className="mx-auto flex max-w-[40rem] flex-col gap-3 px-1 pt-4">
            {member.bio.map((paragraph) => (
              <p key={paragraph} className="text-body-m text-secondary">
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
