// Help panel, request webhook, and 0160 text checks. No network, no hosted SQL.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/portal-help-selftest.ts

import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolvePortalAccess, NO_ACCESS, type PortalAccess } from '../src/lib/portals/access.ts';
import { REQUEST_TAB_EMAILS, canRequestUpgrade, canUseRequestTabs } from '../src/lib/portals/model.ts';
import { HELP_NOT_SET_UP, directClaudeModel, helpGatewayConfigured, helpModel, prepareHelp, resetHelpRateLimit, respondHelp } from '../src/lib/sales/helpChat.ts';
import { HELP_TABLES, helpTools, memoryHelpCrm } from '../src/lib/sales/helpLookup.ts';
import { visibleHelpTabs } from '../src/lib/sales/helpPanel.ts';
import { SEND_FAILED, SENT, handlePortalRequest, handlePortalRequestList, signCrmWebhook, webhookJson, type RequestStore } from '../src/lib/sales/portalRequests.ts';
import type { SalesCtx } from '../src/lib/sales/handlers.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}

const src = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');
const ORIGIN = 'https://cedargrowth.vercel.app';

function accessFor(email: string, memberships: { brand: string; deskRole: string; revokedAt: null }[] = []): PortalAccess {
  return resolvePortalAccess({ email, emailConfirmed: true, userId: `u-${email}`, memberships });
}

