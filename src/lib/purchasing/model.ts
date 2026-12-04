// Purchasing shell: categories, statuses and input parsing for supplier
// inquiries. Pure module (shared by the API and the screen).
// No orders (Nabis handles orders and collections; Metrc is wholesale only).
// No Canix (access is undecided).

export const PURCHASING_CATEGORIES = [
  'fresh_frozen',
  'cured_trim',
  'smalls_prerolls',
  'extra_rosin',
  'distillate',
  'botanical_terpenes',
  'cannabis_terpenes',
  'hash',
  'premium_flower',
  'resin',
  'co_packing',
  'manufacturing',
  'white_labelling',
  'other',
] as const;
export type PurchasingCategory = (typeof PURCHASING_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<PurchasingCategory, string> = {
  fresh_frozen: 'Fresh frozen',
  cured_trim: 'Cured trim',
  smalls_prerolls: 'Smalls for prerolls',
  extra_rosin: 'Extra rosin',
  distillate: 'Distillate (for new manufacturing clients)',
  botanical_terpenes: 'Botanical terpenes',
  cannabis_terpenes: 'Cannabis terpenes',
  hash: 'Hash',
  premium_flower: 'Premium flower',
  resin: 'Resin',
  co_packing: 'Co-packing',
  manufacturing: 'Manufacturing',
  white_labelling: 'White labelling',
  other: 'Other',
};

export const INQUIRY_STATUSES = ['new', 'contacted', 'quoted', 'sampling', 'accepted', 'declined', 'closed'] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
export const STATUS_LABEL: Record<InquiryStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  quoted: 'Quoted',
  sampling: 'Sampling',
  accepted: 'Accepted',
  declined: 'Declined',
  closed: 'Closed',
};

export const QUANTITY_UNITS = ['g', 'kg', 'lb', 'ml', 'l', 'units'] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];
export const PRICE_BASES = ['per_g', 'per_kg', 'per_lb', 'per_ml', 'per_l', 'per_unit', 'total'] as const;
export type PriceBasis = (typeof PRICE_BASES)[number];
export const PRICE_BASIS_LABEL: Record<PriceBasis, string> = { per_g: 'per g', per_kg: 'per kg', per_lb: 'per lb', per_ml: 'per mL', per_l: 'per L', per_unit: 'per unit', total: 'total' };

export type Inquiry = {
  id: string;
  category: PurchasingCategory;
  categoryOther: string | null;
  supplierName: string;
  status: InquiryStatus;
  quantity: number | null;
  quantityUnit: QuantityUnit | null;
  quotedPriceCents: number | null;
  priceBasis: PriceBasis | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
};

// Database payload (snake case), only the keys being written.
export type InquiryWrite = Partial<{
  category: PurchasingCategory;
  category_other: string | null;
  supplier_name: string;
  status: InquiryStatus;
  quantity: string | null;
  quantity_unit: QuantityUnit | null;
  quoted_price_cents: string | null;
  price_basis: PriceBasis | null;
  notes: string;
}>;

type Parsed = { ok: true; value: InquiryWrite } | { ok: false; reason: string };

