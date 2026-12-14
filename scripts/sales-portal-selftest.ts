// Sales portal: money format, access, persistence, CSV and route planning.
// Synthetic rows only. No database and no network.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/sales-portal-selftest.ts

import { helpCrmFor } from '../src/lib/sales/portalHandlers.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolvePortalAccess, accountScopeFor } from '../src/lib/portals/access.ts';
import { ADMIN_EMAILS, SALES_MANAGER_EMAILS } from '../src/lib/portals/model.ts';
import { adminPageStatus, ADMIN_PAGES } from '../src/lib/portals/adminOnly.ts';
import { fillBlankStoreContact, parseAccountPhone, parseAccountWebsite } from '../src/lib/crm/accountContact.ts';
import { formatThousands } from '../src/lib/sales/money.ts';
import { trimNotesTail } from '../src/lib/sales/portalStore.ts';
import { PITCH_PRICE_NOTE } from '../src/lib/sales/pitch.ts';
import { districtCounties, handlePortalExport, handlePortalRead, handlePortalWrite, parseRepEmail, type PortalCtx } from '../src/lib/sales/portalHandlers.ts';
import { MemoryPortalStore } from '../src/lib/sales/portalStore.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';
import type { PortalAccount } from '../src/lib/sales/today.ts';
import type { StoreMetrics } from '../src/lib/sales/market.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else { failed += 1; console.error(`FAIL: ${msg}`); }
}
const src = (p: string) => readFileSync(join(import.meta.dirname, '..', p), 'utf8');

check(formatThousands(2306) === '$2.31M', '2306 thousand dollars renders as $2.31M');
check(formatThousands(177) === '$177K', '177 thousand dollars renders as $177K');
check(formatThousands(0.8) === '$800', '0.8 thousand dollars renders as $800');
check(formatThousands(null) === 'None', 'missing money is None, not zero');
check(formatThousands(999.5) === '$1M' && formatThousands(999.499) === '$999K', '999,500 dollars rolls over to $1M instead of $1000K');
const oldLine = 'x'.repeat(3990);
const kept = trimNotesTail(`${oldLine}\n[${'2026-12-14'}] Moved from Future contacts to the working list by rep1@cedargrowthco.com.`);
check(kept.length === 4000 && kept.endsWith('rep1@cedargrowthco.com.'), 'a long note keeps the new line at the end');
check(!PITCH_PRICE_NOTE.includes('45') && !PITCH_PRICE_NOTE.includes('90'), 'pitch copy does not invent wholesale or retail prices');
check(ADMIN_EMAILS.slice().sort().join() === 'gary@cedargrowthco.com,kevin@cedargrowthco.com,ops@cedargrowthco.com,thomas@cedargrowthco.com', 'admins are gary, kevin, ops and thomas');
check(SALES_MANAGER_EMAILS.join() === 'nick@cedargrowthco.com', 'Nick is the sales manager');