function ctx(access: PortalAccess, body: unknown, signedIn = true): SalesCtx {
  return {
    enabled: true,
    access,
    identity: { email: access.email, userId: access.userId },
    signedIn,
    today: '2026-12-10',
    store: {} as SalesStore,
    request: new Request(`${ORIGIN}/api/sales/requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1', origin: ORIGIN },
      body: JSON.stringify(body),
    }),
  };
}

const rep = accessFor('rep1@cedargrowthco.com', [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }]);
const ben = accessFor('ben@cedargrowthco.com');

check(visibleHelpTabs(true).join('|') === 'Search Requests|CRM Upgrade Requests|CRM Questions', 'allowlisted users see the three tabs in order');
check(visibleHelpTabs(false).join('|') === 'CRM Questions', 'everyone else sees only CRM Questions');
check(REQUEST_TAB_EMAILS.join() === 'gary@cedargrowthco.com,nick@cedargrowthco.com,thomas@cedargrowthco.com,kevin@cedargrowthco.com,ops@cedargrowthco.com', 'request tabs are gary, nick, thomas, kevin, ops');
for (const email of REQUEST_TAB_EMAILS) {
  check(canUseRequestTabs(email) && canUseRequestTabs(email.toUpperCase()), `${email} can use the request tabs, any case`);
}
check(!canUseRequestTabs('rep1@cedargrowthco.com') && !canUseRequestTabs('ben@cedargrowthco.com') && !canUseRequestTabs(''), 'a rep and ben cannot use the request tabs');

const VECTOR_BODY = '{"source":"cedargrowth-sales-portal","type":"portal.update_request","requester_email":"nick@cedargrowthco.com","area":"today","title":"Add a filter","description":"Filter by county.","created_at":"2026-12-10T15:00:00.000Z"}';
const VECTOR_SIG = 't=1735689600,v1=9da7af27281082ff9ace7af1071b56b66242efcd2284152c99c68d2b0c701466';
check(signCrmWebhook(VECTOR_BODY, 'whsec_test_vector', 1735689600) === VECTOR_SIG, 'webhook signature matches the known vector');
check(signCrmWebhook(VECTOR_BODY, 'whsec_test_vector', 1735689600) === `t=1735689600,v1=${createHmac('sha256', 'whsec_test_vector').update(`1735689600.${VECTOR_BODY}`).digest('hex')}`, 'signature is HMAC-SHA256 of t.rawBody');

const calls: { url: string; init: RequestInit }[] = [];
const fetchOk: typeof fetch = async (url, init) => {
  calls.push({ url: String(url), init: init ?? {} });
  return new Response('ok', { status: 200 });
};
const storeCalls: string[] = [];
const store: RequestStore = {
  insert: async () => {
    storeCalls.push('insert');
    return 'absent';
  },
  list: async () => ({ state: 'absent' }),
};
const env = { CRM_REQUEST_WEBHOOK_URL: 'https://hooks.example.test/crm', CRM_REQUEST_WEBHOOK_SECRET: 'whsec_test_vector' };
const now = new Date('2026-12-10T15:00:00.000Z');

{
  const anon = await handlePortalRequest(ctx(NO_ACCESS, { kind: 'search', title: 'X', description: 'Y' }, false), store, env, fetchOk, now);
  check(anon.status === 401, 'anonymous request submit is 401');
  const buyer = await handlePortalRequest(ctx(ben, { kind: 'search', title: 'X', description: 'Y' }), store, env, fetchOk, now);
  check(buyer.status === 200, 'ben can send a search request (anyone on a portal)');
  calls.length = 0;
  storeCalls.length = 0;
  const salesperson = await handlePortalRequest(ctx(rep, { kind: 'upgrade', title: 'X', description: 'Y', requester_email: 'gary@cedargrowthco.com' }), store, env, fetchOk, now);
  check(salesperson.status === 403 && calls.length === 0 && storeCalls.length === 0, 'a rep cannot file an upgrade and nothing is sent');
}

for (const email of REQUEST_TAB_EMAILS) {
  calls.length = 0;
  storeCalls.length = 0;
  const kind = email.startsWith('nick') ? 'search' : 'upgrade';
  const sent = await handlePortalRequest(
    ctx(accessFor(email), { kind, title: 'Add a filter', description: 'Filter by county.', area: 'today', requester_email: 'evil@example.test' }),
    store,
    env,
    fetchOk,
    now,
  );
  const raw = calls[0] ? String(calls[0].init.body) : '';
  const header = new Headers(calls[0]?.init.headers).get('x-crm-signature');
  const parsed = raw ? JSON.parse(raw) as { requester_email?: string; type?: string; source?: string } : {};
  check(sent.status === 200 && sent.body.message === SENT, `${email} can submit`);
  check(parsed.requester_email === email && parsed.source === 'cedargrowth-sales-portal', `${email} is taken from the session`);
  check(parsed.type === (kind === 'search' ? 'portal.search_request' : 'portal.update_request'), `${email} webhook type matches the tab`);
  check(header === signCrmWebhook(raw, env.CRM_REQUEST_WEBHOOK_SECRET, Math.floor(now.getTime() / 1000)), `${email} signature covers the raw body`);
  check(storeCalls[0] === 'insert', `${email} still tries the table`);
}

{
  calls.length = 0;
  const missing = await handlePortalRequest(ctx(accessFor('nick@cedargrowthco.com'), { kind: 'search', title: 'Leads', description: 'Buffalo stores.' }), store, {}, fetchOk, now);
  check(missing.status === 502 && missing.body.reason === SEND_FAILED && calls.length === 0, 'missing webhook env does not call out and says to try again');
  const savedStore: RequestStore = { insert: async () => 'ok', list: async () => ({ state: 'absent' }) };
  const savedOnly = await handlePortalRequest(ctx(accessFor('nick@cedargrowthco.com'), { kind: 'search', title: 'Leads', description: 'Buffalo stores.' }), savedStore, {}, fetchOk, now);
  check(savedOnly.status === 200 && savedOnly.body.ok === true && calls.length === 0, 'a request saved to the table counts as sent with no webhook, and nothing is called out');
  const blank = await handlePortalRequest(ctx(accessFor('gary@cedargrowthco.com'), { kind: 'upgrade', title: '  ', description: '' }), store, env, fetchOk, now);
  check(blank.status === 400, 'a blank title is refused');
  const long = await handlePortalRequest(ctx(accessFor('gary@cedargrowthco.com'), { kind: 'upgrade', title: 'x'.repeat(500), description: 'd'.repeat(20_000) }), store, env, fetchOk, now);
  check(long.status === 200, 'a long title and long details are accepted: no character limit');
  const withId: RequestStore = { insert: async () => 'ok', insertWithId: async () => ({ state: 'ok', id: '11111111-1111-4111-8111-111111111111' }), list: async () => ({ state: 'absent' }) };
  const idSent = await handlePortalRequest(ctx(accessFor('nick@cedargrowthco.com'), { kind: 'upgrade', title: 'X', description: 'Y' }), withId, {}, fetchOk, now);
  check(idSent.status === 200 && idSent.body.requestId === '11111111-1111-4111-8111-111111111111', 'a saved request returns its id so files can be attached');
}

// CRM Upgrade Requests per portal (Gary, Dec 10 2026).
{
  const saved: { portal: string | null; email: string }[] = [];
  const keep: RequestStore = { insert: async () => 'ok', insertWithId: async (row) => { saved.push({ portal: row.portal, email: row.email }); return { state: 'ok', id: '22222222-2222-4222-8222-222222222222' }; }, list: async () => ({ state: 'absent' }) };
  const up = (access: PortalAccess, portal?: string) => handlePortalRequest(ctx(access, { kind: 'upgrade', title: 'X', description: 'Y', ...(portal === undefined ? {} : { portal }) }), keep, {}, fetchOk, now);
  const robyn = accessFor('robyn@cedargrowthco.com');
  check((await up(ben, 'purchasing')).status === 200, 'Ben can ask for a Purchasing upgrade');
  check((await up(ben, 'sales')).status === 403 && (await up(ben, 'marketing')).status === 403 && (await up(ben)).status === 403, 'Ben cannot ask for Sales or Marketing upgrades, or leave the portal out');
  check((await up(robyn, 'marketing')).status === 200 && (await up(robyn, 'purchasing')).status === 403 && (await up(robyn, 'admin')).status === 403, 'Robyn asks for Marketing upgrades only');
  check((await up(rep, 'sales')).status === 403 && (await up(rep, 'marketing')).status === 403, 'salespeople do not file upgrade requests');
  const thomas = accessFor('thomas@cedargrowthco.com');
  check((await up(thomas, 'purchasing')).status === 200, 'Thomas can ask for Purchasing upgrades');
  check((await up(accessFor('torrie@cedargrowthco.com'), 'marketing')).status === 200, 'Torrie asks for Marketing upgrades');
  const nick = accessFor('nick@cedargrowthco.com');
  check((await up(nick, 'sales')).status === 200 && (await up(nick, 'purchasing')).status === 403 && (await up(nick, 'admin')).status === 403, 'Nick asks for Sales upgrades only');
  check((await up(nick)).status === 200 && saved[saved.length - 1].portal === 'sales', 'an older client without a portal files Nick under Sales');
  const gary = accessFor('gary@cedargrowthco.com');
  let all = true;
  for (const portal of ['sales', 'purchasing', 'marketing', 'admin']) all = all && (await up(gary, portal)).status === 200;
  check(all && (await up(gary, 'bond')).status === 403, 'an admin can ask for any of the four portals, nothing else');
  check(saved.some((row) => row.email === 'ben@cedargrowthco.com' && row.portal === 'purchasing'), 'the request is saved with its portal');
  const benSearch = await handlePortalRequest(ctx(ben, { kind: 'search', title: 'X', description: 'Y' }), keep, {}, fetchOk, now);
  check(benSearch.status === 200, 'Search Requests are open to anyone on a portal');
  const repSearch = await handlePortalRequest(ctx(rep, { kind: 'search', title: 'X', description: 'Y', portal: 'sales' }), keep, {}, fetchOk, now);
  check(repSearch.status === 200 && saved[saved.length - 1].portal === 'sales', 'a salesperson sends a search, labelled Sales');
  const robynSearch = await handlePortalRequest(ctx(robyn, { kind: 'search', title: 'X', description: 'Y', portal: 'sales' }), keep, {}, fetchOk, now);
  check(robynSearch.status === 200 && saved[saved.length - 1].portal === null, 'a search is only labelled with a portal the person can open');
  const nobodySearch = await handlePortalRequest(ctx(accessFor('stranger@example.com'), { kind: 'search', title: 'X', description: 'Y' }), keep, {}, fetchOk, now);
  check(nobodySearch.status === 403, 'someone with no portal cannot send a search');
  const hooked = JSON.parse(webhookJson({ kind: 'upgrade', title: 'X', description: 'Y', area: null, portal: 'marketing', email: 'robyn@cedargrowthco.com', createdAt: '2026-12-10T15:00:00.000Z' }));
  check(hooked.portal === 'marketing', 'the webhook carries the portal');
}
check(visibleHelpTabs(true, canRequestUpgrade({ isAdmin: false, email: 'rep1@cedargrowthco.com' }, 'sales')).join('|') === 'Search Requests|CRM Questions', 'a salesperson sees Search Requests and CRM Questions, not upgrades');
check(visibleHelpTabs(true, canRequestUpgrade({ isAdmin: false, email: 'ben@cedargrowthco.com' }, 'purchasing')).length === 3 && !canRequestUpgrade({ isAdmin: false, email: 'ben@cedargrowthco.com' }, 'sales'), 'Ben sees all three tabs on Purchasing only');
check(src('src/components/sales/HelpChat.tsx').includes('canRequestUpgrade({ isAdmin, email }, portal)') && src('src/components/sales/HelpChat.tsx').includes('const canRequest = true;'), 'the chat shows Search Requests to everyone and upgrades by the portal list');

{
  const absent = await handlePortalRequestList(ctx(accessFor('gary@cedargrowthco.com'), {}), store);
  check(absent.status === 200 && absent.body.available === false, 'the admin list is hidden when the table is absent');
  check((await handlePortalRequestList(ctx(rep, {}), store)).status === 403, 'a rep cannot read the request list');
  check((await handlePortalRequestList(ctx(accessFor('nick@cedargrowthco.com'), {}), store)).status === 403, 'the sales manager does not get the admin list');
}

const nickJson = webhookJson({ kind: 'upgrade', title: 'Add a filter', description: 'Filter by county.', area: 'today', portal: null, email: 'nick@cedargrowthco.com', createdAt: '2026-12-10T15:00:00.000Z' });
check(nickJson === VECTOR_BODY, 'webhook JSON field order matches the signed vector');

resetHelpRateLimit();
{
  const secret = 'Secret Dispensary license OCM-SECRET';
  const ask = (access: PortalAccess, signedIn = true) => prepareHelp({
    ...ctx(access, {}),
    signedIn,
    request: new Request(`${ORIGIN}/api/sales/assistant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'How do I open Today?' }], accounts: secret, license: 'OCM-SECRET' }),
    }),
  });
  const anon = await ask(NO_ACCESS, false);
  check('status' in anon && anon.status === 401, 'anonymous help is 401');
  const buyer = await ask(ben);
  check(!('status' in buyer) && buyer.instructions.includes('The person is using the Purchasing portal.') && buyer.instructions.includes('Store and account lookups are part of the Sales portal'), 'ben can chat from Purchasing, with guide answers only');
  const nobodyPortal = await ask(accessFor('stranger@example.com'));
  check('status' in nobodyPortal && nobodyPortal.status === 403, 'a signed-in person with no portal cannot chat');
  for (const person of [ben, rep, accessFor('nick@cedargrowthco.com'), accessFor('gary@cedargrowthco.com')]) {
    const prepared = await ask(person);
    check(!('status' in prepared), `${person.email} can ask CRM Questions`);
    if (!('status' in prepared)) {
      const packed = `${prepared.instructions}\n${prepared.messages.map((turn) => turn.text).join('\n')}`;
      check(prepared.instructions.includes('Sign in at /sales/signin') && !packed.includes('Secret Dispensary') && !packed.includes('OCM-SECRET'), `${person.email} help uses the guide and drops CRM fields`);
      check(prepared.messages.length === 1 && prepared.messages[0].role === 'user', `${person.email} help sends only the question`);
    }
  }
  const huge = await prepareHelp({
    ...ctx(rep, {}),
    request: new Request(`${ORIGIN}/api/sales/assistant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'x'.repeat(50_000) }] }),
    }),
  });
  check(!('status' in huge), 'a long question (50,000 characters) is accepted: no character limit');
  resetHelpRateLimit();
  const longAnswer = await prepareHelp({
    ...ctx(rep, {}),
    request: new Request(`${ORIGIN}/api/sales/assistant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'a'.repeat(10_000) }, { role: 'user', text: 'More' }] }),
    }),
  });
  check(!('status' in longAnswer), 'a long earlier answer does not block the next question');
}

