'use client';

import { useEffect, useRef, useState, type AnimationEvent, type CSSProperties } from 'react';

// Repeatable intro reveal. The copy renders visible (no data-state) so SSR
// and no-JS stay readable. After hydration, the band is armed only while it
// is fully off screen. Crossing back in plays the rise again. A symmetric
// rise is used for both scroll directions so the offset does not flip when
// the scroll direction changes at the threshold.

const ENTER = 0.35;
type Phase = 'rest' | 'wait' | 'play' | 'show';

export function IntroReveal({
  headline,
  sub,
  detail,
}: {
  headline: string;
  sub: string;
  detail: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<Phase>('rest');

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= ENTER) {
          setPhase((current) => (current === 'wait' ? 'play' : current === 'rest' ? 'show' : current));
          return;
        }
        if (entry.intersectionRatio === 0) setPhase('wait');
      },
      { threshold: [0, ENTER] },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  function settle(event: AnimationEvent<HTMLParagraphElement>) {
    if (event.target !== event.currentTarget) return;
    setPhase((current) => (current === 'play' ? 'show' : current));
  }

  const state = phase === 'rest' ? undefined : phase;

  return (
    <section
      ref={ref}
      className="bg-ink py-16 text-bone selection:bg-bone selection:text-ink md:py-20 lg:py-24 xl:py-28"
    >
      <div className="mx-auto max-w-content px-page-margin-mobile md:px-page-margin">
        <div className="mx-auto flex w-full max-w-editorial flex-col items-center gap-4 text-center lg:max-w-none">
          <h2
            data-state={state}
            className="intro-reveal w-full font-display text-heading-m-m text-bone md:text-heading-m lg:text-pretty xl:text-balance xl:text-display-l"
          >
            {headline}
          </h2>
          <p
            data-state={state}
            onAnimationEnd={settle}
            style={{ '--intro-delay': '100ms' } as CSSProperties}
            className="intro-reveal max-w-editorial text-body-m-m text-bone/80 md:text-body-l lg:max-w-[80ch]"
          >
            <span className="text-heading-s-m md:text-heading-s">{sub}</span>
            <br />
            <span className="text-body-m-m md:text-body-m">{detail}</span>
          </p>
        </div>
      </div>
    </section>
  );
}
