import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

// Buttons are outlined pills with a label and a thin right arrow (P18: the
// portal button roles; they were square rectangles). Outline and solid flood to
// cedar with a soft shadow on hover. Ghost is a plain label with the arrow that
// gains a soft cedar pill behind it on hover.

type Variant = 'outline' | 'solid' | 'ghost';
type Tone = 'light' | 'inverse';

export function ButtonLink({
  href,
  children,
  variant = 'outline',
  tone = 'light',
  className = '',
  target,
  rel,
}: {
  href: string;
  children: string;
  variant?: Variant;
  tone?: Tone;
  className?: string;
  target?: string;
  rel?: string;
}) {
  const base =
    'group inline-flex items-center gap-3 text-caption uppercase tracking-eyebrow focus-visible:outline-cedar';

  let variantClasses = '';
  if (variant === 'ghost') {
    // Ghost stays a plain label with the arrow; on hover and focus a soft pill
    // tints in behind it. The negative left margin cancels the pill padding so
    // the label still lines up with the text above it.
    variantClasses =
      tone === 'inverse'
        ? '-ml-4 rounded-pill px-4 py-2 text-inverse motion-safe:transition motion-safe:duration-hover hover:bg-inverse/10 focus-visible:bg-inverse/10'
        : '-ml-4 rounded-pill px-4 py-2 text-primary motion-safe:transition motion-safe:duration-hover hover:bg-cedar/10 hover:text-cedar focus-visible:bg-cedar/10 focus-visible:text-cedar';
  } else {
    // Outline and solid both adopt the highlight button: a bone rectangle that
    // floods to near black with bone type and lifts on hover. The tone no longer
    // splits the color, since the highlight reads on both grounds.
    variantClasses = 'cg-btn';
  }

  return (
    <Link href={href} target={target} rel={rel} className={`${base} ${variantClasses} ${className}`}>
      {children}
      <ArrowRight
        size={16}
        strokeWidth={1.5}
        aria-hidden="true"
        className="transition-transform duration-hover ease-cedar group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
      />
    </Link>
  );
}
