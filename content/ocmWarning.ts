// Yellow OCM warning bar. Text is the live bar on https://www.bondvapes.com
// (footer element .bond-site-footer-warn), read 2026-12-04. Three lines only.
// The bar does not name a company, a license, or an address.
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
  addictive: 'Cannabis can be addictive.',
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