check(directClaudeModel('anthropic/claude-sonnet-5.5', { CLAUDE_API_KEY: 'k' }) === 'claude-sonnet-5-5', 'with CLAUDE_API_KEY the chat calls Claude directly (claude-sonnet-5-5)');
check(directClaudeModel('anthropic/claude-sonnet-5.5', {}) === null, 'without CLAUDE_API_KEY the chat uses the gateway');
check(directClaudeModel('anthropic/claude-sonnet-5.5', { CLAUDE_API_KEY: 'k', CLAUDE_MODEL: 'claude-opus-5-5' }) === 'claude-opus-5-5', 'CLAUDE_MODEL overrides the direct model');
check(helpGatewayConfigured({ CLAUDE_API_KEY: 'k' }), 'CLAUDE_API_KEY alone switches the chat on');

const assistantRoute = src('src/app/api/sales/assistant/route.ts');
const helpSource = src('src/lib/sales/helpChat.ts');
check(!assistantRoute.includes('crm_accounts') && !assistantRoute.includes('.from(') && !assistantRoute.includes('.rpc(') && !/metrc|genomic/i.test(assistantRoute) && !assistantRoute.includes('handlePortalWrite') && assistantRoute.includes('helpCrmFor(') && assistantRoute.includes('respondHelp'), 'the assistant route reads CRM data only through the scoped read-only helpCrmFor, never tables, writes, Metrc or genomics');
check(helpSource.includes('gateway(') && helpSource.includes('x-vercel-oidc-token') && helpSource.includes("VERCEL === '1'"), 'help uses the AI SDK gateway and treats Vercel OIDC as configured');
check(helpSource.includes(HELP_NOT_SET_UP), 'help chat has a not-set-up message');

