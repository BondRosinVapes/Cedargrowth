import { showcase } from '@/content/products-showcase';

// Full-width Bond pre-roll banner. The photo is the approved 16:9 set.
// The right-edge fade is only used from 1024, where the photo sits beside
// the type. Copy is live HTML. The mockup file is not served.

const b = showcase.prerollBanner;

const WEBP = [
  '/images/bond/prerolls/bond-prerolls-480.webp 480w',
  '/images/bond/prerolls/bond-prerolls-800.webp 800w',
  '/images/bond/prerolls/bond-prerolls-1280.webp 1280w',
].join(', ');

const JPG = [
  '/images/bond/prerolls/bond-prerolls-480.jpg 480w',
  '/images/bond/prerolls/bond-prerolls-800.jpg 800w',
  '/images/bond/prerolls/bond-prerolls-1280.jpg 1280w',
].join(', ');

const SIZES = '(min-width: 1024px) 56vw, 100vw';

const PANEL = '#140D0C';
const CREAM = '#F4EFE6';
const MUTED = '#C9BBA8';
const RULE = '#B5424A';

// Same pill, lift, and focus ring as the public buttons (cg-btn / rounded-pill).
// Filled stays the primary role. Outline stays the secondary role.
// Copy and links stay. Rest colors stay the Bond cream pair.
const BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-pill px-6 py-3 text-center font-sans text-[12px] font-medium uppercase tracking-[0.16em] outline-none hover:shadow-lift focus-visible:shadow-lift focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4EFE6] motion-safe:transition motion-safe:duration-hover motion-safe:ease-cedar motion-safe:hover:-translate-y-0.5 motion-safe:focus-visible:-translate-y-0.5 motion-safe:active:translate-y-0 motion-reduce:transform-none';

function ExternalButton({
  href,
  children,
  filled,
}: {
  href: string;
  children: string;
  filled: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        filled
          ? `${BUTTON} bg-[#F4EFE6] text-[#140D0C] hover:bg-clinical`
          : `${BUTTON} border border-[#F4EFE6] bg-transparent text-[#F4EFE6] hover:border-clinical hover:bg-[#F4EFE6]/15`
      }
    >
      {children}
      <span className="sr-only">, opens in a new tab</span>
    </a>
  );
}

export function BondPrerollBanner() {
  return (
    <section
      aria-labelledby="bond-preroll-heading"
      className="motion-safe:animate-fade"
      style={{ backgroundColor: PANEL, color: CREAM }}
    >
      <div className="grid lg:grid-cols-[minmax(0,56%)_minmax(0,44%)]">
        <div className="relative aspect-video lg:aspect-auto lg:min-h-[480px]">
          <picture>
            <source type="image/webp" srcSet={WEBP} sizes={SIZES} />
            <img
              src="/images/bond/prerolls/bond-prerolls-1280.jpg"
              srcSet={JPG}
              sizes={SIZES}
              width={1280}
              height={720}
              alt={b.alt}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </picture>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 hidden w-2/5 lg:block"
            style={{
              backgroundImage: `linear-gradient(to right, transparent, ${PANEL})`,
            }}
          />
        </div>

        <div className="flex flex-col justify-center gap-6 px-6 py-12 md:px-12 lg:px-10 lg:py-16 xl:px-14">
          <p
            className="font-sans text-[11px] font-medium uppercase tracking-[0.28em]"
            style={{ color: MUTED }}
          >
            {b.eyebrow}
            <span aria-hidden="true"> · </span>
            {b.age}
          </p>
          <h2
            id="bond-preroll-heading"
            className="font-display text-[28px] font-normal uppercase leading-[1.15] tracking-[0.12em] md:text-[40px] md:tracking-[0.14em] lg:text-[32px] lg:tracking-[0.08em] xl:text-[46px] xl:tracking-[0.14em]"
          >
            {b.heading}
          </h2>
          <span aria-hidden="true" className="block h-[2px] w-12" style={{ backgroundColor: RULE }} />
          <p className="max-w-[28rem] font-display text-[18px] font-normal leading-[1.45] md:text-[20px]">
            {b.body}
          </p>
          <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
            <ExternalButton href={b.joinHref} filled>
              {b.joinLabel}
            </ExternalButton>
            <ExternalButton href={b.followHref} filled={false}>
              {b.followLabel}
            </ExternalButton>
          </div>
          <p className="font-sans text-[13px]" style={{ color: MUTED }}>
            {b.adults}
          </p>
        </div>
      </div>
    </section>
  );
}
