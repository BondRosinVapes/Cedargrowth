// Specimen plates for the education index drawers.
// Captions are the manifest name, formula, and PubChem CID.
// CBE and CBL omit the formula because the drawer copy says it is UNKNOWN.
// Ocimene, THCA, THCB, and CBT are not included.

export type Structure = {
  key: string;
  name: string;
  formula: string | null;
  cid: number;
  alt: string;
  src: string;
};

export const STRUCTURES: Record<string, Structure[]> = {
  "myrcene": [
    {
      key: "myrcene",
      name: "Myrcene",
      formula: "C10H16",
      cid: 31253,
      alt: "Skeletal structure of myrcene",
      src: "/structures/myrcene.svg",
    },
  ],
  "beta-caryophyllene": [
    {
      key: "beta-caryophyllene",
      name: "Beta-caryophyllene",
      formula: "C15H24",
      cid: 5281515,
      alt: "Skeletal structure of beta-caryophyllene",
      src: "/structures/beta-caryophyllene.svg",
    },
  ],
  "linalool": [
    {
      key: "linalool",
      name: "Linalool",
      formula: "C10H18O",
      cid: 6549,
      alt: "Skeletal structure of linalool",
      src: "/structures/linalool.svg",
    },
  ],
  "alpha-pinene": [
    {
      key: "alpha-pinene",
      name: "Alpha-pinene",
      formula: "C10H16",
      cid: 6654,
      alt: "Skeletal structure of alpha-pinene",
      src: "/structures/alpha-pinene.svg",
    },
  ],
  "limonene": [
    {
      key: "limonene",
      name: "Limonene",
      formula: "C10H16",
      cid: 22311,
      alt: "Skeletal structure of limonene",
      src: "/structures/limonene.svg",
    },
  ],
  "alpha-humulene": [
    {
      key: "alpha-humulene",
      name: "Alpha-humulene",
      formula: "C15H24",
      cid: 5281520,
      alt: "Skeletal structure of alpha-humulene",
      src: "/structures/alpha-humulene.svg",
    },
  ],
  "nerolidol": [
    {
      key: "nerolidol",
      name: "Nerolidol",
      formula: "C15H26O",
      cid: 5284507,
      alt: "Skeletal structure of nerolidol",
      src: "/structures/nerolidol.svg",
    },
  ],
  "terpinolene": [
    {
      key: "terpinolene",
      name: "Terpinolene",
      formula: "C10H16",
      cid: 11463,
      alt: "Skeletal structure of terpinolene",
      src: "/structures/terpinolene.svg",
    },
  ],
  "alpha-bisabolol": [
    {
      key: "alpha-bisabolol",
      name: "Alpha-bisabolol",
      formula: "C15H26O",
      cid: 10586,
      alt: "Skeletal structure of alpha-bisabolol",
      src: "/structures/alpha-bisabolol.svg",
    },
  ],
  "eucalyptol": [
    {
      key: "eucalyptol",
      name: "Eucalyptol",
      formula: "C10H18O",
      cid: 2758,
      alt: "Skeletal structure of eucalyptol",
      src: "/structures/eucalyptol.svg",
    },
  ],
  "geraniol": [
    {
      key: "geraniol",
      name: "Geraniol",
      formula: "C10H18O",
      cid: 637566,
      alt: "Skeletal structure of geraniol",
      src: "/structures/geraniol.svg",
    },
  ],
  "borneol": [
    {
      key: "borneol",
      name: "Borneol",
      formula: "C10H18O",
      cid: 64685,
      alt: "Skeletal structure of borneol",
      src: "/structures/borneol.svg",
    },
  ],
  "delta-3-carene": [
    {
      key: "delta-3-carene",
      name: "Delta-3-carene",
      formula: "C10H16",
      cid: 26049,
      alt: "Skeletal structure of delta-3-carene",
      src: "/structures/delta-3-carene.svg",
    },
  ],
  "thc": [
    {
      key: "thc",
      name: "Tetrahydrocannabinol (THC)",
      formula: "C21H30O2",
      cid: 16078,
      alt: "Skeletal structure of tetrahydrocannabinol (THC)",
      src: "/structures/thc.svg",
    },
  ],
  "cbd": [
    {
      key: "cbd",
      name: "Cannabidiol (CBD)",
      formula: "C21H30O2",
      cid: 644019,
      alt: "Skeletal structure of cannabidiol (CBD)",
      src: "/structures/cbd.svg",
    },
  ],
  "cbg": [
    {
      key: "cbg",
      name: "Cannabigerol (CBG)",
      formula: "C21H32O2",
      cid: 5315659,
      alt: "Skeletal structure of cannabigerol (CBG)",
      src: "/structures/cbg.svg",
    },
  ],
  "cbc": [
    {
      key: "cbc",
      name: "Cannabichromene (CBC)",
      formula: "C21H30O2",
      cid: 30219,
      alt: "Skeletal structure of cannabichromene (CBC)",
      src: "/structures/cbc.svg",
    },
  ],
  "cbn": [
    {
      key: "cbn",
      name: "Cannabinol (CBN)",
      formula: "C21H26O2",
      cid: 2543,
      alt: "Skeletal structure of cannabinol (CBN)",
      src: "/structures/cbn.svg",
    },
  ],
  "thcv": [
    {
      key: "thcv",
      name: "Tetrahydrocannabivarin (THCV)",
      formula: "C19H26O2",
      cid: 93147,
      alt: "Skeletal structure of tetrahydrocannabivarin (THCV)",
      src: "/structures/thcv.svg",
    },
  ],
  "cbdv": [
    {
      key: "cbdv",
      name: "Cannabidivarin (CBDV)",
      formula: "C19H26O2",
      cid: 11601669,
      alt: "Skeletal structure of cannabidivarin (CBDV)",
      src: "/structures/cbdv.svg",
    },
  ],
  "cbcv": [
    {
      key: "cbcv",
      name: "Cannabichromevarin (CBCV)",
      formula: "C19H26O2",
      cid: 6451726,
      alt: "Skeletal structure of cannabichromevarin (CBCV)",
      src: "/structures/cbcv.svg",
    },
  ],
  "cbgv": [
    {
      key: "cbgv",
      name: "Cannabigerovarin (CBGV)",
      formula: "C19H28O2",
      cid: 59444407,
      alt: "Skeletal structure of cannabigerovarin (CBGV)",
      src: "/structures/cbgv.svg",
    },
  ],
  "cbga": [
    {
      key: "cbga",
      name: "Cannabigerolic acid (CBGA)",
      formula: "C22H32O4",
      cid: 6449999,
      alt: "Skeletal structure of cannabigerolic acid (CBGA)",
      src: "/structures/cbga.svg",
    },
  ],
  "cbda": [
    {
      key: "cbda",
      name: "Cannabidiolic acid (CBDA)",
      formula: "C22H30O4",
      cid: 160570,
      alt: "Skeletal structure of cannabidiolic acid (CBDA)",
      src: "/structures/cbda.svg",
    },
  ],
  "cbca": [
    {
      key: "cbca",
      name: "Cannabichromenic acid (CBCA)",
      formula: "C22H30O4",
      cid: 3084339,
      alt: "Skeletal structure of cannabichromenic acid (CBCA)",
      src: "/structures/cbca.svg",
    },
  ],
  "cbdva": [
    {
      key: "cbdva",
      name: "Cannabidivarinic acid (CBDVA)",
      formula: "C20H26O4",
      cid: 59444387,
      alt: "Skeletal structure of cannabidivarinic acid (CBDVA)",
      src: "/structures/cbdva.svg",
    },
  ],
  "thcp": [
    {
      key: "thcp",
      name: "Tetrahydrocannabiphorol (THCP)",
      formula: "C23H34O2",
      cid: 6453074,
      alt: "Skeletal structure of tetrahydrocannabiphorol (THCP)",
      src: "/structures/thcp.svg",
    },
  ],
  "cbdp": [
    {
      key: "cbdp",
      name: "Cannabidiphorol (CBDP)",
      formula: "C23H34O2",
      cid: 49873141,
      alt: "Skeletal structure of cannabidiphorol (CBDP)",
      src: "/structures/cbdp.svg",
    },
  ],
  "cbdb": [
    {
      key: "cbdb",
      name: "Cannabidibutol (CBDB)",
      formula: "C20H28O2",
      cid: 59444413,
      alt: "Skeletal structure of cannabidibutol (CBDB)",
      src: "/structures/cbdb.svg",
    },
  ],
  "cbe": [
    {
      key: "cbe",
      name: "Cannabielsoin (CBE)",
      formula: null,
      cid: 162113,
      alt: "Skeletal structure of cannabielsoin (CBE)",
      src: "/structures/cbe.svg",
    },
  ],
  "cbl": [
    {
      key: "cbl",
      name: "Cannabicyclol (CBL)",
      formula: null,
      cid: 59444380,
      alt: "Skeletal structure of cannabicyclol (CBL)",
      src: "/structures/cbl.svg",
    },
  ],
  anandamide: [
    {
      key: "anandamide",
      name: "Anandamide",
      formula: "C22H37NO2",
      cid: 5281969,
      alt: "Skeletal structure of Anandamide",
      src: "/structures/anandamide.svg",
    },
    {
      key: "2-ag",
      name: "2-Arachidonoylglycerol (2-AG)",
      formula: "C23H38O4",
      cid: 5282280,
      alt: "Skeletal structure of 2-Arachidonoylglycerol (2-AG)",
      src: "/structures/2-ag.svg",
    },
  ],
};
