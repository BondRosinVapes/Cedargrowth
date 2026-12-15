// The eight step protocol. Copy matches the approved /method mock.
// Formulation and process only. The press window is not confirmed, so it
// stays UNKNOWN. Media is same-origin under public/method.

export type MethodStep = {
  n: string;
  index: number;
  title: string;
  body: string;
  frame?: string;
  width?: number;
  height?: number;
  alt: string;
  clip?: string;
  plate?: boolean;
  unknown?: { label: string; caption: string };
};

export const METHOD_EYEBROW = 'The method';
export const METHOD_TITLE = 'From fresh frozen whole plant to rosin.';
export const METHOD_LEDE =
  'A protocol document, not a story. Eight sequential steps, each one stated plainly, through to the third-party Certificate of Analysis.';

export const METHOD_STEPS: MethodStep[] = [
  {
    n: '01',
    index: 1,
    title: 'Input selection',
    body: 'Only fresh frozen whole plant, selected by hand.',
    frame: '/method/s01-frame.webp',
    width: 960,
    height: 960,
    alt: '',
    clip: '/method/carousel/s01-m.mp4',
  },
  {
    n: '02',
    index: 2,
    title: 'Cold water agitation',
    body: 'The fresh frozen plant is agitated in ice water. Cold keeps the resin heads intact and brittle so they separate cleanly.',
    frame: '/method/s02-frame.webp',
    width: 1280,
    height: 720,
    alt: '',
    clip: '/method/carousel/s02-m.mp4',
  },
  {
    n: '03',
    index: 3,
    title: 'Collection and sieving',
    body: 'Heads are collected, sieved, and graded. Only the full melt fractions carry through to pressing.',
    frame: '/method/s03-frame.webp',
    width: 1280,
    height: 720,
    alt: '',
    clip: '/method/carousel/s03-m.mp4',
  },
  {
    n: '04',
    index: 4,
    title: 'Freeze drying',
    body: 'The wet hash is freeze dried to pull water without heat, protecting the terpene profile before it is pressed.',
    frame: '/method/s04.webp',
    width: 1024,
    height: 576,
    alt: 'Process documentary of freeze drying',
  },
  {
    n: '05',
    index: 5,
    title: 'Rosin pressing',
    body: 'The dried hash is pressed between heated plates, held to a stated temperature and pressure window.',
    frame: '/method/s05-frame.webp',
    width: 1280,
    height: 720,
    alt: '',
    clip: '/method/carousel/s05-m.mp4',
    unknown: {
      label: 'Press window',
      caption: 'Temperature and pressure specification, pending confirmation.',
    },
  },
  {
    n: '06',
    index: 6,
    title: 'Cold cure',
    body: 'The fresh rosin is cold cured until it settles into a stable, homogenous consistency.',
    frame: '/method/s06.webp',
    width: 1080,
    height: 1080,
    alt: 'Process documentary of cold cure',
  },
  {
    n: '07',
    index: 7,
    title: 'Formulation by line',
    body: 'Cured rosin is formulated into one of the five lines by terpene profile and ratio.',
    frame: '/method/bond/s07-bond-lineup.webp',
    width: 1600,
    height: 1280,
    alt: 'Bond No.1 Dialed, No.2 Unwind and No.3 Peak devices with their boxes',
  },
  {
    n: '08',
    index: 8,
    title: 'Third-party verification',
    body: 'Every batch is sent to an independent laboratory. Nothing ships before its Certificate of Analysis is complete.',
    alt: 'Placeholder, process documentary of third-party verification',
    plate: true,
  },
];

export const METHOD_ECONOMICS = {
  yieldCaption: 'Yield per batch, pending confirmation.',
  note: 'Yield discipline is what funds the packaging, the testing, and the price.',
};

export const METHOD_ABSENCES = [
  'No hydrocarbons.',
  'No distillate.',
  'No cutting agents.',
  'No synthetic terpenes.',
];

export const CAROUSEL_LABEL = 'The CedarGrowth solventless line.';

export function scrubFrameSrc(frame: number) {
  const n = String(frame).padStart(3, '0');
  return `/method/scrub05/f${n}.webp`;
}

export const SCRUB_FRAMES = 120;

export type BondFace = {
  src: string;
  width: number;
  height: number;
  alt: string;
  kind: 'front' | 'side' | 'back';
};

export type BondPair = {
  id: string;
  typeName: string;
  no: string;
  accent: string;
  accentClass: 'pm-a1' | 'pm-a2' | 'pm-a3';
  dot: boolean;
  line: string;
  box: { src: string; width: number; height: number; alt: string };
  faces: BondFace[];
};

// Published Bond names. No. 3 has no middle dot. Accent colors are the
// darkened values from the approved mock.
export const BOND_PAIRS: BondPair[] = [
  {
    id: '1',
    typeName: 'No.1 · Dialed',
    no: 'No.1',
    accent: 'Dialed',
    accentClass: 'pm-a1',
    dot: true,
    line: 'For the daylight hours.',
    box: {
      src: '/method/bond/no1-box.webp',
      width: 394,
      height: 924,
      alt: 'Bond No. 1 Dialed box, front',
    },
    faces: [
      { src: '/method/bond/no1-front.webp', width: 407, height: 1594, alt: 'Bond No.1 Dialed device, front', kind: 'front' },
      { src: '/method/bond/no1-side.webp', width: 235, height: 1594, alt: '', kind: 'side' },
      { src: '/method/bond/no1-back.webp', width: 407, height: 1594, alt: '', kind: 'back' },
    ],
  },
  {
    id: '2',
    typeName: 'No.2 · Unwind',
    no: 'No.2',
    accent: 'Unwind',
    accentClass: 'pm-a2',
    dot: true,
    line: 'For the evening hours.',
    box: {
      src: '/method/bond/no2-box.webp',
      width: 396,
      height: 930,
      alt: 'Bond No. 2 Unwind box, front',
    },
    faces: [
      { src: '/method/bond/no2-front.webp', width: 407, height: 1594, alt: 'Bond No.2 Unwind device, front', kind: 'front' },
    ],
  },
  {
    id: '3',
    typeName: 'No.3 · Peak',
    no: 'No.3',
    accent: 'Peak',
    accentClass: 'pm-a3',
    dot: true,
    line: 'For the golden hour.',
    box: {
      src: '/method/bond/no3-box.webp',
      width: 396,
      height: 931,
      alt: 'Bond No. 3 Peak box, front',
    },
    faces: [
      { src: '/method/bond/no3-front.webp', width: 407, height: 1594, alt: 'Bond No.3 Peak device, front', kind: 'front' },
    ],
  },
];

export const BOND_SECTION_TITLE = 'No.1 · Dialed, No.2 · Unwind, No.3 · Peak';
