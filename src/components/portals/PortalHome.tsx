import Link from 'next/link';
import type { HomeSection } from '@/lib/portals/sections';

// Landing content for Sales and Purchasing in P1: what the portal will hold,
// each marked as not built yet unless it links to something that exists.
export function PortalHome({ intro, sections }: { intro: string; sections: readonly HomeSection[] }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-body-m text-secondary">{intro}</p>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {sections.map((section) => (
          <li key={section.title} className="flex flex-col gap-2 border border-hairline bg-clinical p-4" data-section={section.title}>
            <h2 className="font-mono text-specimen uppercase tracking-specimen text-tertiary">{section.title}</h2>
            <p className="text-caption text-secondary">{section.detail}</p>
            {section.href ? (
              <Link href={section.href} className="min-h-[44px] pt-2 font-mono text-specimen uppercase text-primary">Open</Link>
            ) : (
              <p className="font-mono text-specimen uppercase text-tertiary">Not built yet</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
