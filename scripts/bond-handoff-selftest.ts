// Social Admin handoff. Throwaway Ed25519 key only. No database, no network,
// no committed secret.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/bond-handoff-selftest.ts

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeJwt, decodeProtectedHeader, exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { SALES_SIGNIN_PATH } from '../src/lib/crm/engine.ts';
import { MUST_CHANGE_PATH } from '../src/lib/portals/mustChange.ts';
import {
  HANDOFF_ACTION,
  HANDOFF_AUD,
  HANDOFF_ISS,
  HANDOFF_TTL_SECONDS,
  HANDOFF_UNAVAILABLE,
  companyEmail,
  handleBondHandoff,
  handoffFetchSiteAllowed,
  handoffHeaders,
  type HandoffInput,
} from '../src/lib/marketing/bondHandoff.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}

const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
const pem = await exportPKCS8(privateKey);
const NOW = Date.now();
const JTI = '11111111-1111-4111-8111-111111111111';

function input(over: Partial<HandoffInput> = {}): HandoffInput {
  return {
    portalsEnabled: true,
    signedIn: true,
    mustChangePassword: false,
    userId: 'user-1',
    email: 'Torrie@CedarGrowthCo.com',
    roles: ['marketing'],
    canOpenMarketing: true,
    env: { CRM_HANDOFF_PRIVATE_KEY: pem },
    fetchSite: 'same-origin',
    now: NOW,
    jti: JTI,
    ...over,
  };
}

check(companyEmail('  Torrie@CedarGrowthCo.com ') === 'torrie@cedargrowthco.com', 'a company address is lowercased');
check(companyEmail('torrie@notcedargrowthco.com') === null && companyEmail('torrie@cedargrowthco.com.evil') === null && companyEmail('torrie@gmail.com') === null, 'only the cedargrowthco.com domain is accepted');

{
  const missing = await handleBondHandoff(input({ signedIn: false, env: {} }));
  const headers = handoffHeaders(missing);
  check(missing.status === 307 && missing.location === SALES_SIGNIN_PATH && !missing.body.includes('eyJ'), 'unauthenticated visitors are redirected to sign-in and no token is minted');
  check(headers['cache-control'] === 'no-store' && headers['referrer-policy'] === 'no-referrer' && headers['x-frame-options'] === 'DENY', 'the redirect is not stored, not referred, and not frameable');
}

{
  const outsider = await handleBondHandoff(input({ email: 'person@gmail.com', roles: [], canOpenMarketing: false, env: {} }));
  check(outsider.status === 403 && outsider.body === 'Forbidden' && !outsider.body.includes('eyJ'), 'a signed-in person who is not an employee gets 403 and no token');
  const otherDomain = await handleBondHandoff(input({ email: 'robyn@gmail.com', roles: ['marketing'] }));
  check(otherDomain.status === 403, 'a marketing role on another domain gets 403');
  const noId = await handleBondHandoff(input({ userId: '  ' }));
  check(noId.status === 403, 'an employee with no CRM user id gets 403');
}

{
  const down = await handleBondHandoff(input({ env: {} }));
  check(down.status === 503 && down.body === HANDOFF_UNAVAILABLE && !down.body.includes('eyJ'), 'a missing key returns 503 and mints nothing');
  const blank = await handleBondHandoff(input({ env: { CRM_HANDOFF_PRIVATE_KEY: '   ' } }));
  check(blank.status === 503 && blank.body === HANDOFF_UNAVAILABLE, 'a blank key returns 503');
  let threw = false;
  try {
    const bad = await handleBondHandoff(input({ env: { CRM_HANDOFF_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nnot-a-key\n-----END PRIVATE KEY-----' } }));
    check(bad.status === 503 && bad.body === HANDOFF_UNAVAILABLE, 'an unusable key returns 503 and does not throw');
  } catch {
    threw = true;
  }
  check(!threw, 'an unusable key does not throw');
}

{
  const closed = await handleBondHandoff(input({ portalsEnabled: false }));
  check(closed.status === 404 && !closed.body.includes('eyJ'), 'with portals off the route is cloaked and mints nothing');
  const password = await handleBondHandoff(input({ mustChangePassword: true }));
  check(password.status === 307 && password.location === MUST_CHANGE_PATH && !password.body.includes('eyJ'), 'a temporary password must be changed before a token is minted');
  const rep = await handleBondHandoff(input({ roles: ['salesperson'], canOpenMarketing: false, email: 'rep1@cedargrowthco.com' }));
  check(rep.status === 404 && !rep.body.includes('eyJ'), 'a salesperson does not get a Marketing handoff');
}

{
  const ok = await handleBondHandoff(input());
  const headers = handoffHeaders(ok);
  check(ok.status === 200 && ok.contentType.startsWith('text/html'), 'an active marketing employee gets the handoff page');
  check(headers['cache-control'] === 'no-store' && headers['referrer-policy'] === 'no-referrer' && headers['x-frame-options'] === 'DENY', 'the handoff page is not stored, not referred, and not frameable');
  const csp = ok.csp ?? '';
  const nonce = csp.match(/script-src 'nonce-([^']+)'/)?.[1] ?? '';
  check(!!nonce && csp.includes("form-action https://www.bondvapes.com") && csp.includes("default-src 'none'") && !csp.includes('unsafe-inline') && ok.body.includes(`nonce="${nonce}"`), 'CSP allows only the one inline submit script and posts only to Bond');
  const action = ok.body.match(/action="([^"]*)"/)?.[1];
  const inputs = [...ok.body.matchAll(/<input\b[^>]*>/g)].map((match) => match[0]);
  check(action === HANDOFF_ACTION && !action.includes('?') && !ok.body.includes('?'), 'the form posts to the handoff URL with an empty query string');
  check(inputs.length === 1 && inputs[0].includes('type="hidden"') && inputs[0].includes('name="token"'), 'the form has exactly one hidden field, token');
  check(ok.body.includes('>Continue</button>') && ok.body.includes('document.getElementById("handoff").submit()'), 'the page submits itself and still has a Continue button');
  check(!ok.body.includes(pem) && !ok.body.includes('PRIVATE KEY'), 'the private key is not in the page');

  const token = ok.body.match(/name="token" value="([^"]+)"/)?.[1] ?? '';
  const verified = await jwtVerify(token, publicKey, { issuer: HANDOFF_ISS, audience: HANDOFF_AUD, algorithms: ['EdDSA'], currentDate: new Date(NOW) });
  const header = decodeProtectedHeader(token);
  const payload = verified.payload;
  check(header.alg === 'EdDSA' && header.typ === 'JWT', 'the header is EdDSA JWT');
  check(payload.iss === HANDOFF_ISS && payload.aud === HANDOFF_AUD, 'iss and aud match the contract');
  check(payload.sub === 'user-1' && payload.email === 'torrie@cedargrowthco.com' && payload.crm_role === 'marketing' && payload.jti === JTI, 'sub, lowercased email, crm_role and jti are set');
  const iat = Number(payload.iat);
  const exp = Number(payload.exp);
  check(exp - iat === HANDOFF_TTL_SECONDS && exp - iat <= 60, 'exp is 60 seconds after iat and no longer');
  check(decodeJwt(token).email === 'torrie@cedargrowthco.com', 'the posted token is the JWT');

  const admin = await handleBondHandoff(input({ roles: ['salesperson', 'admin'], email: 'gary@cedargrowthco.com', userId: 'user-gary', jti: '22222222-2222-4222-8222-222222222222' }));
  const adminToken = admin.body.match(/name="token" value="([^"]+)"/)?.[1] ?? '';
  const adminPayload = (await jwtVerify(adminToken, publicKey, { issuer: HANDOFF_ISS, audience: HANDOFF_AUD, currentDate: new Date(NOW) })).payload;
  check(adminPayload.crm_role === 'admin' && adminPayload.jti !== JTI, 'an admin role wins and each token gets its own jti');
}

