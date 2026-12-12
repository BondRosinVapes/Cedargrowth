# Portals: role model, Sales, Admin, Purchasing and Marketing

Status: draft. Slice 1 of the Sales portal sits on top of P1 (PR #90).

Feature flag `PORTALS_ENABLED`: ON by default only on the production deployment of the development site (`VERCEL_ENV` = `production` and `VERCEL_PROJECT_PRODUCTION_URL` = `cedargrowth.vercel.app`; Gary, Dec 3 2026: "start full data mode with features on"). Preview deploys keep that host and stay OFF. OFF everywhere else unless set to `true`/`1` (local dev and tests use that). `false`/`0` is the kill switch, also on production.

Migrations `0150` to `0154` are applied to the hosted CedarGrowth project (`gncuknpulgzqnpxtxtry`), each after Gary's explicit approval: 0150 (Dec 3 2026), 0151 and 0152 (Dec 3, 3:58 PM ET approval), 0153 (Dec 3) and 0154 (Dec 3, 9:45 PM ET approval; structure only, no data, no target metric active until Gary picks one). Local proofs: `scripts/crm-0150-selftest.sh` and its siblings. The hosted project is the only one these touch; the Bond project is never touched.

No invites, no sends, no Gmail or Calendar OAuth, no logins created.

## What exists
- Role model and access rules: `src/lib/portals/model.ts`, `access.ts`. Sales, Admin and Purchasing have pages. Landing after sign-in: admins `/admin`, salespeople and the sales manager `/sales`, purchasing staff `/purchasing`.
- Purchasing (`/purchasing`, ben@ and admins): the category list (fresh frozen, cured trim, smalls for prerolls, extra rosin, distillate for new manufacturing clients, botanical terpenes, cannabis terpenes, hash, premium flower, resin, co-packing, manufacturing, white labelling, other) and supplier inquiries: summary counts, list with category, status (including "open") and text filters and sorting, quoted-price range per category (compared only within the same unit; declined left out), detail with quick status change, add and edit (category, supplier, status, quantity, quoted price, notes). Every request times out into a message with a Try again button. `src/lib/purchasing/*`, `/api/purchasing/inquiries`, migration `0152_crm_purchasing_inquiries.sql` (applied). Writes: purchasing staff and admins. Reads, quoted prices included: any signed-in portal user (Gary's decision); sales reps and the sales manager do not get the page or a link to it. No orders (Nabis handles orders and collections; Metrc is wholesale only), no Canix, nothing sent. Separate from the public web supplier form (`crm_supplier_inquiries`, 0138), and stores no contact email or phone.
- Marketing (`/marketing`, slice M1, admins gary@, kevin@, ops@, thomas@ plus the marketing coordinator): `src/lib/marketing/*`, `src/components/marketing/MarketingWorkspace.tsx`, `/api/marketing/{home,targets,account,notes}`. Tabs: Home (store counts by status, wave and priority, possible targets: Wave 1 or priority A stores nobody has started on, grouped by town, and an honest "nothing scheduled yet" card), Target search (every CedarGrowth account; filters for name or exact license, town, county, wave, priority, status, account stage and assigned rep; market tier, rank, trend and the short reason, never a dollar figure; an "already in contact" flag from open two-rep alerts and a rep touch in the last 30 days), Notes, Checklists (four read-only planning lists). Writes: exactly two, through existing CRM functions and no migration: add a store contact, and add a marketing note (a normal CRM note whose text starts with `Marketing: `, so Sales sees where it came from; Marketing shows only its own notes, never Sales notes). Marketing cannot change a store's assigned rep, wave, priority, stage or deals. Notes cannot use discount, coupon, giveaway, free or sample wording. Marketing users are listed in `MARKETING_COORDINATOR_EMAILS` in `src/lib/portals/model.ts`: robyn@ and torrie@cedargrowthco.com (Gary, Dec 10 2026). Adding someone is one lowercase line. Nick, salespeople and Purchasing get no page or link. Not built yet (needs the draft migration 0155, not in this repo and not applied): events, the calendar, showcases, budtender sessions, trade shows, street teams, saved checklists and the activity log.
- Own-accounts helpers: `src/lib/portals/ownership.ts`. Desk rule: `src/lib/crm/ownScope.ts`.
- Portal chrome (`src/components/portals/PortalFrame.tsx`, `shell.ts`): on a phone or tablet the column stays the existing 720px editorial width. From 1280px the four portals and the field app use the full page, with 32px side padding. Long prose and form fields stay at the editorial width; the page does not.
- Sales (`/sales`): Today queue, one-tap Update, My accounts (stage, next action, short "why"), Already in contact tab with a license check, Market ranking of the rep's own accounts. Link to the field app for "pick stops in a region and open Maps" (unchanged; the scored planner comes later).
- Admin (`/admin`, admins only): a bento dashboard (`src/components/admin/AdminDashboard.tsx`, `src/lib/admin/overview.ts`, `/api/sales/overview`) built only from data already in the CRM: current accounts by status and account stage, prospects by Wave and priority, sales reporting (activity in 7 and 30 days, deals by stage with forecast sums, deals won in 30 days), a per-rep target sales table (scaffold: targets stay "Not set" until the metric is decided), tasks, regions, alerts, the import review queue, and Hoodie/Canix connection state. A panel whose source cannot be read says so instead of showing zeros. Below it: the existing market data and priority ranking, two-reps-on-one-account alerts, and data imports and review queue, now in the same grid. Links to Sales, Purchasing (once built) and the full CRM desk.
- Employees tab (`src/lib/admin/employees.ts`, `/api/sales/employees`): allowlisted staff plus CedarGrowth `crm_sales_memberships` rows. Name, email, role and portal access only; revoked and Bond rows excluded. Nothing else is shown until Gary says what the tab should hold.
- Sales desk tabs (`/sales`): Pipeline, Tasks, Contacts, Notes, Batches, Prospects (`src/lib/sales/desk.ts`, `/api/sales/desk`). Built on the existing CRM tables. A rep sees and edits only what hangs off their own accounts (assigned_rep, exact address); admins and the sales manager see every CedarGrowth account; Bond rows never appear. Writes: add note, add contact, add task, mark a task done, add a deal, move a deal's stage, add a prospect (always assigned to the rep who adds it; a manager or admin may name the rep). Batches lists released batches only, without lab file paths. Do-not-contact people show no email or phone.
- API: `/api/sales/desk`, `/api/sales/today`, `update`, `contact-check`, `market`, `priority`, `alerts`, `imports`, `imports/action`, `review`. Writes need the `x-cedargrowth-portal: 1` header and same origin.

## Rules encoded
- Admins: gary@, kevin@, ops@, thomas@cedargrowthco.com. Purchasing: ben@cedargrowthco.com (Purchasing only, no Sales portal). Sales manager: nick@cedargrowthco.com (Sales portal, every CedarGrowth account, sets targets and Wave/priority; allowlist in `model.ts` until a grants table exists). Salespeople: own accounts only.
- Own accounts is enforced on the existing desk too. A desk salesperson (`crm_sales_memberships.desk_role = 'salesperson'`) is sent from `/admin/crm` to `/sales` (or `/sales/field` with the flag off), gets 403 on every `/api/admin/crm/*` route except field, visits, samples, media and place photos, and those routes filter or refuse by `assigned_rep` (exact address match). Owner and CRM administrator keep the full desk.
- Reads are paged, not capped at the 100 most recent accounts (`src/lib/crm/paging.ts`, `limits.ts`). A salesperson's own accounts are read by their exact address (an ilike prefilter in the query, then an exact trim+lowercase match in code, then the portal filter), paged up to 5,000, with their rows read per account (chunks of 100 ids). Managers and admins read up to 2,000 accounts and 1,000 rows per list and the screen says "Showing N of M" when that cut anything. The pager advances by the rows it actually receives, so a server max-rows setting lower than the request (Supabase default 1,000; the project value is not in this repo) loses nothing. Account, task, deal, visit and media checks on writes read the one row by id, not from a list.
- Account stages (Target, Buyer identified, Pitched, Sampling, Vendor setup, First order, Active account, Lapsed, Not now, Not a fit) sit beside the unchanged deal stages, with next-action wording.
- Update: one call (`crm_sales_update`) writes the activity row, stage, next step, follow-up date, last touch, closes the earlier "Follow up:" task and opens the new one, and checks crossover.
- Two reps on one account: when a rep updates an account another rep touched in the last 30 days, or records contact with a store another rep owns, an alert row is queued for Nick and Gary (`crm_crossover_alerts`, delivery `queued_email_not_configured`). Nothing is emailed: outbound email for alerts is not configured. Recipients are gary@ and nick@cedargrowthco.com (`SALES_ALERT_NICK_EMAIL` overrides Nick's address).
- Wave and priority: set by hand by the sales manager or an admin (`crm_set_priority`, source `manual`). Suggestions use one set of cut points: the version recorded on the Threshold sign-off screen when there is one (`src/lib/sales/cuts.ts`), otherwise the built-in proposal in `src/lib/sales/thresholds.ts`. The Market ranking and the opportunity alerts both read that same set. Auto-approval is OFF in code and locked off in the database until Gary and Nick confirm the thresholds.
- Market data: everyone in Sales sees dollar figures (Gary, 2026-12-10). Reps still see only their own accounts. Only published data (after provenance confirmation and a named approver) is read.

## Hoodie import fixes (Sales tabs PR)
- Territory label: the hard-coded "Needs Hoodie" is replaced for CedarGrowth by the actual state (`src/lib/crm/marketState.ts`): "Needs Hoodie data", "Hoodie file staged, not yet reviewed", or "Hoodie data published YYYY-MM-DD; regional share not computed yet". If the state cannot be read it says so. No share number is invented. Bond keeps its existing label.
- Store matching is license first: the importer reads a license column from the file (License, License Number, License #, after the metric columns) or the published name map (`crm_store_name_map`). A license that matches one account is automatic. A name-and-town match is never automatic: it is queued with its candidate and the reason "Matched by name and town only".
- The older (0142) publish path refuses self-approval once 0151 is applied: `hoodie_publish_import` becomes a wrapper that refuses when the approver is the uploader (case and spaces ignored), plus a table trigger backstop for new approvals. Historical runs are not rewritten. The importer shows the refusal reason.

## Data imports (the six files)
Stage, then review, then a named approver who is not the uploader, with a source tag. Never creates an account.
- Target list: keeps license, wave, priority, stage and the flag. Market figures, buyer names, emails, phones and anything Bond are stripped. Flagged and "Verify open" rows go to review. Fills empty fields only; a manual priority is never overwritten.
- Store name to license map: a match aid only.
- Contacts (personal data): matched by license to exactly one CedarGrowth account; everything else (the 354 unlinked, ambiguous, or unknown licenses) waits in review. Storing a contact is not consent to email them. Staged rows are not readable by the app role and are deleted once imported or resolved.
- Activity seed: staged and counted; the one row is not imported in this slice.
- Store-level sales (hoodie.json): staged and hidden. Publish is refused until someone other than the uploader confirms it is an official Hoodie share or an MCP pull (Hoodie terms 4(b)).
- The prototype HTML is never imported. No Bond SKUs, prices, talk tracks or branding.

## Tests
- `npm run test:sales`: unit tests, `scripts/sales-desk-selftest.ts` (desk tabs, sales manager, Hoodie label), plus `scripts/crm-0150-selftest.sh` (applies 0120..0142 + 0150 locally, exercises every function, RLS and grants, rolls back, re-applies).
- `npm run test:admin`: dashboard counts (Bond excluded, honest empty states, targets scaffold), roster contents and gating, screen render.
- `npm run test:marketing`: access matrix (admins, named coordinator, Nick, reps, Purchasing), search and filters, home counts, no dollar figures in any read, the two writes and every refused action, forbidden-signal and no-migration source checks, screens.
- `npm run test:purchasing`: categories, parsing, gating, screen, plus `scripts/crm-0152-selftest.sh` (applies 0120..0142, 0150, 0151, then 0152 locally; exercises the functions and table checks, grants, rollback, re-apply).
- `npm run test:hoodie`: parser and route tests, the 0142 local migration test, and `scripts/crm-0151-selftest.sh` (reproduces the self-approval gap, applies 0151, checks the refusal, trigger, grants and state function, rolls back, re-applies).
- `SALES_SEED_DIR=<folder> sh scripts/sales-seed-local-dryrun.sh`: LOCAL ONLY dry run of the load on synthetic accounts; prints counts only.

## Rollback
- Switch off: `PORTALS_ENABLED=false` on the dev site. `/sales`, `/admin`, `/purchasing` and `/marketing` return 404.
- Schema (only if 0150 was applied): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0150.sql`, after a backup. Restores the 0139 account guard and the 0132 activity kinds.
- Schema 0152 (only if applied; deletes purchasing rows): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0152.sql`.
- Schema 0151 (only if applied): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0151.sql`.
- Code: revert the PR.

## Sales visual system (KCCC-10)
- Sales (KCCC-10), Admin (KCCC-11), Purchasing (KCCC-12) and Marketing (KCCC-13) use it, so all four portals now share one look.
- Primitives live in `src/components/sales/look.ts` (type scale `TYPE`, button roles `BTN_*`, `MODERN_LOOK`) and `ui.tsx` (Chip, StatTile, Ring, ProgressBar, MixBar, EmptyState, CollapsibleTile, FilterChip, CopyButton, SkeletonBlock, bento grid helpers).
- Shared panels (`TargetsPanel`, `NotificationsPanel`, `ThresholdSignoff`) take an optional `modern` prop. Sales and Admin pass it; anywhere that does not keeps the original look.
- Soft geometry is additive in `tailwind.config.js` (`rounded-tile`, `rounded-card`, `rounded-pill`, `shadow-card`, `shadow-lift`). Colours are the existing tokens with alpha tints. Motion is `motion-safe:` only.
- Visual only: no data reads, endpoints, scoping or write paths changed. Filters, sorting, expand and copy work on rows already loaded.

## Admin visual pass (KCCC-11) and shared portal header
- Admin tabs (Dashboard, Targets, Sales reporting, Current accounts, Alerts, Threshold sign-off, Employees) and the Admin sections of market ranking, two-rep alerts and imports use the same bento tiles, `TYPE` scale and `BTN_*` roles. `/admin/crm` and `/admin/kelvin` are separate desks and are untouched.
- `ui.tsx` gained table, tab bar, `StatRow`, `SortHead` and `Avatar` helpers (additions only; existing Sales exports are unchanged).
- The shared `PortalFrame` header (eyebrow, email, portal nav, Sign out, title and intro) is restyled for all four portals: filled active nav, hover colour shift, distinct Sign out. Routing, role gating, which links appear and the sign-out request are unchanged.
- Visual only: Admin genomics stays counts by status. No data, API, permission or copy-meaning changes.

## Purchasing visual pass (KCCC-12)
- `/purchasing` (categories, summary tiles, filters, inquiry list, detail, add and edit form, loading, empty, no-match, error and view-only states) uses the same tiles, `TYPE` scale and `BTN_*` roles. The inquiry table became a card grid with status chips; every field is still shown.
- `ui.tsx` and `look.ts` are unchanged. Visual only: no data, API, permission or copy-meaning changes; quoted-price visibility is as before.

## Marketing visual pass (KCCC-13)
- `/marketing` (Home, Target search with the contacts and notes panel, Notes, Checklists, and the loading, empty and error states) uses the same tiles, `TYPE` scale and `BTN_*` roles. `ui.tsx` and `look.ts` are unchanged.
- Visual only: no data, API, permission or copy-meaning changes, and no scheduling, events or street-team features.

## Design only (not built)
- Invites from info@, Gmail and Calendar at sign-up, emailing the crossover alerts, the scored week/month route planner, packaging, Purchasing orders or Canix inventory.

## BOND CRM parity, phase 1 (Gary, 2026-12-10)
- Gary asked for the Sales portal to work exactly like Nick's BOND CRM prototype, keeping CedarGrowth's design, tabs and wording. Dollar figures for everyone, competitor brand names and pitch talk tracks are now allowed in Sales. Prices stay "not on file" until CedarGrowth prices are set. No Bond data, SKUs or branding is copied.
- New Pre-roll data tab; Vape data, Priority, Today (Worth knowing, Top targets) and the store drawer (Why this account, pitch points, market lines, find-online links) follow the prototype's logic (`src/lib/sales/insights.ts`, `src/components/sales/Insights.tsx`).
- 0161 adds `market_intel.store_prerolls` (Hoodie menu listings per store) attached to a staged store_sales run, and reads the market series from the published run's `stats.market`. Same stage, confirm, publish path; nothing is readable before a non-uploader publishes. Test: `scripts/crm-0161-selftest.sh`.
- Phase 2 (next PR): Route (saved starting points, route sketch, week and month day editing, add a past route), Update outcomes and chips, paste-a-signature contacts, sample feedback tracking.

## Help box: no character limit, file drop (Dec 10 2026)

- CRM Questions, Search Requests and CRM Upgrade Requests have no character limit. A hidden ceiling (1,000,000 characters, 4 MB per call) only keeps a call under the host's 4.5 MB cap.
- Gary, Nick, Kevin and ops (`FILE_DROP_EMAILS`) can drop files into Search Requests and CRM Upgrade Requests: up to 10 files, 3 MB each. Larger files go in Google Drive with the link in the details.
- Files are stored in `crm_portal_request_files` (0163): server only, RLS forced, no delete. The uploader and admins can download from the admin request list; downloads are always attachments.
- Claude's hourly request run reads the files with each request and builds the PR.

## Future contacts and Nick's contact list (Dec 10 2026)

- Future contacts: stores kept for later (the 341 CRM accounts that were not on Nick's list). They are `crm_accounts` rows with status `closed` and the line `[Future contacts]` in their notes, so they stay out of Today, Accounts, routes and help. The Sales portal tab "Future contacts" lists them for the sales manager and admins only (`canSetTargets`), with search and "Move to working list" (`restore_future`: status back to `prospect`, a dated note added). A rep gets 403. No schema change.
- The portal Contacts tab reads `crm_portal_contacts`. Nick's list was loaded there (1,474 rows: 1,372 on stores plus 102 not yet placed on a store), and the same 1,372 placed contacts are in `crm_contacts` for the CRM side. Contacts not placed on a store are visible to the sales manager and admins, and to the rep who added them; a rep sees contacts on their own stores. The list shows email and phone.
- Edit or link a contact (Nick, Dec 11 2026): every contact in the Contacts tab has Edit, and one with no store has Link to a store. The form edits store, name, role, phone, email, note and the buyer flag, with a store search. Action `edit_contact` on `/api/sales/portal`. The sales manager and admins can edit any contact and pick any store; a rep can edit contacts on their own stores and the unplaced contacts they added, and can only pick their own stores. The author is kept, and linking adds a "Contact linked" note on the store. No schema change (0157 table, service role). The CRM-side copy in `crm_contacts` is not changed.

## Salespeople and districts (0164, Dec 10 2026)

- Nick is the sales manager; Gary and Kevin oversee as admins. The Sales portal tab "Salespeople" (sales manager and admins only) gives a salesperson a district: a whole region or ticked counties. One salesperson per county (`crm_rep_territories`, unique per county).
- `crm_assign_territory(rep, counties, actor)`: saves the district and gives the rep every open store there with no rep or the county's previous rep. Stores assigned by hand to someone else stay; closed stores (Future contacts too) are never touched. `crm_unassign_territory(county, actor)`: removes the district and clears that rep from its open stores.
- A new store created without a rep gets its county's rep (insert trigger).
- Rep emails must be @cedargrowthco.com and cannot be an admin, the sales manager or purchasing. No login or membership is created: a rep sees their stores (own scope) once Gary gives them a salesperson login.
- Server only: RLS forced, only service_role is granted. Apply `scripts/crm-apply-0164.sql`, rollback `scripts/crm-rollback-0164.sql`, test `scripts/crm-0164-selftest.sh` (local Postgres).

## Chat (all four portals)

The Chat button (renamed from Help) sits bottom-right on Sales, Purchasing, Marketing and Admin. Anyone signed in to a portal can open it. CRM Questions answers from `src/lib/portals/help-guide.md`; store and account lookups stay Sales-scoped, so Purchasing and Marketing users get guide answers only. Search Requests and CRM Upgrade Requests stay limited to the request allowlist.

## Chat requests per portal (0165)

Search Requests: anyone signed in to the CRM; a search is labelled with the portal it came from when the person can open it. CRM Upgrade Requests, by portal: Sales, nick@ and admins; Purchasing, ben@, thomas@ and admins; Marketing, robyn@, torrie@ and admins; Admin, admins only. Salespeople do not file upgrades. Admins pick any of the four portals. Every upgrade request has a file box (Word, Excel, PDF or other, up to 10 files of 3 MB each). The admin list labels each request by portal ("Purchasing upgrade"). Migration 0165 adds `crm_portal_requests.portal` and the matching insert policy; until it is applied, the server retries without the column and only the 0160 allowlist can save requests.