{
  const oidc = new Request('https://cedargrowth.vercel.app/api/sales/assistant', { headers: { 'x-vercel-oidc-token': 'runtime-token' } });
  check(!helpGatewayConfigured({}), 'no key and no Vercel runtime is not configured');
  check(!helpGatewayConfigured({ AI_GATEWAY_API_KEY: '   ', VERCEL: '0' }), 'a blank key and VERCEL=0 are not configured');
  check(helpGatewayConfigured({ AI_GATEWAY_API_KEY: 'gw_test' }), 'an API key configures the gateway');
  check(helpGatewayConfigured({ VERCEL: '1' }), 'VERCEL=1 configures the gateway without an env token');
  check(helpGatewayConfigured({ VERCEL_ENV: 'preview' }), 'VERCEL_ENV configures the gateway');
  check(helpGatewayConfigured({}, oidc), 'the x-vercel-oidc-token header configures the gateway');
  check(helpGatewayConfigured({ VERCEL_OIDC_TOKEN: 'local-token' }), 'a local OIDC env token configures the gateway');

  const prepared = { instructions: 'Answer from the guide.', messages: [{ role: 'user' as const, text: 'Where is Today?' }] };
  let called = false;
  const skipped = await respondHelp(prepared, { env: {}, stream: async function* () { called = true; yield 'no'; } });
  check(!called && skipped.status === 503 && (await skipped.json()).reason === HELP_NOT_SET_UP, 'an unconfigured gateway is not called');

  const logs: string[] = [];
  const info = console.info;
  console.info = (...args: unknown[]) => { logs.push(args.map(String).join(' ')); };
  const failedCall = await respondHelp(prepared, {
    env: { VERCEL: '1' },
    stream: async function* () {
      throw Object.assign(new Error('response body SECRET credits'), { name: 'GatewayResponseError', statusCode: 402, code: 'insufficient_credits' });
    },
  });
  const authCall = await respondHelp(prepared, {
    env: { VERCEL_ENV: 'production' },
    request: oidc,
    stream: async function* () {
      throw Object.assign(new Error('token dump SECRET'), { name: 'GatewayAuthenticationError', statusCode: 401, code: 'unauthorized' });
    },
  });
  console.info = info;
  const failedBody = await failedCall.json() as { reason?: string };
  const authBody = await authCall.json() as { reason?: string };
  check(failedCall.status === 503 && failedBody.reason === HELP_NOT_SET_UP, 'a credits failure returns the not-set-up message');
  check(authCall.status === 503 && authBody.reason === HELP_NOT_SET_UP, 'an auth failure returns the not-set-up message');
  check(logs.some((line) => line === 'help gateway error status=402') && logs.some((line) => line === 'help gateway error status=401'), 'gateway failures log only the numeric status');
  check(logs.every((line) => line.startsWith('help gateway error status=') && !line.includes('SECRET') && !line.includes('insufficient') && !line.includes('unauthorized')), 'gateway failure logs have no code or message');

  const marker = 'UPSTREAM-BODY-TOKEN-SECRET';
  const midLogs: string[] = [];
  console.info = (...args: unknown[]) => { midLogs.push(args.map(String).join(' ')); };
  const mid = await respondHelp(prepared, {
    env: { VERCEL: '1' },
    stream: async function* () {
      yield 'Hello';
      throw Object.assign(new Error(marker), { statusCode: 500, code: marker, message: marker });
    },
  });
  const midText = await mid.text();
  console.info = info;
  check(mid.status === 200 && midText.startsWith('Hello') && midText.includes('[The assistant hit a problem. Please try again.]') && !midText.includes(marker), 'a mid-stream failure finishes with a generic line and no upstream body');
  check(midLogs.length === 1 && midLogs[0] === 'help gateway error status=500' && !midLogs[0].includes(marker), 'a mid-stream failure log is only the status');

  const ok = await respondHelp(prepared, {
    env: {},
    request: oidc,
    stream: async function* () { yield 'Today is the first tab.'; },
  });
  check(ok.status === 200 && (await ok.text()) === 'Today is the first tab.', 'a request OIDC header still streams the answer');
}
check(src('src/lib/sales/portalRequests.ts').includes('AbortSignal.timeout(5000)') && src('src/lib/sales/portalRequests.ts').includes("'X-CRM-Signature'"), 'webhook times out at 5s and sets X-CRM-Signature');

