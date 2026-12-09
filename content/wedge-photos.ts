// Created stills for the education wedges. Keyed by compound key.
// Resting wedges show the photograph. Hover and selection cover it with the color code.

const file = (name: string) => `/education/wedges/${name}.jpg`;

// Where the subject sits in each still, as fractions of the frame, and how
// tightly the wedge crops toward it. Defaults keep a centered subject.
export type WedgeFocus = { x: number; y: number; zoom: number };

export const WEDGE_FOCUS: Record<string, WedgeFocus> = {
  anandamide: { x: 0.22, y: 0.76, zoom: 2.7 },
  cb1: { x: 0.7, y: 0.58, zoom: 1.9 },
  cb2: { x: 0.48, y: 0.52, zoom: 1.75 },
  trpv1: { x: 0.32, y: 0.66, zoom: 2.1 },
  '5-ht1a': { x: 0.5, y: 0.5, zoom: 1.65 },
  gpr55: { x: 0.44, y: 0.44, zoom: 1.75 },
  'ppar-gamma': { x: 0.5, y: 0.55, zoom: 1.85 },
  'faah-magl': { x: 0.3, y: 0.5, zoom: 1.85 },
  'receptor-density': { x: 0.5, y: 0.5, zoom: 1.65 },
  'receptor-sensitivity': { x: 0.36, y: 0.54, zoom: 1.95 },
  'enzyme-activity': { x: 0.42, y: 0.46, zoom: 2.15 },
  metabolism: { x: 0.3, y: 0.5, zoom: 2.25 },
  limonene: { x: 0.62, y: 0.62, zoom: 1.7 },
  myrcene: { x: 0.42, y: 0.48, zoom: 1.65 },
  'beta-caryophyllene': { x: 0.48, y: 0.5, zoom: 1.6 },
  linalool: { x: 0.5, y: 0.5, zoom: 1.6 },
  'alpha-pinene': { x: 0.5, y: 0.48, zoom: 1.6 },
};

export const TERPENE_WEDGE_PHOTOS: Record<string, string> = {
  myrcene: file('wedge-myrcene'),
  'beta-caryophyllene': file('wedge-beta-caryophyllene'),
  linalool: file('wedge-linalool'),
  'alpha-pinene': file('wedge-alpha-pinene'),
  limonene: file('wedge-limonene'),
  'alpha-humulene': file('wedge-alpha-humulene'),
  nerolidol: file('wedge-nerolidol'),
  terpinolene: file('wedge-terpinolene'),
  ocimene: file('wedge-ocimene'),
  'alpha-bisabolol': file('wedge-alpha-bisabolol'),
  eucalyptol: file('wedge-eucalyptol'),
  geraniol: file('wedge-geraniol'),
  borneol: file('wedge-borneol'),
  'delta-3-carene': file('wedge-delta-3-carene'),
};

export const ECS_WEDGE_PHOTOS: Record<string, string> = {
  anandamide: file('anandamide-2ag'),
  cb1: file('cb1'),
  cb2: file('cb2'),
  trpv1: file('trpv1'),
  '5-ht1a': file('5-ht1a'),
  gpr55: file('gpr55'),
  'ppar-gamma': file('ppar-gamma'),
  'faah-magl': file('faah-magl'),
  'receptor-density': file('receptor-density'),
  'receptor-sensitivity': file('receptor-sensitivity'),
  'enzyme-activity': file('enzyme-activity'),
  metabolism: file('metabolism'),
};
