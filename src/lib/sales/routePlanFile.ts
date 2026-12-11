// Route from a drafted plan (Gary, Dec 10 2026). Someone drops a Word, PDF,
// Excel, CSV or text file; the portal reads the text, finds the CedarGrowth
// stores it names among the stores that person may see, and orders them best
// payers first (Prepaid, Net 15, Net 30, terms not set, COD), then by Hoodie
// total sales, highest first. Lines that match no store are listed back, never
// guessed. Server only.


import { PAYMENT_TERMS, PAYMENT_TERMS_LABEL, PLAN_FILE_MAX_BYTES, PLAN_MAX_STOPS, isPaymentTerms, type PaymentTerms } from './routePlanLimits';

export { PAYMENT_TERMS, PAYMENT_TERMS_LABEL, PLAN_FILE_MAX_BYTES, PLAN_MAX_STOPS, isPaymentTerms, type PaymentTerms };

// Best payer first. Stores with no terms on file sit between Net 30 and COD.
export function payerRank(terms: PaymentTerms | null | undefined): number {
  if (terms === 'prepaid') return 0;
  if (terms === 'net_15') return 1;
  if (terms === 'net_30') return 2;
  if (terms === 'cod') return 4;
  return 3;
}

export type PlanFileKind = 'docx' | 'pdf' | 'xlsx' | 'text';

export function planFileKind(name: string, mime: string | null): PlanFileKind | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.docx') || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (lower.endsWith('.xlsx') || mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  if (/\.(csv|txt|tsv|md)$/.test(lower) || (mime ?? '').startsWith('text/')) return 'text';
  return null;
}

export { PLAN_FILE_TYPES } from './routePlanLimits';

// Reads the file to plain text, one entry per line. Old .doc and .xls files are
// not read: save them as .docx or .xlsx first.
export async function planFileText(kind: PlanFileKind, data: Buffer): Promise<string> {
  if (kind === 'text') return data.toString('utf8');
  if (kind === 'docx') {
    const mammoth = await import('mammoth');
    const out = await mammoth.extractRawText({ buffer: data });
    return out.value;
  }
  if (kind === 'pdf') {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const out = await extractText(pdf, { mergePages: false });
    return (Array.isArray(out.text) ? out.text : [out.text]).join('\n');
  }
  const ExcelJS = (await import('exceljs')).default;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data as unknown as ArrayBuffer);
  const lines: string[] = [];
  book.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      const cells = (row.values as unknown[]).slice(1).map((cell) => cellText(cell)).filter(Boolean);
      if (cells.length) lines.push(cells.join(' | '));
    });
  });
  return lines.join('\n');
}

function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object') {
    const c = cell as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (Array.isArray(c.richText)) return c.richText.map((part) => part.text).join('');
    if (typeof c.text === 'string') return c.text;
    if (c.result !== undefined) return String(c.result);
    return '';
  }
  return String(cell).trim();
}

const NOISE = new Set(['the', 'inc', 'llc', 'co', 'corp', 'ltd', 'dispensary', 'dispensaries', 'cannabis', 'shop', 'store', 'and', 'of', 'ny', 'nys']);

export function nameKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word && !NOISE.has(word))
    .join(' ');
}

function licenseKey(value: string | null): string | null {
  if (!value) return null;
  const key = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return key.length >= 6 ? key : null;
}

// The few fields a plan needs from a store. Sales portal rows and the
// Marketing target rows both fit.
export type PlanStore = { id: string; displayName: string; city: string | null; licenseRef: string | null; licenseName?: string | null; hoodieName?: string | null; totalK: number | null };

export type PlanMatch<T extends PlanStore = PlanStore> = { stops: T[]; unmatched: string[]; ambiguous: string[] };

// A line matches a store when it holds the store's license number, or the
// store's whole name (after dropping words like "dispensary" and "LLC") as
// whole words. A name shared by several stores (chains) also needs the city
// on the same line; otherwise the line is listed as unclear.
export function matchPlanStores<T extends PlanStore>(text: string, rows: readonly T[]): PlanMatch<T> {
  const byLicense = new Map<string, T>();
  const byName = new Map<string, T[]>();
  for (const row of rows) {
    const lic = licenseKey(row.licenseRef);
    if (lic) byLicense.set(lic, row);
    for (const name of [row.displayName, row.licenseName, row.hoodieName]) {
      const key = name ? nameKey(name) : '';
      if (key.length < 3) continue;
      const list = byName.get(key) ?? [];
      if (!list.includes(row)) list.push(row);
      byName.set(key, list);
    }
  }
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const seen = new Set<string>();
  const stops: T[] = [];
  const unmatched: string[] = [];
  const ambiguous: string[] = [];
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line.length >= 3);
  for (const line of lines) {
    const compact = line.toUpperCase().replace(/[^A-Z0-9]/g, '');
    let found: T | null = null;
    for (const [lic, row] of byLicense) {
      if (compact.includes(lic)) {
        found = row;
        break;
      }
    }
    let unclear = false;
    if (!found) {
      const key = ` ${nameKey(line)} `;
      for (const name of names) {
        if (!key.includes(` ${name} `)) continue;
        const list = byName.get(name) ?? [];
        if (list.length === 1) found = list[0];
        else {
          const lower = line.toLowerCase();
          const inCity = list.filter((row) => row.city && lower.includes(row.city.toLowerCase()));
          if (inCity.length === 1) found = inCity[0];
          else unclear = true;
        }
        break;
      }
    }
    if (found) {
      if (!seen.has(found.id)) {
        seen.add(found.id);
        stops.push(found);
      }
    } else if (unclear) {
      if (ambiguous.length < 50) ambiguous.push(line.slice(0, 160));
    } else if (/[a-z]{3}/i.test(line) && unmatched.length < 50) {
      unmatched.push(line.slice(0, 160));
    }
  }
  return { stops, unmatched, ambiguous };
}

// Best payers first, then Hoodie total sales highest first. A store with no
// sales figure goes last in its payer group. Ties keep the file's order.
export function rankPlanStops<T extends PlanStore>(stops: readonly T[], terms: ReadonlyMap<string, PaymentTerms>): T[] {
  return stops
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const pay = payerRank(terms.get(a.row.id)) - payerRank(terms.get(b.row.id));
      if (pay !== 0) return pay;
      const sa = a.row.totalK;
      const sb = b.row.totalK;
      if (sa !== sb) {
        if (sa === null) return 1;
        if (sb === null) return -1;
        return sb - sa;
      }
      return a.index - b.index;
    })
    .map((item) => item.row);
}
