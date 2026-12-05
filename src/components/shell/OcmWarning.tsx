'use client';

import { useEffect, useRef, useState } from 'react';
import { OCM_ROTATING_WARNINGS, OCM_WARNING as w } from '@/content/ocmWarning';
import { drawForThisLoad, longestRotatingWarning } from '@/lib/ocmRotate';

// Compact yellow band, fixed to the viewport bottom. Ink on #FFFF00.
// Inter Tight at 11px for the sentences. IBM Plex Mono for the HOPEline
// short code and the telephone number. The middle sentence is chosen after
// mount so static pages do not hydrate a different string than the server.
// The longest sentence stays in the layout, hidden, so a shorter sentence
// does not pull the bar up. Every word stays in the DOM. A narrow screen
// scrolls the band instead of clipping it.

const LONGEST = longestRotatingWarning();

const SIZER = `${w.use} ${LONGEST} ${w.hopeBefore}${w.hopeCode}${w.hopeMid}${w.hopePhoneLabel}${w.hopeAfterCall}${w.hopeSiteLabel}${w.hopeEnd}`;

function publishOcmOffset() {
  const bars = document.querySelectorAll<HTMLElement>('[data-ocm-bar]');
  let max = 0;
  bars.forEach((bar) => {
    const height = bar.getBoundingClientRect().height;
    if (height > max) max = height;
  });
  const root = document.documentElement;
  if (max > 0) root.style.setProperty('--ocm-bar-offset', `${Math.ceil(max)}px`);
  else root.style.removeProperty('--ocm-bar-offset');
}

export function OcmWarning() {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    setIndex(drawForThisLoad());
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    publishOcmOffset();
    const observer = new ResizeObserver(() => publishOcmOffset());
    observer.observe(el);
    return () => {
      observer.disconnect();
      publishOcmOffset();
    };
  }, []);

  return (
    <section
      ref={ref}
      data-ocm-bar=""
      aria-label="New York cannabis warnings"
      className="fixed inset-x-0 bottom-0 z-20 bg-ocm pb-[env(safe-area-inset-bottom)] text-primary"
    >
      <div className="mx-auto max-h-[3.25rem] max-w-content overflow-y-auto overscroll-y-contain px-3 py-1.5 font-sans text-[11px] leading-[1.35] md:max-h-none md:px-page-margin md:py-2">
        <p className="grid min-w-0">
          <span className="invisible col-start-1 row-start-1 min-w-0" aria-hidden="true">
            {SIZER}
          </span>
          <span className="col-start-1 row-start-1 min-w-0">
            {w.use}{' '}
            {OCM_ROTATING_WARNINGS[index]}{' '}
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
          </span>
        </p>
      </div>
    </section>
  );
}