{
  const root = join(import.meta.dirname, '..');
  const lib = readFileSync(join(root, 'src/lib/marketing/bondHandoff.ts'), 'utf8');
  const route = readFileSync(join(root, 'src/app/marketing/bond-social/route.ts'), 'utf8');
  const ui = readFileSync(join(root, 'src/components/marketing/MarketingWorkspace.tsx'), 'utf8');
  const example = readFileSync(join(root, '.env.example'), 'utf8');
  check(route.includes('resolvePortalSession') && route.includes('handleBondHandoff') && route.includes("request.headers.get('sec-fetch-site')") && !/getSupabaseServerClient|SUPABASE_SECRET_KEY|service_role/.test(lib + route), 'the route uses the portal session, passes Sec-Fetch-Site, and does not use a service-role client');
  check(handoffFetchSiteAllowed(null) && handoffFetchSiteAllowed('') && handoffFetchSiteAllowed('same-origin') && handoffFetchSiteAllowed('none'), 'same-origin, direct navigation, and a missing Sec-Fetch-Site header are allowed');
  check(!handoffFetchSiteAllowed('cross-site') && !handoffFetchSiteAllowed('same-site'), 'cross-site and same-site requests are rejected');
  const cross = await handleBondHandoff(input({ fetchSite: 'cross-site' }));
  const sameSite = await handleBondHandoff(input({ fetchSite: 'same-site' }));
  const direct = await handleBondHandoff(input({ fetchSite: 'none', jti: '33333333-3333-4333-8333-333333333333' }));
  const missingSite = await handleBondHandoff(input({ fetchSite: null, jti: '44444444-4444-4444-8444-444444444444' }));
  check(cross.status === 403 && cross.body === 'Request was rejected.' && !cross.body.includes('eyJ') && sameSite.status === 403 && !sameSite.body.includes('eyJ'), 'a cross-site or same-site handoff is refused and mints no token');
  check(direct.status === 200 && direct.body.includes('name="token"') && missingSite.status === 200 && missingSite.body.includes('name="token"'), 'direct navigation and a missing header still mint a token');
  check(!/console\.(log|info|warn|error|debug)/.test(lib + route), 'the handoff never writes to the console');
  check(!ui.includes('CRM_HANDOFF_PRIVATE_KEY') && ui.includes('href="/marketing/bond-social"') && ui.includes('BOND Social Admin') && ui.includes('target="_blank"') && ui.includes('rel="noopener noreferrer"') && !ui.includes('bondvapes.com'), 'the nav button is labeled BOND Social Admin and carries no key');
  check(example.includes('CRM_HANDOFF_PRIVATE_KEY=') && !/CRM_HANDOFF_PRIVATE_KEY=.+/.test(example), '.env.example lists the key with an empty value');
  check(!route.includes("'/admin") && !existsAdminRoute(root), 'no admin handoff route was added');
}

function existsAdminRoute(root: string): boolean {
  try {
    readFileSync(join(root, 'src/app/admin/bond-social/route.ts'), 'utf8');
    return true;
  } catch {
    return false;
  }
}

if (failed > 0) {
  console.error(`${failed} handoff self-test(s) failed.`);
  process.exit(1);
}
console.log('All handoff self-tests passed.');
