// The /products showcase (P19). Every word of copy for the page lives here so it
// can be reviewed in one place.
//
// The three Bond vapes use Bond's own published wording, verbatim, from
// https://www.bondvapes.com/collection (names, descriptions, target aroma, the
// shared facts and the notices) and the product pages /no-1, /no-2, /no-3.
// Their images are Bond's own published images, saved under public/bond/collection
// (no hotlinking). No price, no purchase action, and no code, coupon or discount
// wording appears. The CedarGrowth pipeline lists names and formats only, with no
// effect, benefit, health, dosage or therapeutic wording.

export const BOND_COLLECTION_URL = 'https://www.bondvapes.com/collection';

export const showcase = {
  meta: {
    title: 'Products',
    description:
      'What is on at CedarGrowth: three Bond vapes and Bond infused pre-rolls coming soon, and CedarGrowth products in development.',
  },
  hero: {
    eyebrow: 'Products',
    headline: 'What is on at CedarGrowth.',
    body: 'Coming soon from Bond, and in development at CedarGrowth.',
  },
  releasing: {
    eyebrow: 'From Bond',
    headline: 'Coming soon.',
    // Bond's lede on the collection page, verbatim.
    lede: 'Each number is a moment in the day, pressed the same way: solventless live rosin from fresh-frozen cannabis, in a rechargeable all-in-one. All three are coming soon to licensed New York dispensaries.',
    chip: 'Coming soon',
    meta: 'Licensed NY dispensaries',
    linkLabel: 'View on bondvapes.com',
    aromaLabel: 'Target aroma',
    products: [
      {
        key: 'dialed',
        number: 'No.1 · Dialed',
        name: 'Dialed',
        description:
          'For the daylight hours. 100% solventless live rosin from fresh-frozen cannabis. Nothing added. Nothing removed.',
        aroma: 'Citrus · Tangerine · Bright',
        href: 'https://www.bondvapes.com/no-1',
        mood: '/bond/collection/no1-mood.webp',
        device: '/bond/collection/no1-device.webp',
        alt: 'Bond No.1 Dialed all-in-one device',
      },
      {
        key: 'unwind',
        number: 'No.2 · Unwind',
        name: 'Unwind',
        description:
          'For the evening hours. 100% solventless live rosin from fresh-frozen cannabis. Nothing added. Nothing removed.',
        aroma: 'Earthy · Gassy · Savory',
        href: 'https://www.bondvapes.com/no-2',
        mood: '/bond/collection/no2-mood.webp',
        device: '/bond/collection/no2-device.webp',
        alt: 'Bond No.2 Unwind all-in-one device',
      },
      {
        key: 'peak',
        number: 'No.3',
        name: 'Peak',
        description:
          'For the golden hour. 100% solventless live rosin from fresh-frozen cannabis. Nothing added. Nothing removed.',
        aroma: 'Fuel · Gas · Rich',
        href: 'https://www.bondvapes.com/no-3',
        mood: '/bond/collection/no3-mood.webp',
        device: '/bond/collection/no3-device.webp',
        alt: 'Bond No.3 Peak all-in-one device',
      },
    ],
    // "The same standard." on the collection page, verbatim.
    standardHeading: 'The same standard.',
    standard: [
      { label: 'Extract', value: '100% solventless live rosin from fresh-frozen cannabis' },
      { label: 'Ingredients', value: 'Cannabis extract (live rosin). Solvents used: none.' },
      { label: 'Device', value: 'All-in-one, inhale-activated, USB-C rechargeable' },
      { label: 'Settings', value: 'Three presets: soft, standard, full' },
      { label: 'Testing', value: 'Every lot tested by a licensed NY lab, with a QR code to results' },
    ],
    // Notices as Bond publishes them on its collection and product pages.
    noticesHeading: 'Notices from Bond',
    notices: [
      'For use only by persons 21 years of age and older. Keep out of reach of children and pets. If someone accidentally consumes cannabis, contact the Poison Center. Consume responsibly.',
      'Cannabis can impair concentration and coordination. Do not operate a vehicle or machinery under the influence of cannabis.',
      'There may be health risks associated with consumption of this product.',
      'Cannabis is not recommended for use by persons who are pregnant or nursing.',
      'Concerned about your cannabis use? Contact the New York State HOPEline by texting HOPENY (467369), calling 1-877-8-HOPENY (18778467369), or visiting oasas.ny.gov/hopeline.',
    ],
  },
  prerollBanner: {
    eyebrow: 'COMING SOON',
    age: '21+',
    heading: 'BOND PRE-ROLLS',
    body: 'Hash infused premium cannabis, cigarette style. Keep up to date.',
    joinLabel: 'JOIN THE HAUS',
    joinHref: 'https://www.bondvapes.com/haus',
    followLabel: 'FOLLOW @BONDVAPESNY',
    followHref: 'https://www.instagram.com/bondvapesny/',
    adults: 'For adults 21 and over.',
    alt: 'Concept render of a black leather Bond pre-roll pack holding seven hash infused pre-rolls on a dark wood table.',
  },
  pipeline: {
    eyebrow: 'CedarGrowth',
    headline: 'In the pipeline.',
    line: 'CBD hybrid vapes and gummies.',
    chip: 'In development',
    formats: ['Vape', 'Gummies'],
  },
} as const;
