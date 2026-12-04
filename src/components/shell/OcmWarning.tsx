import { OCM_WARNING as w } from '@/content/ocmWarning';

// Full-bleed yellow band. In document flow, so it sits above the footer and
// does not cover the page. Ink on #FFFF00. Inter Tight for the sentences.
// IBM Plex Mono for the HOPEline short code and the telephone number.

export function OcmWarning() {
  return (
    <section aria-label="New York cannabis warnings" className="bg-ocm text-primary">
      <div className="mx-auto flex max-w-content flex-col gap-2 px-page-margin-mobile py-4 font-sans text-caption leading-normal md:px-page-margin">
        <p>{w.use}</p>
        <p>{w.addictive}</p>
        <p>
          {w.hopeBefore}
          <span className="font-mono">{w.hopeCode}</span>
          {w.hopeMid}
          <a href={w.hopePhoneHref} className="whitespace-nowrap font-mono underline">
            {w.hopePhoneLabel}
          </a>
          {w.hopeAfterCall}
          <a href={w.hopeSiteHref} className="underline">
            {w.hopeSiteLabel}
          </a>
          {w.hopeEnd}
        </p>
      </div>
    </section>
  );
}
