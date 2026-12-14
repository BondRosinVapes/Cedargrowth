// Payment terms, discount and wholesale price on one store.
// The portal save is the only write. A rep may set these on an assigned
// store. A manager or an admin may set them on any store.

import { PAYMENT_TERMS_LABEL, isPaymentTerms, type PaymentTerms } from './routePlanLimits';

export type AccountCommercial = {
  paymentTerms: PaymentTerms | null;
  discountPercent: number | null;
  wholesalePriceCents: number | null;
};

export const EMPTY_COMMERCIAL: AccountCommercial = {
  paymentTerms: null,
  discountPercent: null,
  wholesalePriceCents: null,
};

export type CommercialPatch = {
  paymentTerms?: PaymentTerms | null;
  discountPercent?: number | null;
  wholesalePriceCents?: number | null;
};

const MAX_WHOLESALE_CENTS = 100_000_000;

export function parseCommercialPatch(body: Record<string, unknown>): { ok: true; patch: CommercialPatch } | { ok: false; reason: string } {
  const patch: CommercialPatch = {};
  if (body.paymentTerms !== undefined) {
    if (body.paymentTerms === '' || body.paymentTerms === null) patch.paymentTerms = null;
    else if (!isPaymentTerms(body.paymentTerms)) return { ok: false, reason: 'Payment terms must be Prepaid, Net 15, Net 30 or COD.' };
    else patch.paymentTerms = body.paymentTerms;
  }
  if (body.discountPercent !== undefined) {
    const parsed = parseDiscount(body.discountPercent);
    if (!parsed.ok) return parsed;
    patch.discountPercent = parsed.value;
  }
  if (body.wholesalePrice !== undefined) {
    const parsed = parseWholesaleDollars(body.wholesalePrice);
    if (!parsed.ok) return parsed;
    patch.wholesalePriceCents = parsed.cents;
  }
  return { ok: true, patch };
}

function parseDiscount(value: unknown): { ok: true; value: number | null } | { ok: false; reason: string } {
  if (value === '' || value === null) return { ok: true, value: null };
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false, reason: 'Discount is a percent from 0 to 100, with at most two decimal places.' };
  const n = Number(text);
  if (n > 100) return { ok: false, reason: 'Discount is a percent from 0 to 100, with at most two decimal places.' };
  return { ok: true, value: n };
}

function parseWholesaleDollars(value: unknown): { ok: true; cents: number | null } | { ok: false; reason: string } {
  if (value === '' || value === null) return { ok: true, cents: null };
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false, reason: 'Wholesale price is a dollar amount from 0 to 1000000, with at most two decimal places.' };
  const cents = Math.round(Number(text) * 100);
  if (cents > MAX_WHOLESALE_CENTS) return { ok: false, reason: 'Wholesale price is a dollar amount from 0 to 1000000, with at most two decimal places.' };
  return { ok: true, cents };
}

export function applyCommercial(current: AccountCommercial, patch: CommercialPatch): AccountCommercial {
  return {
    paymentTerms: patch.paymentTerms !== undefined ? patch.paymentTerms : current.paymentTerms,
    discountPercent: patch.discountPercent !== undefined ? patch.discountPercent : current.discountPercent,
    wholesalePriceCents: patch.wholesalePriceCents !== undefined ? patch.wholesalePriceCents : current.wholesalePriceCents,
  };
}

export function commercialChanged(before: AccountCommercial, after: AccountCommercial): boolean {
  return before.paymentTerms !== after.paymentTerms
    || before.discountPercent !== after.discountPercent
    || before.wholesalePriceCents !== after.wholesalePriceCents;
}

function termsLabel(value: PaymentTerms | null): string {
  return value ? PAYMENT_TERMS_LABEL[value] : 'Not set';
}

function discountLabel(value: number | null): string {
  return value === null ? 'Not set' : `${value}%`;
}

function priceLabel(cents: number | null): string {
  return cents === null ? 'Not set' : `$${(cents / 100).toFixed(2)}`;
}

// One line per field that changed. The actor and the old and new values are
// in the line the activity list shows. The row also stores the actor and the time.
export function commercialHistory(before: AccountCommercial, after: AccountCommercial, actor: string): string[] {
  const lines: string[] = [];
  if (before.paymentTerms !== after.paymentTerms) lines.push(`Payment terms: ${termsLabel(before.paymentTerms)} to ${termsLabel(after.paymentTerms)} by ${actor}`);
  if (before.discountPercent !== after.discountPercent) lines.push(`Discount: ${discountLabel(before.discountPercent)} to ${discountLabel(after.discountPercent)} by ${actor}`);
  if (before.wholesalePriceCents !== after.wholesalePriceCents) lines.push(`Wholesale price: ${priceLabel(before.wholesalePriceCents)} to ${priceLabel(after.wholesalePriceCents)} by ${actor}`);
  return lines;
}

export function discountDisplay(value: number | null): string {
  return value === null ? '' : String(value);
}

export function wholesaleDisplay(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2);
}