const migration = src('supabase/migrations/0160_crm_portal_requests.sql');
const rollback = src('scripts/crm-rollback-0160.sql');
const insertPolicy = migration.slice(migration.indexOf('crm_portal_requests_insert'), migration.indexOf('crm_portal_requests_select_own'));
check(migration.includes('enable row level security') && migration.includes('force row level security'), '0160 enables and forces RLS');
check(migration.includes("kind in ('upgrade', 'search')") && migration.includes("status in ('new', 'reviewing', 'planned', 'done', 'declined')"), '0160 checks kind and status');
check(!migration.includes('for delete') && !migration.includes('grant delete'), '0160 has no delete');
for (const email of REQUEST_TAB_EMAILS) check(insertPolicy.includes(`'${email}'`), `0160 insert policy includes ${email}`);
check(migration.includes('public.crm_portal_is_admin()') && migration.includes('created_by = auth.uid()'), '0160 lets the owner insert and admins read');
check(rollback.includes('crm_portal_requests_0160_backup') && rollback.includes('drop table public.crm_portal_requests') && rollback.includes('begin;') && rollback.includes('commit;'), '0160 rollback backs up rows, then drops the table, in one transaction');

const guide = src('src/lib/portals/help-guide.md');
check(guide.includes('Today') && guide.includes('Vape data') && guide.includes('does not know'), 'the guide names the tabs and tells the assistant not to guess');
check(guide.includes('The Chat button is on all four portals') && guide.includes('robyn@cedargrowthco.com'), 'the guide covers the chat on all four portals');
for (const page of ['src/app/sales/page.tsx', 'src/app/purchasing/page.tsx', 'src/app/marketing/page.tsx', 'src/app/admin/page.tsx']) {
  check(src(page).includes('<HelpChat '), `${page} shows the chat`);
}
const chatUi = src('src/components/sales/HelpChat.tsx');
check(/\n\s*Chat\n\s*<\/button>/.test(chatUi) && !/>\s*Help\s*</.test(chatUi) && chatUi.includes('<h2 className={TYPE.title}>Chat</h2>'), 'the button and panel say Chat, not Help');
check(helpModel({}) === 'anthropic/claude-sonnet-5.5' && helpModel({ AI_GATEWAY_MODEL: 'anthropic/claude-sonnet-5' }) === 'anthropic/claude-sonnet-5', 'the default model is Claude Sonnet 5.5 and AI_GATEWAY_MODEL overrides it');
check(Object.keys(HELP_TABLES).join() === 'crm_accounts,crm_contacts,crm_activity,crm_account_field,crm_portal_contacts,crm_field_activity' && !/genomic|metrc|temp_password|auth\.users/.test(JSON.stringify(HELP_TABLES)), 'lookup tables are the allowlist and exclude forbidden data');
const lookupSrc = src('src/lib/sales/helpLookup.ts');
check(!/SUPABASE_SECRET_KEY|getSupabaseServerClient|service_role|genomic|metrc|crm_portal_temp_passwords|auth\.users/.test(lookupSrc), 'the lookup module does not use the secret key or forbidden tables');
check(src('src/lib/sales/helpChat.ts').includes('isStepCount(5)') && src('src/lib/sales/helpChat.ts').includes('abortSignal: AbortSignal.timeout(20000)'), 'CRM Questions stops after about 5 steps and times out');

