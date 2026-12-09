// Self-test for PR A: threshold sign-off (B9), in-app opportunity alerts (B10)
// and the shared portal sign-in limit (A9). Synthetic fixtures and fake stores
// only: no database, no network, no secrets, nothing sent.
// Run: npm run test:sales

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolvePortalAccess, type PortalAccess } from '../src/lib/portals/access.ts';
import { handleMarket, type SalesCtx } from '../src/lib/sales/handlers.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import type { PortalAccount } from '../src/lib/sales/today.ts';
import type { StoreMetrics } from '../src/lib/sales/market.ts';
import type { CrossoverAlert } from '../src/lib/sales/crossover.ts';
import { AUTO_APPROVAL_ENABLED, PROPOSED_THRESHOLDS } from '../src/lib/sales/thresholds.ts';
import { AUTO_APPROVAL_NOTE, SIGNOFF_APPROVERS, handleSignoff, isApprover, ruleLines, signoffStatus, validateCuts, type SignoffCtx } from '../src/lib/sales/signoff.ts';
import { buildNotifications, crossoverDetail, handleNotifications, isNotificationKey, opportunityKey } from '../src/lib/sales/notifications.ts';
import type { OpportunityAck, SignoffDecision, SignoffStore, ThresholdCuts, ThresholdState } from '../src/lib/sales/signoffStore.ts';
import { mapState } from '../src/lib/sales/signoffStore.ts';
import { SigninLimiter, signinBucket } from '../src/lib/portals/signinRate.ts';
import { NotificationsPanel, ThresholdSignoff, alertTabLabel } from '../src/components/sales/ManagerTools.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    console.error('FAIL:', message);
  } else {
    console.log('ok:', message);
  }
}
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const TODAY = '2026-12-03';
const gary = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: 'u-nick', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const kevin = resolvePortalAccess({ email: 'kevin@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep1', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const buyer = resolvePortalAccess({ email: 'thomas@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });

check(nick.roles.includes('sales_manager') && gary.roles.includes('admin'), 'fixtures: Nick is the sales manager, Gary an admin');

// ---- fake stores
class FakeSignoff implements SignoffStore {
  versions: { version: number; cuts: ThresholdCuts; note: string; createdBy: string; createdAt: string }[];
  decisions: SignoffDecision[];
  acks: OpportunityAck[];
  clock: number;
  absent: boolean;
  constructor(absent = false) {
    this.versions = [];
    this.decisions = [];
    this.acks = [];
    this.clock = 0;
    this.absent = absent;
  }
  private tick(): string {
    this.clock += 1;
    return new Date(Date.UTC(2026, 11, 3, 12, 0, this.clock)).toISOString();
  }
  async thresholdState() {
    if (this.absent) return { state: 'absent' as const };
    const current = this.versions[this.versions.length - 1] ?? null;
    const value: ThresholdState = { current, decisions: current ? this.decisions.filter((d) => d.version === current.version).reverse() : [], versions: this.versions.length };
    return { state: 'ok' as const, value };
  }
  async proposeThresholds(cuts: ThresholdCuts, note: string, actor: string) {
    if (this.absent) return { state: 'absent' as const };
    const version = this.versions.length + 1;
    this.versions.push({ version, cuts: { ...cuts }, note, createdBy: actor, createdAt: this.tick() });
    return { state: 'ok' as const, value: version };
  }
  async decideThresholds(version: number, decision: 'approve' | 'changes_needed', note: string, actor: string) {
    if (this.absent) return { state: 'absent' as const };
    const current = this.versions[this.versions.length - 1];
    if (!current || current.version !== version) return { state: 'rejected' as const };
    if (!['gary@cedargrowthco.com', 'nick@cedargrowthco.com'].includes(actor)) return { state: 'rejected' as const };
    this.decisions.push({ approver: actor, decision, note, version, decidedAt: this.tick() });
    return { state: 'ok' as const, value: true };
  }
  async opportunityAcks(keys: string[]) {
    if (this.absent) return { state: 'absent' as const };
    return { state: 'ok' as const, value: this.acks.filter((a) => keys.includes(a.key)) };
  }
  async ackOpportunity(key: string, actor: string) {
    if (this.absent) return { state: 'absent' as const };
    if (!this.acks.some((a) => a.key === key)) this.acks.push({ key, ackedBy: actor, ackedAt: this.tick() });
    return { state: 'ok' as const, value: true };
  }
}

const A = (over: Partial<PortalAccount>): PortalAccount => ({
  id: over.id ?? 'id', displayName: over.displayName ?? 'TEST Store', city: null, licenseRef: null, assignedRep: 'rep1@cedargrowthco.com',
  accountStage: null, wave: null, priority: null, prioritySource: null, nextStep: null, followUpOn: null, stageChangedAt: null, lastTouchAt: null, lastTouchBy: null, ...over,
});
const M = (over: Partial<StoreMetrics>): StoreMetrics => ({
  license: 'OCM-T-1', storeName: 'TEST', periodEndMonth: '2026-10', lookbackMonths: 12, storesInState: 740, totalLookbackK: 1000, totalRank: 100,
  vapeLookbackK: 400, vapeRank: 300, vapeLastMonthK: 30, vapeLast3K: 100, vapePrior3K: 100, vapeSharePct: 25,
  rosinLookbackK: 20, rosinRank: 250, rosinLastMonthK: 2, rosinLast3K: 6, rosinPrior3K: 5, ...over,
});
const U1 = '11111111-1111-4111-8111-111111111111';
const ALERT_ID = '22222222-2222-4222-8222-222222222222';
const ACCTS = [A({ id: U1, licenseRef: 'OCM-T-1', lastTouchAt: '2026-11-20T12:00:00Z' })];
const METRICS = [
  M({ license: 'OCM-T-1', storeName: 'Worked Store', rosinLookbackK: 150 }),
  M({ license: 'OCM-T-9', storeName: 'Top Unworked', rosinLookbackK: 140, rosinRank: 7 }),
  M({ license: 'OCM-T-8', storeName: 'Gap Store', rosinLookbackK: 5, vapeLookbackK: 1200, vapeRank: 12 }),
];
const ALERTS: CrossoverAlert[] = [{ id: ALERT_ID, accountId: U1, accountLabel: 'Worked Store', workingRep: 'rep1@cedargrowthco.com', otherRep: 'rep2@cedargrowthco.com', reason: 'recent_touch_by_other', recipients: ['gary@cedargrowthco.com', 'nick@cedargrowthco.com'], delivery: 'queued_email_not_configured', detectedOn: '2026-12-02', createdAt: '2026-12-02T10:00:00Z' }];

function salesStore(): SalesStore & { acked: string[] } {
  const acked: string[] = [];
  const base = {
    acked,
    listAccounts: async () => ({ state: 'ok' as const, value: ACCTS }),
    latestMetrics: async () => ({ state: 'ok' as const, value: METRICS }),
    listAlerts: async () => ({ state: 'ok' as const, value: ALERTS.map((a) => (acked.includes(a.id) ? { ...a, delivery: 'acknowledged' as const } : a)) }),
    ackAlert: async (id: string) => { acked.push(id); return { state: 'ok' as const, value: true }; },
  };
  return new Proxy(base as unknown as SalesStore & { acked: string[] }, {
    get: (target, prop) => (prop in target ? (target as unknown as Record<string | symbol, unknown>)[prop] : async () => ({ state: 'unavailable' as const })),
  });
}

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = { 'x-cedargrowth-portal': '1', origin: 'https://cedargrowth.vercel.app' }): Request {
  return new Request(`https://cedargrowth.vercel.app${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function ctx(access: PortalAccess, request: Request, signoff: SignoffStore, store: SalesStore = salesStore(), enabled = true): SignoffCtx {
  const base: SalesCtx = { enabled, access, identity: { email: access.email, userId: access.userId }, request, store, today: TODAY, env: {} };
  return { ...base, signoff };
}

// ---- B9 pure rules
check(AUTO_APPROVAL_ENABLED === false, 'AUTO_APPROVAL_ENABLED is still false');
check(SIGNOFF_APPROVERS.join() === 'nick@cedargrowthco.com,gary@cedargrowthco.com' && isApprover('Nick@CedarGrowthCo.com') && isApprover('gary@cedargrowthco.com') && !isApprover('kevin@cedargrowthco.com') && !isApprover(null), 'only Nick and Gary are sign-off approvers');
check(ruleLines(PROPOSED_THRESHOLDS)[0].includes('$100K+') && ruleLines(PROPOSED_THRESHOLDS)[4].includes('$919K+ vape with under $16K rosin') && ruleLines(PROPOSED_THRESHOLDS).length === 7, 'the rule text matches threshold-proposal.md');
const cutsOk = validateCuts({ rosinTopK: '90', rosinStrongK: 40, rosinMedianK: 16, vapeGapMinK: 919, rosinGapMaxK: 16 });
check(!('error' in cutsOk) && cutsOk.rosinTopK === 90, 'cut points accept numbers and numeric strings');
check('error' in validateCuts({ ...PROPOSED_THRESHOLDS, rosinTopK: 0 }) && 'error' in validateCuts({ ...PROPOSED_THRESHOLDS, rosinTopK: 'x' }) && 'error' in validateCuts({ ...PROPOSED_THRESHOLDS, autoApprove: true }) && 'error' in validateCuts({ rosinTopK: 100 }) && 'error' in validateCuts({ ...PROPOSED_THRESHOLDS, rosinStrongK: 200 }), 'zero, text, extra keys, missing keys and strong above top are refused');
const mixed: ThresholdState = {
  current: { version: 3, cuts: { ...PROPOSED_THRESHOLDS }, note: '', createdBy: 'nick@cedargrowthco.com', createdAt: '2026-12-03T12:00:00Z' },
  decisions: [
    { approver: 'gary@cedargrowthco.com', decision: 'approve', note: '', version: 3, decidedAt: '2026-12-03T12:05:00Z' },
    { approver: 'nick@cedargrowthco.com', decision: 'approve', note: '', version: 2, decidedAt: '2026-12-03T12:01:00Z' },
  ],
  versions: 3,
};
const mixedStatus = signoffStatus(mixed);
check(!mixedStatus.bothApproved && mixedStatus.waitingOn.join() === 'nick@cedargrowthco.com', 'an approval of an older version does not count: both must approve the same version');
const flip = signoffStatus({ ...mixed, decisions: [{ approver: 'gary@cedargrowthco.com', decision: 'changes_needed', note: 'lower', version: 3, decidedAt: '2026-12-03T12:09:00Z' }, ...mixed.decisions, { approver: 'nick@cedargrowthco.com', decision: 'approve', note: '', version: 3, decidedAt: '2026-12-03T12:06:00Z' }] });
check(!flip.bothApproved && flip.approvals['gary@cedargrowthco.com']?.decision === 'changes_needed', 'the latest decision per person counts (a later changes-needed withdraws an approval)');
check(mapState({ current: { version: 1, cuts: { ...PROPOSED_THRESHOLDS }, note: '', created_by: 'nick@cedargrowthco.com', created_at: 'x' }, decisions: [{ approver: 'nick@cedargrowthco.com', decision: 'approve', note: '', decided_at: 'y', version: 1 }, { approver: 'x', decision: 'auto' }], versions: 1 })?.decisions.length === 1, 'database rows map; malformed decisions are dropped');

// ---- B9 handlers
const so = new FakeSignoff();
check((await handleSignoff(ctx(rep, req('GET', '/api/sales/thresholds'), so), 'GET')).status === 404 && (await handleSignoff(ctx(buyer, req('GET', '/api/sales/thresholds'), so), 'GET')).status === 403, 'a salesperson gets 404 on threshold sign-off; purchasing gets 403');
check((await handleSignoff(ctx(gary, req('GET', '/api/sales/thresholds'), so, salesStore(), false), 'GET')).status === 404, 'flag off: 404');
const g0 = await handleSignoff(ctx(nick, req('GET', '/api/sales/thresholds'), so), 'GET');
check(g0.status === 200 && g0.body.recorded === false && (g0.body.current as { version: number }).version === 1 && g0.body.autoApproval === false && String(g0.body.autoApprovalNote).includes('still OFF') && g0.body.canDecide === true && g0.body.canEdit === true, 'Nick sees the built-in proposal as version 1, unrecorded, with the auto-approval-off note');
const k0 = await handleSignoff(ctx(kevin, req('GET', '/api/sales/thresholds'), so), 'GET');
check(k0.status === 200 && k0.body.canDecide === false && k0.body.canEdit === true, 'another admin can view and edit but not sign off');
check((await handleSignoff(ctx(kevin, req('POST', '/api/sales/thresholds', { action: 'decide', version: 1, decision: 'approve' }), so), 'POST')).status === 403 && so.decisions.length === 0, 'a non-approver decision is refused');
check((await handleSignoff(ctx(nick, req('POST', '/api/sales/thresholds', { action: 'decide', version: 1, decision: 'approve' }, {}), so), 'POST')).status === 403, 'writes need the same-origin marker header');
const n1 = await handleSignoff(ctx(nick, req('POST', '/api/sales/thresholds', { action: 'decide', version: 1, decision: 'approve' }), so), 'POST');
check(n1.status === 200 && so.versions.length === 1 && so.versions[0].createdBy === 'nick@cedargrowthco.com' && JSON.stringify(so.versions[0].cuts) === JSON.stringify(PROPOSED_THRESHOLDS) && so.decisions[0].approver === 'nick@cedargrowthco.com' && so.decisions[0].version === 1 && !!so.decisions[0].decidedAt, 'Nick\'s first approval records the shown proposal as version 1 and stores who, when and version');
check(String(n1.body.message).includes('still OFF'), 'the approval reply repeats that auto-approval is still off');
check((await handleSignoff(ctx(gary, req('POST', '/api/sales/thresholds', { action: 'decide', version: 1, decision: 'changes_needed' }), so), 'POST')).status === 400, 'changes needed requires a note');
await handleSignoff(ctx(gary, req('POST', '/api/sales/thresholds', { action: 'decide', version: 1, decision: 'approve' }), so), 'POST');
const both = await handleSignoff(ctx(gary, req('GET', '/api/sales/thresholds'), so), 'GET');
check(both.body.bothApproved === true && both.body.autoApproval === false && AUTO_APPROVAL_ENABLED === false, 'both approve version 1: shown as both approved, auto-approval still false');
const edit = await handleSignoff(ctx(nick, req('POST', '/api/sales/thresholds', { action: 'edit', cuts: { ...PROPOSED_THRESHOLDS, rosinTopK: 90 }, note: 'tighter' }), so), 'POST');
check(edit.status === 200 && edit.body.version === 2 && String(edit.body.message).includes('start over'), 'editing the thresholds saves version 2');
const afterEdit = await handleSignoff(ctx(gary, req('GET', '/api/sales/thresholds'), so), 'GET');
check(afterEdit.body.bothApproved === false && (afterEdit.body.waitingOn as string[]).length === 2 && (afterEdit.body.current as { version: number }).version === 2, 'editing resets approvals: both are needed again for version 2');
check((await handleSignoff(ctx(gary, req('POST', '/api/sales/thresholds', { action: 'decide', version: 1, decision: 'approve' }), so), 'POST')).status === 409, 'approving a stale version is refused');
check((await handleSignoff(ctx(gary, req('POST', '/api/sales/thresholds', { action: 'edit', cuts: { ...PROPOSED_THRESHOLDS, rosinTopK: 90 } }), so), 'POST')).status === 400, 'saving unchanged numbers is refused');
check((await handleSignoff(ctx(rep, req('POST', '/api/sales/thresholds', { action: 'edit', cuts: { ...PROPOSED_THRESHOLDS, rosinTopK: 80 } }), so), 'POST')).status === 404 && so.versions.length === 2, 'a salesperson cannot edit thresholds');
const absent = await handleSignoff(ctx(gary, req('GET', '/api/sales/thresholds'), new FakeSignoff(true)), 'GET');
check(absent.status === 503 && String(absent.body.reason).includes('0153'), 'without 0153 the screen says sign-off is not set up, not zeros');

// ---- B10 notifications
const oppKey = opportunityKey({ license: 'ocm-t-9', storeName: 'x', kind: 'top_rosin_unworked', detail: '' }, '2026-10');
check(oppKey === 'opp:top_rosin_unworked:OCM-T-9:2026-10' && isNotificationKey(oppKey) && isNotificationKey(`crossover:${ALERT_ID}`) && !isNotificationKey('opp:x') && !isNotificationKey("crossover:'; drop"), 'alert keys are shaped and checked');
const built = buildNotifications([{ license: 'OCM-T-9', storeName: 'Top Unworked', kind: 'top_rosin_unworked', detail: 'Rosin #7 in NY, nobody in contact yet' }], '2026-10', [], ALERTS);
check(built.length === 2 && built[0].source === 'opportunity' && built[1].source === 'crossover' && built.every((n) => !n.acknowledged), 'notifications combine opportunities and crossover alerts');
const sig = new FakeSignoff();
check((await handleNotifications(ctx(rep, req('GET', '/api/sales/notifications'), sig), 'GET')).status === 404, `${rep.email} gets 404 on alerts`);
check((await handleNotifications(ctx(buyer, req('GET', '/api/sales/notifications'), sig), 'GET')).status === 403, `${buyer.email} gets 403 on alerts`);
const nList = await handleNotifications(ctx(nick, req('GET', '/api/sales/notifications'), sig), 'GET');
const items = nList.body.items as { key: string; source: string; acknowledged: boolean }[];
check(nList.status === 200 && items.some((i) => i.key === 'opp:top_rosin_unworked:OCM-T-9:2026-10') && items.some((i) => i.key === 'opp:vape_gap:OCM-T-8:2026-10') && !items.some((i) => i.key.includes('OCM-T-1:')) && items.some((i) => i.key === `crossover:${ALERT_ID}`), 'Nick sees unworked top-rosin and vape-gap stores and the crossover alert; the worked store is left out');
check(nList.body.unacknowledged === items.length && String(nList.body.delivery).includes('Nothing is emailed, texted or sent to Slack'), 'the badge count is every unacknowledged alert; delivery is in-app only');
check((await handleNotifications(ctx(nick, req('POST', '/api/sales/notifications', { key: 'opp:top_rosin_unworked:OCM-T-9:2026-10' }, {}), sig), 'POST')).status === 403, 'acknowledging needs the same-origin marker');
const ack1 = await handleNotifications(ctx(nick, req('POST', '/api/sales/notifications', { key: 'opp:top_rosin_unworked:OCM-T-9:2026-10' }), sig), 'POST');
check(ack1.status === 200 && sig.acks[0].ackedBy === 'nick@cedargrowthco.com', 'Nick acknowledges an opportunity alert');
const st = salesStore();
const ack2 = await handleNotifications(ctx(gary, req('POST', '/api/sales/notifications', { key: `crossover:${ALERT_ID}` }), sig, st), 'POST');
check(ack2.status === 200 && st.acked.join() === ALERT_ID, 'Gary acknowledges a crossover alert through the existing acknowledge call');
const gList = await handleNotifications(ctx(gary, req('GET', '/api/sales/notifications'), sig, st), 'GET');
check(gList.body.unacknowledged === (gList.body.items as unknown[]).length - 2, 'acknowledged alerts drop out of the badge count');
check((await handleNotifications(ctx(gary, req('POST', '/api/sales/notifications', { key: 'anything' }), sig), 'POST')).status === 400, 'unknown keys are refused');
const noAcks = await handleNotifications(ctx(gary, req('GET', '/api/sales/notifications'), new FakeSignoff(true)), 'GET');
check(noAcks.status === 200 && noAcks.body.acksReadable === false && String(noAcks.body.acksNote).includes('0153'), 'without 0153 alerts still list and say acknowledgements cannot be saved yet');

// ---- shared sign-in limit
const memOnly = new SigninLimiter(null, 60_000, 3);
const memRes = [] as boolean[];
for (let i = 0; i < 5; i += 1) memRes.push((await memOnly.hit('203.0.113.9', 1_000 + i)).allowed);
check(memRes.join() === 'true,true,true,false,false' && (await memOnly.hit('203.0.113.9', 70_000)).allowed, 'fallback: the in-memory count limits and the window expires');
const seen: string[] = [];
let sharedCount = 0;
const shared = new SigninLimiter(async (bucket, windowSeconds, limit) => { seen.push(`${bucket}:${windowSeconds}:${limit}`); sharedCount += 1; return sharedCount <= 2; }, 600_000, 8);
const sharedRes = [] as string[];
for (let i = 0; i < 3; i += 1) { const r = await shared.hit('198.51.100.7', 5_000 + i); sharedRes.push(`${r.allowed}:${r.source}`); }
check(sharedRes.join() === 'true:shared,true:shared,false:shared', 'the shared count refuses once another instance has used up the limit');
check(seen.every((s) => /^[0-9a-f]{64}:600:8$/.test(s)) && !seen.join().includes('198.51.100.7'), 'only a SHA-256 digest of the client key goes to the database, never the address');
const broken = new SigninLimiter(async () => { throw new Error('down'); }, 600_000, 8);
const nullish = new SigninLimiter(async () => null, 600_000, 8);
check((await broken.hit('a')).source === 'memory' && (await broken.hit('a')).allowed && (await nullish.hit('b')).source === 'memory', 'a database error or a missing 0153 falls back to the in-memory count');
check(signinBucket('x', {}) !== signinBucket('x', { SIGNIN_RATE_SALT: 'a-long-random-salt-value' }) && signinBucket('x', { SIGNIN_RATE_SALT: 'short' }) === signinBucket('x', {}), 'an optional salt from the environment changes the digest; short salts are ignored');
const signinRoute = src('src/app/api/sales/signin/route.ts');
check(signinRoute.includes('limiter.hit(clientKey(request))') && !signinRoute.includes('new Map<string, number[]>'), 'the sign-in route uses the shared limiter, not its own Map');

// ---- screens
const tabs = alertTabLabel(3) === 'Alerts (3)' && alertTabLabel(0) === 'Alerts' && alertTabLabel(null) === 'Alerts';
check(tabs, 'the alerts tab shows an unacknowledged badge only when there is something waiting');
const loadingHtml = renderToStaticMarkup(createElement(ThresholdSignoff)) + renderToStaticMarkup(createElement(NotificationsPanel, {}));
check(loadingHtml.includes('Loading') && !/\d{2,}/.test(loadingHtml), 'the screens render a loading state without numbers before data arrives');
const tools = src('src/components/sales/ManagerTools.tsx');
check(tools.includes('Auto-approval is still OFF') && tools.includes('Nick and Gary must both approve this same version') && tools.includes('both approvals start over'), 'the sign-off screen says auto-approval is still off and editing resets approvals');
check(AUTO_APPROVAL_NOTE.includes('developer change') && AUTO_APPROVAL_NOTE.includes("Gary's go"), 'the note says auto-approval needs a developer change after both approvals and Gary\'s go');
const admin = src('src/components/admin/AdminDashboard.tsx');
const ws = src('src/components/sales/SalesWorkspace.tsx');
check(admin.includes('<NotificationsPanel') && admin.includes('<ThresholdSignoff') && admin.includes('alertTabLabel(alertCount)'), 'Admin has the alerts tab with a badge and the sign-off tab');
check(ws.includes("const manager = scope === 'all'") && ws.includes('manager || !MANAGER_TABS.includes(item)') && ws.includes('useAlertCount(manager)'), 'the old desk file still gates alerts and sign-off so it can be mounted again');
check(!src('src/app/sales/page.tsx').includes('SalesWorkspace') && !src('src/app/sales/page.tsx').includes('ThresholdSignoff'), 'the sales page does not mount threshold sign-off');
check(!/bond|nick'?s brand/i.test(tools.replace(/Nick \(sales manager\)/g, '')), 'no Bond or other branding on the new screens');

// ---- P11: one set of cut points for the manager views, and alert wording
{
  const wave2 = [A({ id: U1, licenseRef: 'OCM-T-1', wave: 2, lastTouchAt: '2026-11-20T12:00:00Z' })];
  const store = () => {
    const base = salesStore();
    return new Proxy(base, { get: (t, prop) => (prop === 'listAccounts' ? async () => ({ state: 'ok' as const, value: wave2 }) : (t as unknown as Record<string | symbol, unknown>)[prop]) });
  };
  const sg = new FakeSignoff();
  const m0 = await handleMarket({ ...ctx(nick, req('GET', '/api/sales/market'), sg, store()) });
  const r0 = (m0.body.ranked as { license: string; suggestedPriority: string | null }[]).find((r) => r.license === 'OCM-T-1');
  check(m0.status === 200 && m0.body.thresholdSource === 'built_in' && m0.body.thresholdVersion === null && JSON.stringify(m0.body.thresholds) === JSON.stringify(PROPOSED_THRESHOLDS) && r0?.suggestedPriority === 'A', 'market: nothing recorded yet, the built-in proposal drives the suggestion (Wave 2 independent, rosin 150K = A)');
  check((m0.body.opportunities as { license: string }[]).some((o) => o.license === 'OCM-T-9'), 'market: the 140K unworked store is a top-rosin opportunity at the built-in 100K cut');
  await sg.proposeThresholds({ ...PROPOSED_THRESHOLDS, rosinTopK: 200 }, 'tighter', 'nick@cedargrowthco.com');
  const m1 = await handleMarket({ ...ctx(nick, req('GET', '/api/sales/market'), sg, store()) });
  const r1 = (m1.body.ranked as { license: string; suggestedPriority: string | null }[]).find((r) => r.license === 'OCM-T-1');
  check(m1.body.thresholdSource === 'recorded' && m1.body.thresholdVersion === 1 && (m1.body.thresholds as ThresholdCuts).rosinTopK === 200 && r1?.suggestedPriority === 'B', 'market: a recorded sign-off version drives the suggestion (cut 200K, so the same store drops from A to B)');
  check(!(m1.body.opportunities as { license: string }[]).some((o) => o.license === 'OCM-T-9'), 'market: possible opportunities follow the same recorded cut');
  const n1 = await handleNotifications(ctx(nick, req('GET', '/api/sales/notifications'), sg), 'GET');
  check(!(n1.body.items as { key: string }[]).some((i) => i.key.startsWith('opp:top_rosin_unworked:OCM-T-9')), 'alerts: opportunity alerts follow the same recorded cut');
  const mAbsent = await handleMarket({ ...ctx(nick, req('GET', '/api/sales/market'), new FakeSignoff(true), store()) });
  check(mAbsent.status === 200 && mAbsent.body.thresholdSource === 'built_in', 'market: without 0153 the built-in proposal applies and the screen still loads');
  const mRep = await handleMarket({ ...ctx(rep, req('GET', '/api/sales/market'), sg, store()) });
  check(mRep.status === 200 && !('thresholds' in mRep.body) && !('thresholdVersion' in mRep.body) && !JSON.stringify(mRep.body).includes('rosinK'), 'a salesperson still gets no cut points and no dollar figures from the market route');
}
const crossWork = { ...ALERTS[0], reason: 'contact_attempt_on_other_rep_account' as const };
check(crossoverDetail(crossWork) === 'Worked Store: rep1@cedargrowthco.com tried to contact an account worked by rep2@cedargrowthco.com', 'crossover alert: the rep who tried to make contact is named as the one trying, the owner as the one working it');
check(crossoverDetail(ALERTS[0]) === 'Worked Store: rep1@cedargrowthco.com updated an account rep2@cedargrowthco.com touched in the last 30 days', 'crossover alert: for a recent touch the updating rep is first, the earlier toucher second');
check(!/design only/i.test(src('src/lib/portals/ownership.ts')), 'the ownership helper no longer claims crossover alerts are design only');

// ---- guardrails in source
const modules = ['src/lib/sales/signoff.ts', 'src/lib/sales/notifications.ts', 'src/lib/sales/signoffStore.ts', 'src/components/sales/ManagerTools.tsx', 'src/lib/portals/signinRate.ts'].map(code).join('\n');
check(!/resend|sendgrid|nodemailer|googleapis|gmail|twilio|@slack|hooks\.slack|chat\.postMessage|sendEmail|sendMail|webhook|fetch\('https?:/i.test(modules), 'no email, text or Slack code in the new modules');
check(!/crm_intel_alerts|activated/i.test(modules), 'the crm_intel_alerts activated rule is not touched');
const mig = src('supabase/migrations/0153_crm_signoff_alerts_signin_rate.sql');
const migCode = mig.replace(/--.*$/gm, '');
check(!/crm_intel_alerts|alter table public\.crm_priority_settings|auto_approval_enabled\s*=\s*true|insert into public\.crm_priority_settings/i.test(migCode), '0153 leaves crm_intel_alerts and the crm_priority_settings auto-approval lock alone');
check(!/ziruzhhkkndgmdouithb|bond/i.test(migCode) && !/insert into public\.crm_threshold_versions[^;]*values \(1/i.test(migCode), '0153 has no Bond objects and seeds no rows');
check(src('src/lib/sales/thresholds.ts').includes('export const AUTO_APPROVAL_ENABLED = false as const;'), 'the code flag is unchanged');

if (failed > 0) {
  console.error(`\n${failed} sign-off self-test(s) failed.`);
  process.exit(1);
}
console.log('\nAll sign-off, alerts and sign-in limit self-tests passed.');
