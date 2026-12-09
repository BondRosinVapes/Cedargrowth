// Home page copy (Section 6.1). Extracted verbatim from src/app/page.tsx so
// the strings live in one typed, readonly place. NO copy changes here, ever,
// without an explicit content-review pass. The hero body sentence is pinned
// by ruling D-LIVEROSIN: it must keep the words "live rosin" exactly.

// Reused verbatim for the page metadata description (D-LIVEROSIN) so the
// meta description and the on-page hero copy never drift apart.
const heroBody =
  'CedarGrowth produces a solventless live rosin line in Buffalo, New York, formulated for outcome rather than potency.';

export const home = {
  hero: {
    eyebrow: 'A study in subtraction',
    headlineLines: [
      'Premium Cannabis.',
      'Ice. Pressure.',
      'Nothing else in this line.',
    ],
    body: heroBody,
    cta: 'The Method',
    // Gold grade press clip. public/hero holds the 3.2 MB master, which is
    // the only file the hero requests. The earlier Supabase object stays put.
    videoSrc: '/hero/video_of_the_rosin_gold.mp4',
    poster: '/hero/video_of_the_rosin_gold-poster.jpg',
    posterWebp: '/hero/video_of_the_rosin_gold-poster.webp',
    posterAvif: '/hero/video_of_the_rosin_gold-poster.avif',
  },
  position: {
    headline: 'We are a wellness company. Our CedarGrowth line is solventless premium cannabis extracts.',
    sub: 'Every formulation begins with intention.',
    subDetail:
      'Three numbers. Not thirty. Each number is a moment in the day, pressed the same way: solventless live rosin from fresh-frozen cannabis, in a rechargeable all-in-one. All three are coming soon to licensed New York dispensaries.',
  },
  fiveLines: {
    eyebrow: 'The five lines',
  },
  // Copied verbatim from the cedargrowthco.com splash brand block.
  // Product names are the three devices on that page. Do not add claims.
  bond: {
    eyebrow: 'Our first brand',
    wordmark: 'BOND',
    body: 'Solventless live rosin vapes, made by CedarGrowth in Buffalo. Ice, water, heat and pressure. No solvents. No distillate. Nothing added.',
    note: 'Coming soon to licensed New York dispensaries. For adults 21+. We do not sell or ship cannabis to consumers.',
    cta: 'Visit bondvapes.com',
    href: 'https://bondvapes.com',
    products: [
      {
        name: 'No.1 Dialed',
        alt: 'Bond No.1 Dialed all-in-one device',
        webp: '/bond/no1-device.webp',
        avif: '/bond/no1-device.avif',
      },
      {
        name: 'No.2 Unwind',
        alt: 'Bond No.2 Unwind all-in-one device',
        webp: '/bond/no2-device.webp',
        avif: '/bond/no2-device.avif',
      },
      {
        name: 'No.3 Peak',
        alt: 'Bond No.3 Peak all-in-one device',
        webp: '/bond/no3-device.webp',
        avif: '/bond/no3-device.avif',
      },
    ],
  },
  twoInputs: {
    eyebrow: 'The ancient way, pressed by Bond.',
    headline: 'Ice. Water. Heat. Pressure.',
    body: 'For the CedarGrowth solventless line, solventless means exactly that. No butane, no propane, no ethanol, no CO₂. Just the plant, cold water and a press.',
    cta: 'A closer bond to the plant',
    entries: [
      {
        heading: 'Frozen at harvest. Never dried.',
        body: 'Whole plant taken to freezing within hours, washed cold, pressed.',
        specimen: 'Input: fresh frozen whole plant',
      },
    ],
  },
  // Bond No.1 homepage film. This object is the only path list. The player
  // does not name the files. Desktop is the cut from 1024px up. Mobile is
  // the cut below that. Both are 29 seconds. Duration is read from the media.
  // Posters are the final held frame. There is a JPEG at 1280 only.
  bondFilm: {
    label: 'Bond No.1 product film',
    playLabel: 'Play Bond No.1 product film',
    desktop: {
      mp4: '/bond/no1-film/bond-no1-v12.mp4',
      webm: '/bond/no1-film/bond-no1-v12.webm',
      poster: '/bond/no1-film/poster-v12-1280.jpg',
      avifSrcSet:
        '/bond/no1-film/poster-v12-768.avif 768w, /bond/no1-film/poster-v12-1280.avif 1280w, /bond/no1-film/poster-v12-1920.avif 1920w',
      webpSrcSet:
        '/bond/no1-film/poster-v12-768.webp 768w, /bond/no1-film/poster-v12-1280.webp 1280w, /bond/no1-film/poster-v12-1920.webp 1920w',
    },
    mobile: {
      mp4: '/bond/no1-film/bond-no1-v12m.mp4',
      webm: '/bond/no1-film/bond-no1-v12m.webm',
      poster: '/bond/no1-film/poster-v12m-1280.jpg',
      avifSrcSet:
        '/bond/no1-film/poster-v12m-768.avif 768w, /bond/no1-film/poster-v12m-1280.avif 1280w, /bond/no1-film/poster-v12m-1920.avif 1920w',
      webpSrcSet:
        '/bond/no1-film/poster-v12m-768.webp 768w, /bond/no1-film/poster-v12m-1280.webp 1280w, /bond/no1-film/poster-v12m-1920.webp 1920w',
    },
  },
  dna: {
    eyebrow: 'Precision',
    headline: 'Thirteen traits. One protocol.',
    body: 'Our Cannabis DNA Test reads how your body metabolizes cannabinoids, then matches you to a format, a ratio, and a starting protocol. Guesswork is not a wellness plan.',
    cta: 'See the thirteen traits',
  },
  transparency: {
    eyebrow: 'Transparency',
    body: 'Every batch we release is tested by a third-party laboratory. Enter a batch number to read its full profile.',
  },
  team: {
    eyebrow: 'People',
    headline: 'The work has names on it.',
    cta: 'The full team',
  },
  partners: {
    eyebrow: 'Manufacturing partners',
    headline: 'Now taking conversations with licensed brands.',
    body: 'We are building toward solventless processing for licensed brand partners in New York. If you would like to talk, write to us with the subject line Partnerships.',
    linkLabel: 'info@cedargrowthco.com',
    href: 'mailto:info@cedargrowthco.com?subject=Partnerships',
  },
  research: {
    eyebrow: 'Education',
    headline: 'Written like a laboratory, read like a library.',
    emptyNote:
      'No research notes are published yet. The index opens with the terpene and endocannabinoid pillars.',
    cta: 'Read the research',
  },
  find: {
    eyebrow: 'Availability',
    headline: 'Available across New York State.',
    cta: 'Find a dispensary',
  },
  meta: {
    // Home page metadata (spec Section C item 2). Title is absolute, not run
    // through the layout's "%s, CedarGrowth Organics" template, since Home is
    // the brand default already. Description reuses heroBody verbatim.
    title: 'CedarGrowth Organics',
    description: heroBody,
    ogImagePath: '/og/home.png',
    ogImageAlt:
      'Placeholder, specimen plate composition for CedarGrowth Organics',
  },
  placeholders: {
    hero: {
      family: 'raw material macro',
      alt: 'Placeholder, raw material macro of fresh frozen whole plant under raking light',
    },
    fiveLines: {
      family: 'specimen plate',
      altFor: (lineName: string) =>
        `Placeholder, specimen plate for the ${lineName} line`,
    },
    dna: {
      family: 'process documentary',
      alt: 'Placeholder, process documentary of a sample kit on stainless',
      image:
        'https://gncuknpulgzqnpxtxtry.supabase.co/storage/v1/object/public/Hero%20Images/CannabisIQ%202.jpg',
    },
    find: {
      family: 'map still',
      alt: 'Placeholder, map still of New York State with dispensary pins',
    },
  },
} as const;

export type HomeContent = typeof home;