{
  const own = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const accounts = [
    { id: own, name: 'Own Store', city: 'Buffalo', region: 'Erie', status: 'target', owner: 'rep1@cedargrowthco.com', lastActivity: '2026-12-01', phone: null, website: null, contacts: [{ id: 'c1', name: 'Ada', title: 'Buyer', phone: null }], activity: [{ id: 'v1', kind: 'call', summary: 'Left a message', when: '2026-12-01' }] },
    { id: other, name: 'Other Store', city: 'Rochester', region: 'Monroe', status: 'active_account', owner: 'rep2@cedargrowthco.com', lastActivity: '2026-12-02', phone: '555', website: 'https://example.com', contacts: [], activity: [] },
  ];
  const tools = helpTools(memoryHelpCrm({ email: 'rep1@cedargrowthco.com', scope: 'own', accounts }));
  const hidden = await tools.get_account.execute({ id: other });
  const found = await tools.search_accounts.execute({ query: 'Store', limit: 20 });
  const totals = await tools.crm_counts.execute({});
  const packed = JSON.stringify({ hidden, found, totals });
  check(hidden.found === false && !packed.includes('Other Store') && packed.includes('Own Store'), 'a rep cannot fetch another rep account through the tools');
  check(totals.accounts === 1, 'counts only include the rep own accounts');
  const manager = helpTools(memoryHelpCrm({ email: 'nick@cedargrowthco.com', scope: 'all', accounts }));
  const seen = await manager.get_account.execute({ id: other });
  check(seen.found === true && seen.account.name === 'Other Store', 'the sales manager lookup can see every account');
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('portal help selftest passed');
