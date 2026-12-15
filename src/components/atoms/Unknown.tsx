import type { ReactNode } from 'react';

// Renders an absent value honestly. Never a placeholder number, never a zero,
// never an invented citation. The literal UNKNOWN is set in a small label face, with a
// caption saying why the value is missing. The data layer reuses this.
//
// P18: set in a soft rounded cell with the portal label and value type, so the
// absent value reads as a deliberate tile, not a spreadsheet cell. Text is
// unchanged.
//
// tone switches the palette so it stays AA on either a light or an ink surface.

export function Unknown({
  label,
  caption,
  tone = 'light',
  className = '',
}: {
  label?: ReactNode;
  caption: string;
  tone?: 'light' | 'inverse';
  className?: string;
}) {
  const value = tone === 'inverse' ? 'text-inverse' : 'text-secondary';
  const muted = tone === 'inverse' ? 'text-inverse/70' : 'text-tertiary';

  return (
    <span
      className={`unknown inline-flex max-w-full flex-col gap-1 rounded-tile px-4 py-3 ${tone === 'inverse' ? 'border border-inverse/10 bg-inverse/5' : 'border border-hairline/60 bg-clinical'} ${className}`}
    >
      <span className="flex flex-wrap items-baseline gap-2">
        {label ? (
          <span
            className={`font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase ${muted}`}
          >
            {label}
          </span>
        ) : null}
        <span
          className={`font-sans text-specimen-m md:text-specimen font-medium uppercase ${value}`}
        >
          UNKNOWN
        </span>
      </span>
      <span className={`text-caption-m md:text-caption ${muted}`}>{caption}</span>
    </span>
  );
}
