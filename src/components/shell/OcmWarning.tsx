'use client';

import { useEffect, useState } from 'react';
import { OCM_ROTATING_WARNINGS, OCM_WARNING as w } from '@/content/ocmWarning';
import { drawForThisLoad, longestRotatingWarning } from '@/lib/ocmRotate';

// Full-bleed yellow band. In document flow at the end of the page, so it does
// not cover the page. Ink on #FFFF00. Inter Tight for the sentences.
// IBM Plex Mono for the HOPEline short code and the telephone number.
// The middle line is chosen after mount so static pages do not hydrate a
// different string than the server. The longest line stays in the layout,
// hidden, so a shorter line does not pull the bar up.

const LONGEST = longestRotatingWarning();

export function OcmWarning() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(drawForThisLoad());
  }, []);

  return (
    <section aria-label="New York cannabis warnings" className="bg-ocm text-primary">
      <div className="mx-auto flex max-w-content flex-col gap-2 px-page-margin-mobile py-4 font-sans text-caption leading-normal md:px-page-margin">
        <p>{w.use}</p>
        <p className="grid">
          <span className="invisible col-start-1 row-start-1" aria-hidden="true">
            {LONGEST}
          </span>
          <span className="col-start-1 row-start-1">{OCM_ROTATING_WARNINGS[index]}</span>
        </p>
        <p>
          {w.hopeBefore}
          <span className="font-mono">{w.hopeCode}</span>
          {w.hopeMid}
          <a href={w.hopePhoneHref} className="whitespace-nowrap font-mono underline">
            {w.hopePhoneLabel}
          </a>
          {w.hopeAfterCall}
          <a href={w.hopeSiteHref} className="underline">
            {w.hopeSiteLabel}
          </a>
          {w.hopeEnd}
        </p>
      </div>
    </section>
  );
}
