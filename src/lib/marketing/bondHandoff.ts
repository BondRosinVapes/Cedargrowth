// Social Admin handoff. Pure: the route passes the session it already resolved.
// This file does not read cookies, does not call Supabase, and does not use
// the service-role key. The private key is read from the env argument only
// and is never logged or put in the response.

import { importPKCS8, SignJWT } from 'jose';
import { SALES_SIGNIN_PATH } from '@/lib/crm/engine';
import { MUST_CHANGE_PATH } from '@/lib/portals/mustChange';
import { normalizeEmail } from '@/lib/portals/model';

export const HANDOFF_ISS = 'cedargrowth-crm';
export const HANDOFF_AUD = 'bond-vauxhall-social';
export const HANDOFF_TTL_SECONDS = 60;
export const HANDOFF_ACTION = 'https://www.bondvapes.com/api/vauxhall/social/handoff';
export const HANDOFF_UNAVAILABLE = 'Social Admin is not set up.';

const COMPANY_DOMAIN = 'cedargrowthco.com';
const ROLE_ORDER = ['admin', 'marketing', 'sales_manager', 'purchasing', 'salesperson'] as const;

export type HandoffInput = {
  portalsEnabled: boolean;
  signedIn: boolean;
  mustChangePassword: boolean;
  userId: string | null;
  email: string | null;
  roles: readonly string[];
  canOpenMarketing: boolean;
  env: Record<string, string | undefined>;
  // Sec-Fetch-Site from the request. null when the header is absent.
  fetchSite: string | null;
  now?: number;
  jti?: string;
};

// Same-origin clicks (including the Marketing tab) and direct navigation
// (Sec-Fetch-Site: none) may mint a token. A missing header is allowed, matching
// the portal write helpers, which treat an absent value as not cross-site.
// same-site and cross-site are rejected. The token format is unchanged.
export function handoffFetchSiteAllowed(site: string | null): boolean {
  return !site || site === 'same-origin' || site === 'none';
}

export type HandoffResult = {
  status: number;
  body: string;
  contentType: string;
  location?: string;
  csp?: string;
};

export function companyEmail(value: unknown): string | null {
  const email = normalizeEmail(value);
  if (!email) return null;
  const domain = email.slice(email.lastIndexOf('@') + 1);
  return domain === COMPANY_DOMAIN ? email : null;
}

export function crmRoleFor(roles: readonly string[]): string | null {
  for (const role of ROLE_ORDER) {
    if (roles.includes(role)) return role;
  }
  return null;
}

function readPrivateKey(env: Record<string, string | undefined>): string | null {
  const raw = env.CRM_HANDOFF_PRIVATE_KEY;
  if (typeof raw !== 'string') return null;
  const pem = (raw.includes('\n') ? raw : raw.replace(/\\n/g, '\n')).trim();
  if (!pem.startsWith('-----BEGIN ') || !pem.includes('PRIVATE KEY-----')) return null;
  return pem;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function handoffDocument(token: string, nonce: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Continue to Social Admin</title>
</head>
<body>
<p>Continue to Social Admin.</p>
<form id="handoff" method="post" action="${HANDOFF_ACTION}" referrerpolicy="no-referrer">
<input type="hidden" name="token" value="${escapeAttr(token)}">
<button type="submit">Continue</button>
</form>
<script nonce="${escapeAttr(nonce)}">document.getElementById("handoff").submit()</script>
</body>
</html>
`;
}

export function handoffHeaders(result: HandoffResult): Record<string, string> {
  const headers: Record<string, string> = {
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    'content-type': result.contentType,
    'x-content-type-options': 'nosniff',
  };
  if (result.csp) headers['content-security-policy'] = result.csp;
  return headers;
}

function plain(status: number, body: string, location?: string): HandoffResult {
  return {
    status,
    body,
    contentType: 'text/plain; charset=utf-8',
    location,
    csp: "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
}

export async function handleBondHandoff(input: HandoffInput): Promise<HandoffResult> {
  if (!handoffFetchSiteAllowed(input.fetchSite)) return plain(403, 'Request was rejected.');
  if (!input.portalsEnabled) return plain(404, 'Not found');
  if (!input.signedIn) return plain(307, '', SALES_SIGNIN_PATH);
  if (input.mustChangePassword) return plain(307, '', MUST_CHANGE_PATH);

  const email = companyEmail(input.email);
  const role = crmRoleFor(input.roles);
  const userId = typeof input.userId === 'string' ? input.userId.trim() : '';
  if (!email || !role || !userId) return plain(403, 'Forbidden');
  // Same cloak as /marketing: a company employee who cannot open Marketing
  // gets no token and no handoff page.
  if (!input.canOpenMarketing) return plain(404, 'Not found');

  const pem = readPrivateKey(input.env);
  if (!pem) return plain(503, HANDOFF_UNAVAILABLE);

  try {
    const key = await importPKCS8(pem, 'EdDSA');
    const iat = Math.floor((input.now ?? Date.now()) / 1000);
    const exp = iat + HANDOFF_TTL_SECONDS;
    const jti = input.jti ?? crypto.randomUUID();
    const token = await new SignJWT({ email, crm_role: role })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
      .setIssuer(HANDOFF_ISS)
      .setAudience(HANDOFF_AUD)
      .setSubject(userId)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .setJti(jti)
      .sign(key);
    const nonce = crypto.randomUUID();
    return {
      status: 200,
      body: handoffDocument(token, nonce),
      contentType: 'text/html; charset=utf-8',
      csp: `default-src 'none'; base-uri 'none'; form-action https://www.bondvapes.com; frame-ancestors 'none'; script-src 'nonce-${nonce}'`,
    };
  } catch {
    return plain(503, HANDOFF_UNAVAILABLE);
  }
}