const has = (body: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(body, key);
const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

// Dollars as typed ("1,250.50", "$12") to whole cents, as a string for the RPC.
export function dollarsToCents(value: unknown): string | null | undefined {
  if (blank(value)) return null;
  const text = String(value).trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return undefined;
  const [whole, frac = ''] = text.split('.');
  return String(BigInt(whole) * 100n + BigInt(`${frac}00`.slice(0, 2)));
}

export function parseQuantity(value: unknown): string | null | undefined {
  if (blank(value)) return null;
  const text = String(value).trim().replace(/,/g, '');
  if (!/^\d{1,11}(\.\d{1,3})?$/.test(text) || Number(text) <= 0) return undefined;
  return text;
}

// mode create: category and supplier required. mode update: any subset.
// Pairs (quantity + unit, price + basis, other + description) are checked
// against the merged result by the caller for updates; here, within the body.
export function parseInquiry(body: Record<string, unknown>, mode: 'create' | 'update'): Parsed {
  const out: InquiryWrite = {};
  if (mode === 'create' || has(body, 'category')) {
    if (!oneOf(PURCHASING_CATEGORIES, body.category)) return { ok: false, reason: 'Choose a category from the list.' };
    out.category = body.category;
  }
  if (mode === 'create' || has(body, 'categoryOther') || out.category !== undefined) {
    const other = blank(body.categoryOther) ? null : String(body.categoryOther).trim();
    if (other && other.length > 120) return { ok: false, reason: 'The category description is too long.' };
    if (out.category === 'other' && !other) return { ok: false, reason: 'Describe the "Other" category.' };
    out.category_other = out.category && out.category !== 'other' ? null : other;
  }
  if (mode === 'create' || has(body, 'supplierName')) {
    const name = typeof body.supplierName === 'string' ? body.supplierName.trim() : '';
    if (!name || name.length > 160) return { ok: false, reason: 'Enter the supplier name (up to 160 characters).' };
    out.supplier_name = name;
  }
  if (has(body, 'status') || mode === 'create') {
    const status = blank(body.status) ? 'new' : body.status;
    if (!oneOf(INQUIRY_STATUSES, status)) return { ok: false, reason: 'That status is not recognized.' };
    out.status = status;
  }
  if (mode === 'create' || has(body, 'quantity') || has(body, 'quantityUnit')) {
    const q = parseQuantity(body.quantity);
    if (q === undefined) return { ok: false, reason: 'The quantity could not be read.' };
    const unit = blank(body.quantityUnit) ? null : body.quantityUnit;
    if (unit !== null && !oneOf(QUANTITY_UNITS, unit)) return { ok: false, reason: 'Choose a unit for the quantity.' };
    if ((q === null) !== (unit === null)) return { ok: false, reason: 'Give the quantity and its unit together.' };
    out.quantity = q;
    out.quantity_unit = unit as QuantityUnit | null;
  }
  if (mode === 'create' || has(body, 'quotedPrice') || has(body, 'priceBasis')) {
    const cents = dollarsToCents(body.quotedPrice);
    if (cents === undefined) return { ok: false, reason: 'The quoted price could not be read.' };
    const basis = blank(body.priceBasis) ? null : body.priceBasis;
    if (basis !== null && !oneOf(PRICE_BASES, basis)) return { ok: false, reason: 'Choose what the price is per.' };
    if ((cents === null) !== (basis === null)) return { ok: false, reason: 'Give the quoted price and what it is per together.' };
    out.quoted_price_cents = cents;
    out.price_basis = basis as PriceBasis | null;
  }
  if (mode === 'create' || has(body, 'notes')) {
    const notes = blank(body.notes) ? '' : String(body.notes);
    if (notes.length > 4000) return { ok: false, reason: 'Notes are too long (4000 characters).' };
    out.notes = notes;
  }
  if (mode === 'update' && Object.keys(out).length === 0) return { ok: false, reason: 'Nothing to change.' };
  return { ok: true, value: out };
}

export function inquiryFromRow(row: Record<string, unknown>): Inquiry | null {
  if (!row || typeof row.id !== 'string' || !oneOf(PURCHASING_CATEGORIES, row.category) || !oneOf(INQUIRY_STATUSES, row.status)) return null;
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  return {
    id: row.id,
    category: row.category,
    categoryOther: typeof row.category_other === 'string' ? row.category_other : null,
    supplierName: String(row.supplier_name ?? ''),
    status: row.status,
    quantity: num(row.quantity),
    quantityUnit: oneOf(QUANTITY_UNITS, row.quantity_unit) ? row.quantity_unit : null,
    quotedPriceCents: num(row.quoted_price_cents),
    priceBasis: oneOf(PRICE_BASES, row.price_basis) ? row.price_basis : null,
    notes: String(row.notes ?? ''),
    createdBy: String(row.created_by ?? ''),
    createdAt: String(row.created_at ?? ''),
    updatedBy: String(row.updated_by ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

export function categoryLabel(i: Pick<Inquiry, 'category' | 'categoryOther'>): string {
  return i.category === 'other' && i.categoryOther ? `Other: ${i.categoryOther}` : CATEGORY_LABEL[i.category];
}

export function formatPrice(cents: number | null, basis: PriceBasis | null): string {
  if (cents === null || basis === null) return 'No quote yet';
  const dollars = (cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return `$${dollars} ${PRICE_BASIS_LABEL[basis]}`;
}

// ---------------------------------------------------------------- list views
// Pure helpers for the inquiry list. Everything here is derived from rows
// already stored; nothing is invented and nothing is sent anywhere.

// Statuses that still need work. Accepted, declined and closed are finished.
export const OPEN_STATUSES: readonly InquiryStatus[] = ['new', 'contacted', 'quoted', 'sampling'];

export type InquirySort = 'updated' | 'supplier' | 'status';
export type InquiryFilter = { category: PurchasingCategory | 'all'; status: InquiryStatus | 'open' | 'all'; query: string };

export function filterInquiries(rows: readonly Inquiry[], filter: InquiryFilter): Inquiry[] {
  const needle = filter.query.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter.category !== 'all' && r.category !== filter.category) return false;
    if (filter.status === 'open' ? !OPEN_STATUSES.includes(r.status) : filter.status !== 'all' && r.status !== filter.status) return false;
    if (needle && !`${r.supplierName} ${categoryLabel(r)} ${r.notes}`.toLowerCase().includes(needle)) return false;
    return true;
  });
}

export function sortInquiries(rows: readonly Inquiry[], sort: InquirySort): Inquiry[] {
  const out = [...rows];
  if (sort === 'supplier') out.sort((a, b) => a.supplierName.localeCompare(b.supplierName) || b.updatedAt.localeCompare(a.updatedAt));
  else if (sort === 'status') out.sort((a, b) => INQUIRY_STATUSES.indexOf(a.status) - INQUIRY_STATUSES.indexOf(b.status) || b.updatedAt.localeCompare(a.updatedAt));
  else out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return out;
}

export function countByStatus(rows: readonly Inquiry[]): Record<InquiryStatus, number> {
  const out = Object.fromEntries(INQUIRY_STATUSES.map((s) => [s, 0])) as Record<InquiryStatus, number>;
  for (const r of rows) out[r.status] += 1;
  return out;
}

export function countByCategory(rows: readonly Inquiry[]): Record<PurchasingCategory, number> {
  const out = Object.fromEntries(PURCHASING_CATEGORIES.map((c) => [c, 0])) as Record<PurchasingCategory, number>;
  for (const r of rows) out[r.category] += 1;
  return out;
}

export type QuoteRange = { basis: PriceBasis; lowCents: number; highCents: number; quotes: number };

// Quoted prices for one category, compared only within the same price basis
// (a per-lb price and a per-kg price are never mixed). Declined inquiries are
// left out: they are not live offers.
export function quoteRanges(rows: readonly Inquiry[], category: PurchasingCategory): QuoteRange[] {
  const byBasis = new Map<PriceBasis, number[]>();
  for (const r of rows) {
    if (r.category !== category || r.status === 'declined' || r.quotedPriceCents === null || r.priceBasis === null) continue;
    byBasis.set(r.priceBasis, [...(byBasis.get(r.priceBasis) ?? []), r.quotedPriceCents]);
  }
  return PRICE_BASES.filter((b) => byBasis.has(b)).map((basis) => {
    const list = byBasis.get(basis) ?? [];
    return { basis, lowCents: Math.min(...list), highCents: Math.max(...list), quotes: list.length };
  });
}

export function formatRange(range: QuoteRange): string {
  const fmt = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const price = range.lowCents === range.highCents ? fmt(range.lowCents) : `${fmt(range.lowCents)} to ${fmt(range.highCents)}`;
  return `${price} ${PRICE_BASIS_LABEL[range.basis]} (${range.quotes} ${range.quotes === 1 ? 'quote' : 'quotes'})`;
}
