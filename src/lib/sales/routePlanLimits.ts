// Route-from-file limits and payment terms. Client safe: constants only.

export const PLAN_FILE_MAX_BYTES = 3 * 1024 * 1024;
export const PLAN_MAX_STOPS = 40;

export const PAYMENT_TERMS = ['prepaid', 'net_15', 'net_30', 'cod'] as const;
export type PaymentTerms = (typeof PAYMENT_TERMS)[number];
export const PAYMENT_TERMS_LABEL: Record<PaymentTerms, string> = { prepaid: 'Prepaid', net_15: 'Net 15', net_30: 'Net 30', cod: 'COD' };

export function isPaymentTerms(value: unknown): value is PaymentTerms {
  return typeof value === 'string' && (PAYMENT_TERMS as readonly string[]).includes(value);
}

export const PLAN_FILE_TYPES = 'Word (.docx), PDF, Excel (.xlsx), CSV or text';
export const PLAN_FILE_ACCEPT = '.docx,.pdf,.xlsx,.csv,.txt,.tsv,.md';
