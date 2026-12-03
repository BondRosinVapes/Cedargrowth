'use client';

import type { CSSProperties } from 'react';
import { useReveal } from '@/lib/reveal';

// Four beats from "Ice. Water. Heat. Pressure." The words stay in the DOM,
// so the heading reads in full before the reveal runs. Reduced motion keeps
// the shared rise at 1ms, which holds the line static.

const STAGGER_MS = 70;
const DURATION_MS = 450;

function beats(text: string): string[][] {
  const words = text
    .split(/\s+/)
    .map((word) => word.replace(/\.$/, ''))
    .filter(Boolean);
  return [words.slice(0, 2), words.slice(2)];
}

export function StageHeadline({ text }: { text: string }) {
  const { ref, revealed } = useReveal<HTMLHeadingElement>();
  const lines = beats(text);

  return (
    <h2
      ref={ref}
      className="font-display text-[clamp(44px,_12px_+_6.6vw,_96px)] leading-[1.02] tracking-[-0.02em] text-bone"
    >
      {lines.map((line, lineIndex) => (
        <span key={line.join('-')} className="block">
          {line.map((word, index) => {
            const delay = (lineIndex * line.length + index) * STAGGER_MS;
            return (
              <span key={word} className="block md:inline">
                <span
                  className={`cg-rise inline-block${revealed ? ' cg-in' : ''}`}
                  style={
                    {
                      '--cg-delay': `${delay}ms`,
                      '--cg-dur': `${DURATION_MS}ms`,
                    } as CSSProperties
                  }
                >
                  {word}
                  <span className="text-bone/60">.</span>
                </span>
                {index < line.length - 1 ? <span className="hidden md:inline"> </span> : null}
              </span>
            );
          })}
        </span>
      ))}
    </h2>
  );
}
