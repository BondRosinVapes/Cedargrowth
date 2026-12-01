import { Droplets, FlaskConical, MapPin, QrCode, Snowflake } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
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

function itemSpan(index: number) {
  if (index < 3) return 'md:col-span-2 lg:col-span-1';
  if (index === 3) return 'md:col-span-3 lg:col-span-1';
  return 'col-span-2 md:col-span-3 lg:col-span-1';
}

export function PureByDesign() {
  return (
    <section aria-labelledby="pure-by-design" className="bg-ink text-inverse">
      <div className="mx-auto flex max-w-content flex-col gap-8 px-page-margin-mobile py-8 md:px-page-margin md:py-12">
        <div className="mx-auto flex max-w-editorial flex-col items-center gap-3 text-center">
          <Rise>
            <h2
              id="pure-by-design"
              className="font-display text-heading-m-m text-inverse md:text-heading-m"
            >
              Pure by design.
            </h2>
          </Rise>
          <Rise delay={0.08}>
            <p className="font-sans text-caption font-medium uppercase tracking-eyebrow text-inverse">
              Nothing added. Nothing removed.
            </p>
          </Rise>
        </div>
        <ul className="grid grid-cols-2 gap-y-6 md:grid-cols-6 md:gap-y-8 lg:grid-cols-5 lg:gap-y-0">
          {ITEMS.map((item, index) => (
            <li
              key={item.label}
              className={`border-inverse/25 px-3 py-2 max-md:[&:nth-child(even)]:border-l max-md:last:border-l-0 md:border-l md:[&:nth-child(3n+1)]:border-l-0 lg:[&:nth-child(3n+1)]:border-l lg:first:border-l-0 ${itemSpan(index)}`}
            >
              <Rise
                delay={0.12 + index * 0.06}
                className="flex flex-col items-center gap-3 text-center"
              >
                <item.Icon aria-hidden strokeWidth={1.5} size={24} />
                <span className="font-sans text-caption-m font-medium uppercase tracking-eyebrow text-inverse md:text-caption">
                  {item.label}
                </span>
              </Rise>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
