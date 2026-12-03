'use client';

import { useEffect, useRef, useState } from 'react';

// The Bond Way oil line, copied as values. Paths, stops, widths, and
// dash arrays match that SVG. Nothing is loaded from the Bond host.

const WAVE = 'M0 30 C150 6 300 54 450 30 S750 6 900 30 S1100 54 1200 30';
const HIGHLIGHT = 'M0 28 C150 4 300 52 450 28 S750 4 900 28 S1100 52 1200 28';

export function ProcessLine() {
  const ref = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => setLive(Boolean(entry?.isIntersecting)),
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <svg
      ref={ref}
      className={`process-line${live ? ' is-live' : ''}`}
      viewBox="0 0 1200 60"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cg-process-gold" x1="0" y1="0" x2="1200" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5520" />
          <stop offset="18%" stopColor="#D5A55E" />
          <stop offset="42%" stopColor="#FFF0B5" />
          <stop offset="61%" stopColor="#C68A35" />
          <stop offset="80%" stopColor="#F6D78D" />
          <stop offset="100%" stopColor="#91571F" />
        </linearGradient>
      </defs>
      <path
        className="process-base"
        d={WAVE}
        fill="none"
        stroke="url(#cg-process-gold)"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.35"
      />
      <path
        className="process-flow"
        d={WAVE}
        fill="none"
        stroke="url(#cg-process-gold)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray="120 260"
      />
      <path
        className="process-flow process-hl"
        d={HIGHLIGHT}
        fill="none"
        stroke="url(#cg-process-gold)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="60 320"
        opacity="0.7"
      />
    </svg>
  );
}