const rep = resolvePortalAccess({ email: 'rep1@cedargrowthco.com', emailConfirmed: true, userId: 'u-rep', memberships: [{ brand: 'cedargrowth', deskRole: 'salesperson', revokedAt: null }] });
const nick = resolvePortalAccess({ email: 'nick@cedargrowthco.com', emailConfirmed: true, userId: 'u-nick', memberships: [] });
const gary = resolvePortalAccess({ email: 'gary@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const buyer = resolvePortalAccess({ email: 'ben@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] });
const marketing = resolvePortalAccess({ email: 'coord@cedargrowthco.com', emailConfirmed: true, userId: null, memberships: [] }, { adminEmails: ADMIN_EMAILS, purchasingEmails: [], marketingEmails: ['coord@cedargrowthco.com'], salesManagerEmails: SALES_MANAGER_EMAILS });
check(accountScopeFor(nick) === 'all' && !nick.isAdmin && accountScopeFor(rep) === 'own' && !rep.isAdmin && gary.isAdmin, 'scope: Nick all, rep own, neither is admin');
for (const path of ADMIN_PAGES) {
  const denied = path === '/admin/aeo' || path.startsWith('/admin/aeo/') ? 404 : 403;
  check(adminPageStatus(true, rep, true, path) === denied && adminPageStatus(true, nick, true, path) === denied, `${path} refuses a salesperson and Nick`);
}

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const accounts: PortalAccount[] = [
  { id: A, displayName: 'Own Store', city: 'Buffalo', county: 'Erie', street: '1 Main', postalCode: '14201', latitude: 42.9, longitude: -78.87, notes: '', licenseRef: 'OCM-OWN', assignedRep: 'rep1@cedargrowthco.com', accountStage: 'target', wave: 1, priority: 'A', prioritySource: 'manual', nextStep: null, followUpOn: '2026-12-01', stageChangedAt: null, lastTouchAt: null, lastTouchBy: null },
  { id: B, displayName: 'Other Store', city: 'Rochester', county: 'Monroe', street: '2 Main', postalCode: '14604', latitude: 43.15, longitude: -77.6, notes: '', licenseRef: 'OCM-OTHER', assignedRep: 'other@cedargrowthco.com', accountStage: 'target', wave: 1, priority: 'B', prioritySource: 'manual', nextStep: null, followUpOn: null, stageChangedAt: null, lastTouchAt: null, lastTouchBy: null },
];
const metrics: StoreMetrics[] = [{
  license: 'OCM-OWN', storeName: 'Own Store', periodEndMonth: '2026-10-01', lookbackMonths: 12, storesInState: 10, totalLookbackK: 100, totalRank: 1,
  vapeLookbackK: 2306, vapeRank: 1, vapeLastMonthK: 10, vapeLast3K: 30, vapePrior3K: 20, vapeSharePct: null,
  rosinLookbackK: 42, rosinRank: 1, rosinLastMonthK: 4, rosinLast3K: 12, rosinPrior3K: 8,
}];
const portal = new MemoryPortalStore();
let lastRecipients: string[] = [];
let lastCreate: { actor: string; assignedRep: string } | null = null;
const store = new Proxy({} as SalesStore, {
  get(_t, prop) {
    if (prop === 'listAccounts') return async () => ({ state: 'ok' as const, value: accounts });
    if (prop === 'latestMetrics') return async () => ({ state: 'ok' as const, value: metrics });
    if (prop === 'setPriority') return async (id: string, wave: 1 | 2 | 3 | null, priority: string | null) => {
      const row = accounts.find((item) => item.id === id);
      if (!row) return { state: 'ok' as const, value: false };
      row.wave = wave;
      row.priority = priority as PortalAccount['priority'];
      return { state: 'ok' as const, value: true };
    };
    if (prop === 'salesUpdate') return async (call: { accountId: string; accountStage: string | null; followUpOn: string | null; nextStep: string | null; actorEmail: string; enforceOwner: boolean; recipients?: string[] }) => {
      lastRecipients = call.recipients ?? [];
      const row = accounts.find((item) => item.id === call.accountId);
      if (!row || (call.enforceOwner && row.assignedRep !== call.actorEmail)) return { state: 'ok' as const, value: { ok: false, reason: 'not_owner' as const } };
      if (call.accountStage) row.accountStage = call.accountStage as PortalAccount['accountStage'];
      row.followUpOn = call.followUpOn;
      row.nextStep = call.nextStep;
      row.lastTouchAt = '2026-12-09T15:00:00Z';
      return { state: 'ok' as const, value: { ok: true, taskId: null, crossover: null } };
    };
    return async () => ({ state: 'ok' as const, value: [] });
  },
});
const originalPatch = portal.patchAccount.bind(portal);
portal.patchAccount = async (id, patch, actor) => {
  const row = accounts.find((item) => item.id === id);
  if (row) {
    if (patch.accountStage !== undefined) row.accountStage = patch.accountStage as PortalAccount['accountStage'];
    if (patch.nextStep !== undefined) row.nextStep = patch.nextStep ?? null;
    if (patch.notes !== undefined) row.notes = patch.notes ?? '';
    if (patch.followUpOn !== undefined) row.followUpOn = patch.followUpOn;
  }
  return originalPatch(id, patch, actor);
};

