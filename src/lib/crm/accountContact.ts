// Phone and website stored on crm_account_field (0157), with the tighter
// checks from 0159. Blank becomes null. Anything outside the check is refused.

const PHONE_RE = /^[0-9 +().x-]{1,32}$/;
const WEBSITE_RE = /^https?:\/\//i;

export function parseAccountPhone(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!PHONE_RE.test(trimmed)) return { ok: false };
  return { ok: true, value: trimmed };
}

export function parseAccountWebsite(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > 500 || !WEBSITE_RE.test(trimmed)) return { ok: false };
  return { ok: true, value: trimmed };
}

// A later Hoodie directory row may fill crm_account_field.store_phone and
// website only where they are blank. The sales files matched by license do
// not carry those columns, so this is not called from the parser. A value
// that fails the check is ignored.
export function fillBlankStoreContact(
  current: { phone: string | null; website: string | null },
  incoming: { phone?: string | null; website?: string | null },
): { phone: string | null; website: string | null } {
  const parsedPhone = parseAccountPhone(incoming.phone ?? null);
  const parsedWebsite = parseAccountWebsite(incoming.website ?? null);
  return {
    phone: current.phone && current.phone.trim() ? current.phone : parsedPhone.ok ? parsedPhone.value : null,
    website: current.website && current.website.trim() ? current.website : parsedWebsite.ok ? parsedWebsite.value : null,
  };
}
