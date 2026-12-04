import { Droplets, FlaskConical, MapPin, QrCode, Snowflake } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { Rise } from '@/components/motion/Rise';

// Claims checked against the site canon before they were set:
// 0 Solvents and 0 Distillate match the home absences (No solvents, No distillate).
// Fresh-Frozen names one of the two documented inputs, with dried and cured trim.
// Made for New York matches licensed production in Buffalo for New York.
// QR to batch results names a scan the repo does not implement. The transparency
// page looks up a typed batch number, and the home field is disabled.

const ITEMS: { label: string; Icon: LucideIcon }[] = [
  { label: '0 Solvents', Icon: Droplets },
  { label: '0 Distillate', Icon: FlaskConical },
  { label: 'Fresh-Frozen', Icon: Snowflake },
  { label: 'QR to batch results', Icon: QrCode },
  { label: 'Made for New York', Icon: MapPin },
];

export function PureByDesign() {
  return (
    <section aria-labelledby="pure-by-design" className="pure-bar bg-parchment text-primary">
      <div className="mx-auto flex max-w-content flex-col gap-8 px-page-margin-mobile py-8 md:px-page-margin md:py-12">
        <div className="mx-auto flex max-w-editorial flex-col items-center gap-3 text-center">
          <Rise>
            <Eyebrow>The CedarGrowth solventless line.</Eyebrow>
          </Rise>
          <Rise delay={0.04}>
            <h2
              id="pure-by-design"
              className="font-display text-heading-m-m text-primary md:text-heading-m"
            >
              Pure by design.
            </h2>
          </Rise>
          <Rise delay={0.08}>
            <p className="font-sans text-caption font-medium uppercase tracking-eyebrow text-secondary">
              Nothing added. Nothing removed.
            </p>
          </Rise>
        </div>
        <Rise className="pure-row">
          <ul className="mx-auto flex w-fit max-w-full flex-col md:grid md:w-full md:grid-cols-5 md:items-stretch">
            {ITEMS.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-4 border-ink/50 py-4 [&:not(:first-child)]:border-t md:flex-col md:items-center md:justify-start md:gap-4 md:px-2 md:py-0 md:[&:not(:first-child)]:border-l md:[&:not(:first-child)]:border-t-0 lg:px-4"
              >
                <item.Icon aria-hidden className="shrink-0 text-primary" strokeWidth={1.5} size={24} />
                <span className="font-sans text-caption-m font-medium uppercase tracking-eyebrow text-secondary md:w-full md:min-w-0 md:text-center md:text-balance lg:text-caption">
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </Rise>
      </div>
    </section>
  );
}