function ctx(access: ReturnType<typeof resolvePortalAccess>, request: Request): PortalCtx {
  return { enabled: true, access, identity: { email: access.email, userId: access.userId }, request, store, today: '2026-12-09', portal, createAccount: async (input) => {
    lastCreate = { actor: input.actor, assignedRep: input.assignedRep };
    const id = '00000000-0000-4000-8000-000000000099';
    accounts.push({ id, displayName: input.displayName, city: input.city, county: input.county, street: input.street, postalCode: input.postalCode, latitude: 42.9, longitude: -78.8, notes: '', licenseRef: null, assignedRep: input.assignedRep, accountStage: 'target', wave: null, priority: null, prioritySource: null, nextStep: null, followUpOn: null, stageChangedAt: null, lastTouchAt: null, lastTouchBy: null });
    return { state: 'ok', value: { id } };
  } };
}
const headers = { 'content-type': 'application/json', 'x-cedargrowth-portal': '1', origin: 'https://cedargrowth.vercel.app', 'sec-fetch-site': 'same-origin' };
const post = (access: ReturnType<typeof resolvePortalAccess>, body: unknown) => handlePortalWrite(ctx(access, new Request('https://cedargrowth.vercel.app/api/sales/portal', { method: 'POST', headers, body: JSON.stringify(body) })));

