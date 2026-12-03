'use client';

import { useEffect, useRef, useState } from 'react';

// Our own wave. A shallow cubic, not a copied path. The stroke stays 1.25px
// through non-scaling-stroke, and the gradient only fades the ends.

const WAVE = 'M0 14 C160 8 320 20 480 14 S800 8 960 14 S1120 20 1200 14';

export function ProcessLine() {
  const ref = useRef<SVGSVGElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const on = Boolean(entry?.isIntersecting);
        setLive(on);
        if (on) setDrawn(true);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const state = `${drawn ? ' is-drawn' : ''}${live ? ' is-live' : ''}`;

  return (
    <svg
      ref={ref}
      className={`process-line block h-7 w-full${state}`}
      viewBox="0 0 1200 28"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cg-process-gold" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgb(var(--accent-gold))" stopOpacity="0" />
          <stop offset="8%" stopColor="rgb(var(--accent-gold))" stopOpacity="1" />
          <stop offset="92%" stopColor="rgb(var(--accent-gold))" stopOpacity="1" />
          <stop offset="100%" stopColor="rgb(var(--accent-gold))" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        className="process-stroke"
        d={WAVE}
        stroke="url(#cg-process-gold)"
        strokeWidth="1.25"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
      />
      <path
        className="process-sheen"
        d={WAVE}
        stroke="rgb(var(--surface-bone) / 0.55)"
        strokeWidth="1.25"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
      />
    </svg>
  );
}
