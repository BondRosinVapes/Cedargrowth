// Yellow OCM warning bar. The first and third lines are the live bar on
// https://www.bondvapes.com (footer element .bond-site-footer-warn), read
// 2026-12-04. The middle line is one of four OCM warnings, chosen per page
// load. The bar does not name a company, a license, or an address.
//
// Bond's dark line under that bar reads "Cedargrowth LLC. Licensed by the
// New York State Office of Cannabis Management." plus a license number, and
// "998 Broadway, Buffalo, NY". This repo already prints the facility address
// in the footer (998 Broadway, Buffalo, NY 14212). The processor license
// identifier is still UNKNOWN in src/lib/site.ts.
// TODO: do not print a license number on this bar until that identifier is
// confirmed in this repo. Never invent one.

export const OCM_WARNING = {
  use: 'For use only by persons 21 years of age and older. Keep out of reach of children and pets. If someone accidentally consumes cannabis, contact the Poison Center. Consume responsibly.',
  hopeBefore: 'Concerned about your cannabis use? Contact the New York State HOPEline by texting HOPENY (',
  hopeCode: '467369',
  hopeMid: '), calling ',
  hopePhoneLabel: '1-877-8-HOPENY',
  hopePhoneHref: 'tel:18778467369',
  hopeAfterCall: ', or visiting ',
  hopeSiteLabel: 'oasas.ny.gov/hopeline',
  hopeSiteHref: 'https://oasas.ny.gov/hopeline',
  hopeEnd: '.',
} as const;

// SENTINEL condition (a). One of these replaces the old fixed second line.
// The first three are the Bond notices lines. The fourth is the remaining
// OCM pregnancy line. Order is the rotation order.
export const OCM_ROTATING_WARNINGS = [
  'Cannabis can be addictive.',
  'Cannabis can impair concentration and coordination. Do not operate a vehicle or machinery under the influence of cannabis.',
  'There may be health risks associated with consumption of this product.',
  'Cannabis is not recommended for use by persons who are pregnant or nursing.',
] as const;
