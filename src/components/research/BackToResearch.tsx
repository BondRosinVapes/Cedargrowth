import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

// Mono link, same face as "See how well we know each figure". The underline
// draws on the label. Only the arrow moves, and only when motion is allowed.
// The focus ring comes from the global rule on links.
export function BackToResearch() {
  return (
    <Link
      href="/education"
      className="group inline-flex w-fit font-mono text-specimen uppercase tracking-specimen text-primary"
    >
      <span className="cedar-underline inline-flex min-h-11 items-center gap-2">
        <ArrowLeft
          size={18}
          strokeWidth={1.5}
          aria-hidden="true"
          className="text-primary group-hover:text-cedar motion-safe:transition-transform motion-safe:duration-hover motion-safe:ease-cedar group-hover:-translate-x-1 motion-reduce:transition-none"
        />
        Back to education
      </span>
    </Link>
  );
}