const nobody = resolvePortalAccess({ email: null, emailConfirmed: false, userId: null, memberships: [] });
const unsigned = await handlePortalRead({ ...ctx(nobody, new Request('https://cedargrowth.vercel.app/api/sales/portal')), signedIn: false });
const unsignedExport = await handlePortalExport({ ...ctx(nobody, new Request('https://cedargrowth.vercel.app/api/sales/portal/export')), signedIn: false });
const unsignedWrite = await post(nobody, { action: 'add_contact', name: 'Nope' });
check(unsigned.status === 401 && unsignedExport.status === 401 && unsignedWrite.status === 401 && !JSON.stringify(unsigned.body).includes('Own Store') && !unsignedExport.csv, 'an unsigned portal read, export or write is 401 with no data');
check((await handlePortalRead({ ...ctx(nobody, new Request('https://cedargrowth.vercel.app/api/sales/portal')), enabled: false, signedIn: false })).status === 404, 'portals flag off stays 404 on the portal route');
const buyerRead = await handlePortalRead(ctx(buyer, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
const marketingRead = await handlePortalRead(ctx(marketing, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
check(buyerRead.status === 403 && marketingRead.status === 403 && !JSON.stringify(buyerRead.body).includes('Own Store') && !JSON.stringify(marketingRead.body).includes('Own Store'), 'purchasing and marketing get 403 and no store names');

const repRead = await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
const repRows = repRead.body.rows as { displayName: string; vapeK: number | null }[];
check(repRead.status === 200 && repRows.length === 1 && repRows[0].displayName === 'Own Store' && !JSON.stringify(repRead.body).includes('Other Store'), 'a salesperson sees only their own account');
check(repRows[0].vapeK === 2306, 'vape figure stays in thousands for the formatter');
const repCsv = await handlePortalExport(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal/export')));
check(repCsv.status === 200 && repCsv.csv?.includes('$2.31M') && !repCsv.csv?.includes('$2306K') && !repCsv.csv?.includes('Other Store'), 'CSV formats all-vape dollars and stays on the rep book');

const nickRead = await handlePortalRead(ctx(nick, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
check(nickRead.status === 200 && (nickRead.body.rows as unknown[]).length === 2, 'Nick sees every CedarGrowth account');

const quick = await post(rep, { action: 'quick_update', accountId: A, channel: 'visit', outcome: 'pitched', note: 'Met the buyer' });
check(quick.status === 200 && accounts[0].accountStage === 'pitched', 'quick update persists the stage');
check(lastRecipients.includes('gary@cedargrowthco.com') && lastRecipients.includes('nick@cedargrowthco.com') && lastRecipients.length >= 2, 'quick update sends the real crossover recipients');
const dated = await post(rep, { action: 'quick_update', accountId: A, channel: 'visit', outcome: 'pitched', followUpOn: '3' });
check(dated.status === 200 && accounts[0].followUpOn === '2026-12-19', 'follow-up value 3 uses the outcome date instead of failing');
const again = await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
check((again.body.activity as { summary: string }[])[0]?.summary.includes('Pitched'), 'quick update is still in activity after a reload');

const saved = await post(nick, { action: 'save_account', accountId: A, priority: 'B', wave: 1, buyerName: 'Casey', notes: 'Left a card' });
check(saved.status === 200 && accounts[0].priority === 'B' && accounts[0].notes === 'Left a card', 'Nick can save priority and notes');
const repPriority = await post(rep, { action: 'save_account', accountId: A, priority: 'A', notes: 'Rep note' });
check(repPriority.status === 200 && repPriority.body.prioritySaved === false && accounts[0].priority === 'B' && accounts[0].notes === 'Rep note', 'a salesperson saves notes and cannot change priority');

const contact = await post(rep, { action: 'add_contact', accountId: null, name: 'New Buyer', title: 'Buyer', isBuyer: true });
check(contact.status === 201, 'an unlinked contact saves');
const afterContact = await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
check((afterContact.body.contacts as { name: string }[]).some((row) => row.name === 'New Buyer'), 'the contact is still there after reload');

// Edit a contact or link it to a store (request fc082718, Nick, Dec 11 2026).
const unplacedId = portal.contacts.find((row) => row.name === 'New Buyer')!.id;
const nickUnplaced = (await portal.saveContact({ accountId: null, name: 'List Buyer', title: null, email: null, phone: null, notes: '', isBuyer: true, createdBy: 'gary@cedargrowthco.com' })).state === 'ok' ? portal.contacts.find((row) => row.name === 'List Buyer')!.id : '';
const otherContact = (await portal.saveContact({ accountId: B, name: 'Other Buyer', title: 'Buyer', email: null, phone: null, notes: '', isBuyer: true, createdBy: 'other@cedargrowthco.com' })).state === 'ok' ? portal.contacts.find((row) => row.name === 'Other Buyer')!.id : '';
const repLink = await post(rep, { action: 'edit_contact', id: unplacedId, accountId: A });
check(repLink.status === 200 && portal.contacts.find((row) => row.id === unplacedId)?.accountId === A && portal.contacts.find((row) => row.id === unplacedId)?.createdBy === 'rep1@cedargrowthco.com', 'a rep links their own unplaced contact to their store; the author is kept');
check(portal.activity.some((row) => row.accountId === A && row.summary === 'Contact linked: New Buyer'), 'linking a contact logs a note on the store');
const repOtherStore = await post(rep, { action: 'edit_contact', id: unplacedId, accountId: B });
check(repOtherStore.status === 404 && portal.contacts.find((row) => row.id === unplacedId)?.accountId === A, 'a rep cannot move a contact onto a store that is not theirs');
check((await post(rep, { action: 'edit_contact', id: otherContact, name: 'Hijack' })).status === 404 && portal.contacts.find((row) => row.id === otherContact)?.name === 'Other Buyer', "a rep cannot edit a contact on another rep's store");
check((await post(rep, { action: 'edit_contact', id: nickUnplaced, accountId: A })).status === 404 && portal.contacts.find((row) => row.id === nickUnplaced)?.accountId === null, 'a rep cannot link an unplaced contact someone else added');
const nickLink = await post(nick, { action: 'edit_contact', id: nickUnplaced, accountId: B });
check(nickLink.status === 200 && portal.contacts.find((row) => row.id === nickUnplaced)?.accountId === B, 'Nick links any unplaced contact to any store');
const nickEdit = await post(nick, { action: 'edit_contact', id: otherContact, name: '  Dana  Reyes ', title: 'Owner', email: 'dana@store.example', phone: '', isBuyer: false, notes: 'Prefers texts' });
const dana = portal.contacts.find((row) => row.id === otherContact);
check(nickEdit.status === 200 && dana?.name === 'Dana Reyes' && dana.title === 'Owner' && dana.email === 'dana@store.example' && dana.phone === null && dana.isBuyer === false && dana.notes === 'Prefers texts' && dana.accountId === B, 'Nick edits name, role, email, phone, note and buyer flag');
check((await post(nick, { action: 'edit_contact', id: otherContact, name: '' })).status === 400 && portal.contacts.find((row) => row.id === otherContact)?.name === 'Dana Reyes', 'an empty name is refused');
check((await post(nick, { action: 'edit_contact', id: otherContact, phone: 'x'.repeat(41) })).status === 400 && portal.contacts.find((row) => row.id === otherContact)?.phone === null, 'a too-long field is refused, not wiped');
check((await post(nick, { action: 'edit_contact', id: otherContact })).status === 400, 'an edit with nothing to change is refused');
check((await post(nick, { action: 'edit_contact', id: 'not-a-uuid', name: 'X' })).status === 400, 'a bad contact id is refused');
check((await post(nick, { action: 'edit_contact', id: '00000000-0000-4000-8000-0000000000ff', name: 'X' })).status === 404, 'an unknown contact is 404');
check((await post(nick, { action: 'edit_contact', id: otherContact, accountId: 'nope' })).status === 400, 'a bad store id is refused');
const nickUnlink = await post(nick, { action: 'edit_contact', id: nickUnplaced, accountId: null });
check(nickUnlink.status === 200 && portal.contacts.find((row) => row.id === nickUnplaced)?.accountId === null, 'Nick can take a contact off a store');
check((await post(nobody, { action: 'edit_contact', id: otherContact, name: 'X' })).status === 401, 'an unsigned edit is 401');
const uiContacts = src('src/components/sales/SalesPortal.tsx');
check(uiContacts.includes("action: 'edit_contact'") && uiContacts.includes("'Link to a store'") && uiContacts.includes('cg-contact-store-find'), 'the Contacts tab has Edit, Link to a store and a store search');

const drop = await post(rep, { action: 'drop_samples', accountId: A, givenTo: 'Casey', lines: [{ product: 'vape-1g', units: 2 }] });
check(drop.status === 201 && drop.body.persisted === true, 'a sample drop persists');
const planned = await post(rep, { action: 'plan_route', kind: 'day', startFrom: 'buffalo', stops: 4, radius: 90, routeOn: '2026-12-09' });
check(planned.status === 200 && planned.body.persisted === true, 'planning a route persists when coordinates exist');
const routed = await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
const routeId = (routed.body.routes as { id: string }[])[0]?.id;
check(!!routeId, 'the route is still there after reload');
const optimized = await post(rep, { action: 'optimize_route', routeId });
check(optimized.status === 200 && optimized.body.persisted === true, 'optimize rewrites the saved route');
const removed = await post(rep, { action: 'delete_route', routeId });
check(removed.status === 200, 'delete marks the route deleted');
const gone = await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')));
check(!(gone.body.routes as { id: string }[]).some((row) => row.id === routeId), 'a deleted route stays gone after reload');

const added = await post(rep, { action: 'add_store', displayName: 'New Field Store', city: 'Buffalo', county: 'Erie', street: '9 Elm', postalCode: '14202', priority: 'A' });
check(added.status === 201 && added.body.priorityReason, 'a salesperson can add a store and is told priority was not set');
check(accounts.some((row) => row.displayName === 'New Field Store' && row.assignedRep === 'rep1@cedargrowthco.com'), 'the new store is assigned to the rep');
check(lastCreate?.actor === 'rep1@cedargrowthco.com' && lastCreate.assignedRep === 'rep1@cedargrowthco.com', 'add store records the rep who added it');
const assigned = await post(nick, { action: 'add_store', displayName: 'Assigned Store', city: 'Buffalo', county: 'Erie', assignedRep: 'rep1@cedargrowthco.com' });
check(assigned.status === 201 && lastCreate?.actor === 'nick@cedargrowthco.com' && lastCreate.assignedRep === 'rep1@cedargrowthco.com', 'a manager add records Nick as the actor and the chosen rep as the owner');
const badRep = await post(nick, { action: 'add_store', displayName: 'Bad Rep Store', city: 'Buffalo', county: 'Erie', assignedRep: 'not-a-rep@example.com' });
check(badRep.status === 400 && !accounts.some((row) => row.displayName === 'Bad Rep Store'), 'a manager cannot assign a store to an address that is not a salesperson');
const notesBefore = accounts[0].notes;
const refusedPhone = await post(rep, { action: 'save_account', accountId: A, notes: 'should not stick', storePhone: '@@@' });
check(refusedPhone.status === 400 && accounts[0].notes === notesBefore, 'a bad phone is refused before the note is written');
const detailLogs = () => portal.activity.filter((row) => row.summary === 'Account details saved').length;
const beforeSame = detailLogs();
const same = await post(rep, { action: 'save_account', accountId: A, notes: accounts[0].notes });
check(same.status === 200 && detailLogs() === beforeSame, 'saving without a real change does not log Account details saved');

const ui = src('src/components/sales/SalesPortal.tsx') + src('src/components/sales/SalesWorkspace.tsx');
check(!/bond/i.test(ui) && !/\$45|\$90/.test(ui), 'portal screens have no Bond naming and no invented prices');
check(src('src/components/sales/SalesWorkspace.tsx').includes("'Pipeline'") && src('src/components/sales/SalesWorkspace.tsx').includes("'My target'"), 'the old desk file still has its labels so the page can mount it again');
const salesPage = src('src/app/sales/page.tsx');
check(salesPage.includes('<SalesPortal />') && !salesPage.includes('SalesWorkspace') && !salesPage.includes('Dispensaries and wholesale'), 'the sales page mounts the 8-tab portal and not the old desk');
const portalSrc = src('src/components/sales/SalesPortal.tsx');
check(portalSrc.includes("{ id: 'today', label: 'Today' }, { id: 'pipeline', label: 'Pipeline' }, { id: 'accounts', label: 'Accounts' }, { id: 'contacts', label: 'Contacts' },") && portalSrc.includes("{ id: 'priority', label: 'Priority' }, { id: 'route', label: 'Route' }, { id: 'samples', label: 'Samples' }, { id: 'data', label: 'Vape data' }"), 'portal tabs stay in mockup order');
check(portalSrc.includes('Contacts need migration 0157') && portalSrc.includes('Routes and office days need migration 0157') && portalSrc.includes('Sample drops need migration 0157'), 'contacts, route and samples say when 0157 is missing');
const goodPhone = parseAccountPhone('(716) 555-0100 x12');
const badPhone = parseAccountPhone('call me');
const longPhone = parseAccountPhone('1'.repeat(33));
const goodSite = parseAccountWebsite('https://field-store.example/menu');
const httpSite = parseAccountWebsite('http://field-store.example');
const badSite = parseAccountWebsite('javascript:alert(1)');
const blankSite = parseAccountWebsite('  ');
check(goodPhone.ok && goodPhone.value === '(716) 555-0100 x12' && !badPhone.ok && !longPhone.ok && parseAccountPhone('').ok && parseAccountPhone('').value === null, 'phone allows digits, spaces, and + ( ) - . x up to 32 characters');
check(goodSite.ok && goodSite.value === 'https://field-store.example/menu' && httpSite.ok && !badSite.ok && blankSite.ok && blankSite.value === null, 'website must be http or https and at most 500 characters');
const blankFill = fillBlankStoreContact({ phone: null, website: null }, { phone: '(716) 555-0101', website: 'https://store.example' });
const keepFill = fillBlankStoreContact({ phone: '7165550199', website: 'https://kept.example' }, { phone: '(716) 555-0101', website: 'https://store.example' });
check(blankFill.phone === '(716) 555-0101' && blankFill.website === 'https://store.example' && keepFill.phone === '7165550199' && keepFill.website === 'https://kept.example', 'a blank phone or website can be filled and a stored value is kept');
check(portalSrc.includes('tel:') && portalSrc.includes('rel="noopener noreferrer"') && portalSrc.includes('fieldReady ?') && portalSrc.includes('Phone, website, opening package and buyer fields need migration 0157'), 'phone and website stay hidden until 0157 and open as a call link and a new tab');

// CRM Questions lookups read the portal's own scoped rows.
const repHelp = await helpCrmFor(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/assistant')));
const nickHelp = await helpCrmFor(ctx(nick, new Request('https://cedargrowth.vercel.app/api/sales/assistant')));
const repFound = (await repHelp?.searchAccounts('store', 20)) as { accounts: { name: string }[] } | undefined;
const nickFound = (await nickHelp?.searchAccounts('store', 20)) as { accounts: { name: string }[] } | undefined;
check(!!repFound && repFound.accounts.some((a) => a.name === 'Own Store') && !repFound.accounts.some((a) => a.name === 'Other Store'), 'help lookups show a rep only their own accounts');
check(!!nickFound && nickFound.accounts.some((a) => a.name === 'Other Store'), 'help lookups show the sales manager every account');
check(((await repHelp?.getAccount(B)) as { found: boolean }).found === false, 'a rep cannot open another rep\'s account in help');
check((await helpCrmFor({ ...ctx(nobody, new Request('https://cedargrowth.vercel.app/api/sales/assistant')), signedIn: false })) === null, 'help lookups are off when signed out');
const storeSrc = readFileSync('src/lib/sales/store.ts', 'utf8');
const assistantSrc = readFileSync('src/app/api/sales/assistant/route.ts', 'utf8');
check(storeSrc.includes(".neq('status', 'closed')") && assistantSrc.includes('helpCrmFor('), 'help lookups use the portal rows, which leave closed accounts out');

// Nick's contacts and Future contacts (Gary, Dec 10 2026).
const F = '00000000-0000-4000-8000-0000000000f1';
portal.contacts = [
  { id: 'c-own', accountId: A, name: 'Own Buyer', title: 'Buyer', email: 'buyer@own.test', phone: null, notes: '', isBuyer: true, createdBy: 'nick@cedargrowthco.com' },
  { id: 'c-other', accountId: B, name: 'Other Buyer', title: null, email: null, phone: null, notes: '', isBuyer: false, createdBy: 'nick@cedargrowthco.com' },
  { id: 'c-loose', accountId: null, name: 'Unplaced Person', title: null, email: 'x@chain.test', phone: null, notes: '', isBuyer: false, createdBy: 'nick@cedargrowthco.com' },
];
portal.future = [{ id: F, displayName: 'Later Store', city: 'Utica', county: 'Oneida', licenseRef: 'OCM-LATER' }];
const nickBundle = (await handlePortalRead(ctx(nick, new Request('https://cedargrowth.vercel.app/api/sales/portal')))).body as { contacts: { id: string }[]; future: { id: string }[] | null };
const repBundle = (await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')))).body as { contacts: { id: string }[]; future?: unknown };
check(nickBundle.contacts.some((c) => c.id === 'c-loose') && nickBundle.contacts.some((c) => c.id === 'c-other'), 'Nick sees every contact, including ones not yet placed on a store');
check(repBundle.contacts.some((c) => c.id === 'c-own') && !repBundle.contacts.some((c) => c.id === 'c-other' || c.id === 'c-loose'), 'a rep sees contacts on their own stores and not other unplaced ones');
check(Array.isArray(nickBundle.future) && nickBundle.future.length === 1 && repBundle.future === null, 'Future contacts are listed for Nick and not for a rep');
const repRestore = await post(rep, { action: 'restore_future', accountId: F });
check(repRestore.status === 403 && portal.restored.length === 0, 'a rep cannot move a Future contacts store');
check((await post(nick, { action: 'restore_future', accountId: 'nope' })).status === 400, 'restore needs a real store id');
check((await post(nick, { action: 'restore_future', accountId: B })).status === 404, 'restore refuses a store that is not in Future contacts');
const nickRestore = await post(nick, { action: 'restore_future', accountId: F });
check(nickRestore.status === 200 && portal.restored.length === 1 && portal.restored[0].actor === 'nick@cedargrowthco.com' && portal.future.length === 0, 'Nick moves a Future contacts store back to the working list');
const portalStoreSrc = readFileSync('src/lib/sales/portalStore.ts', 'utf8');
check(portalStoreSrc.includes(".eq('status', 'closed').ilike('notes', `%${FUTURE_TAG}%`)") && portalStoreSrc.includes("FUTURE_TAG = '[Future contacts]'"), 'Future contacts are closed stores tagged [Future contacts]');
const uiSrc = readFileSync('src/components/sales/SalesPortal.tsx', 'utf8');
check(uiSrc.includes("MANAGER_TABS: readonly PortalTab[] = ['future', 'salespeople']") && uiSrc.includes("data.canSetPriority === true"), 'the Future contacts and Salespeople tabs show only for the sales manager and admins');

// Salespeople and districts (0164).
check(parseRepEmail('Rep2@CedarGrowthCo.com').ok && (parseRepEmail('Rep2@CedarGrowthCo.com') as { email: string }).email === 'rep2@cedargrowthco.com', 'a rep email is lowercased');
check(!parseRepEmail('rep@gmail.com').ok && !parseRepEmail('nick@cedargrowthco.com').ok && !parseRepEmail('gary@cedargrowthco.com').ok && !parseRepEmail('ben@cedargrowthco.com').ok, 'outside emails, Nick, admins and purchasing are not given districts');
const capital = districtCounties({ region: 'Capital Region' });
check(capital.ok && capital.counties.includes('Albany') && capital.counties.includes('Saratoga') && !capital.counties.includes('Erie'), 'a region expands to its counties');
check(!districtCounties({}).ok && !districtCounties({ counties: ['Atlantis'] }).ok && !districtCounties({ region: 'Mars' }).ok, 'an empty, unknown county or unknown region district is refused');
const repAssign = await post(rep, { action: 'assign_district', repEmail: 'rep2@cedargrowthco.com', counties: ['Erie'] });
check(repAssign.status === 403 && portal.territories.length === 0, 'a salesperson cannot assign districts');
const nickAssign = await post(nick, { action: 'assign_district', repEmail: 'Rep2@cedargrowthco.com', region: 'Western New York' });
check(nickAssign.status === 200 && portal.territories.some((t) => t.county === 'Erie' && t.repEmail === 'rep2@cedargrowthco.com' && t.assignedBy === 'nick@cedargrowthco.com'), 'Nick assigns a region to a rep');
const garyAssign = await post(gary, { action: 'assign_district', repEmail: 'rep3@cedargrowthco.com', counties: ['monroe'] });
check(garyAssign.status === 200 && portal.territories.filter((t) => t.county === 'Monroe').length === 1 && portal.territories.find((t) => t.county === 'Monroe')?.repEmail === 'rep3@cedargrowthco.com', 'Gary assigns a county; one rep per county');
const nickView = (await handlePortalRead(ctx(nick, new Request('https://cedargrowth.vercel.app/api/sales/portal')))).body as { districts: { reps: { email: string; counties: string[] }[]; openCounties: { county: string }[] } | null };
const repView = (await handlePortalRead(ctx(rep, new Request('https://cedargrowth.vercel.app/api/sales/portal')))).body as { districts?: unknown };
check(!!nickView.districts && nickView.districts.reps.some((r) => r.email === 'rep2@cedargrowthco.com' && r.counties.includes('Erie')) && !nickView.districts.openCounties.some((c) => c.county === 'Erie'), 'Nick sees the team and which counties are still open');
check(repView.districts === null, 'a rep does not see the team or districts');
check((await post(rep, { action: 'unassign_district', county: 'Monroe' })).status === 403, 'a salesperson cannot remove districts');
const unassigned = await post(nick, { action: 'unassign_district', county: 'Monroe' });
check(unassigned.status === 200 && !portal.territories.some((t) => t.county === 'Monroe'), 'Nick removes a district');
const mig = readFileSync('supabase/migrations/0164_crm_rep_territories.sql', 'utf8');
check(mig.includes('force row level security') && mig.includes("a.status <> 'closed'") && mig.includes('a.assigned_rep is null or a.assigned_rep = any (v_previous)') && !/grant[^;]*authenticated/i.test(mig.replace(/revoke[^;]*;/gi, '')), '0164: server only, never closed stores, hand-picked stores kept');

if (failed > 0) {
  console.error(`${failed} sales portal self-test(s) failed.`);
  process.exit(1);
}
console.log('All sales portal self-tests passed.');
