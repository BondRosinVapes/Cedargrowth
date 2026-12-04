# Portals: role model, Sales, Admin and Purchasing

Status: draft. Slice 1 of the Sales portal sits on top of P1 (PR #90).

Feature flag `PORTALS_ENABLED`: ON by default on the development site only (`VERCEL_PROJECT_PRODUCTION_URL` = `cedargrowth.vercel.app`; Gary, Dec 3 2026: "start full data mode with features on"). OFF everywhere else unless set to `true`/`1`. `false`/`0` is the kill switch, also on the dev site.

Migration `0150_crm_sales_portal_slice1.sql` is applied to the hosted CedarGrowth project (Dec 3 2026). Migration `0151_hoodie_uploader_not_approver.sql` (Sales tabs PR) is written and tested on a throwaway local Postgres only and is NOT applied; apply it with `scripts/crm-apply-0151.sql` only after review and Gary's call.

No invites, no sends, no Gmail or Calendar OAuth, no logins created.

## What exists
- Role model and access rules: `src/lib/portals/model.ts`, `access.ts`. Sales, Admin and Purchasing have pages. Landing after sign-in: admins `/admin`, salespeople and the sales manager `/sales`, purchasing staff `/purchasing`.
- Purchasing (`/purchasing`, thomas@, ben@ and admins): the category list (fresh frozen, cured trim, smalls for prerolls, extra rosin, distillate for new manufacturing clients, botanical terpenes, cannabis terpenes, hash, premium flower, resin, co-packing, manufacturing, white labelling, other) and supplier inquiries: summary counts, list with category, status (including "open") and text filters and sorting, quoted-price range per category (compared only within the same unit; declined left out), detail with quick status change, add and edit (category, supplier, status, quantity, quoted price, notes). Every request times out into a message with a Try again button. `src/lib/purchasing/*`, `/api/purchasing/inquiries`, migration `0152_crm_purchasing_inquiries.sql` (applied). Writes: purchasing staff and admins. Reads, quoted prices included: any signed-in portal user (Gary's decision); sales reps and the sales manager do not get the page or a link to it. No orders (Nabis handles orders and collections; Metrc is wholesale only), no Canix, nothing sent. Separate from the public web supplier form (`crm_supplier_inquiries`, 0138), and stores no contact email or phone.
- Own-accounts helpers: `src/lib/portals/ownership.ts`. Desk rule: `src/lib/crm/ownScope.ts`.
- Sales (`/sales`): Today queue, one-tap Update, My accounts (stage, next action, short "why"), Already in contact tab with a license check, Market ranking of the rep's own accounts. Link to the field app for "pick stops in a region and open Maps" (unchanged; the scored planner comes later).
- Admin (`/admin`, admins only): a bento dashboard (`src/components/admin/AdminDashboard.tsx`, `src/lib/admin/overview.ts`, `/api/sales/overview`) built only from data already in the CRM: current accounts by status and account stage, prospects by Wave and priority, sales reporting (activity in 7 and 30 days, deals by stage with forecast sums, deals won in 30 days), a per-rep target sales table (scaffold: targets stay "Not set" until the metric is decided), tasks, regions, alerts, the import review queue, and Hoodie/Canix connection state. A panel whose source cannot be read says so instead of showing zeros. Below it: the existing market data and priority ranking, two-reps-on-one-account alerts, and data imports and review queue, now in the same grid. Links to Sales, Purchasing (once built) and the full CRM desk.
- Employees tab (`src/lib/admin/employees.ts`, `/api/sales/employees`): allowlisted staff plus CedarGrowth `crm_sales_memberships` rows. Name, email, role and portal access only; revoked and Bond rows excluded. Nothing else is shown until Gary says what the tab should hold.
- Sales desk tabs (`/sales`): Pipeline, Tasks, Contacts, Notes, Batches, Prospects (`src/lib/sales/desk.ts`, `/api/sales/desk`). Built on the existing CRM tables. A rep sees and edits only what hangs off their own accounts (assigned_rep, exact address); admins and the sales manager see every CedarGrowth account; Bond rows never appear. Writes: add note, add contact, add task, mark a task done, add a deal, move a deal's stage, add a prospect (always assigned to the rep who adds it; a manager or admin may name the rep). Batches lists released batches only, without lab file paths. Do-not-contact people show no email or phone.
- API: `/api/sales/desk`, `/api/sales/today`, `update`, `contact-check`, `market`, `priority`, `alerts`, `imports`, `imports/action`, `review`. Writes need the `x-cedargrowth-portal: 1` header and same origin.

## Rules encoded
- Admins: gary@, kevin@, ops@cedargrowthco.com. Purchasing: thomas@, ben@. Sales manager: nick@cedargrowthco.com (Sales portal, every CedarGrowth account, sets targets and Wave/priority; allowlist in `model.ts` until a grants table exists). Salespeople: own accounts only.
- Own accounts is enforced on the existing desk too. A desk salesperson (`crm_sales_memberships.desk_role = 'salesperson'`) is sent from `/admin/crm` to `/sales` (or `/sales/field` with the flag off), gets 403 on every `/api/admin/crm/*` route except field, visits, samples, media and place photos, and those routes filter or refuse by `assigned_rep` (exact address match). Owner and CRM administrator keep the full desk.
- Account stages (Target, Buyer identified, Pitched, Sampling, Vendor setup, First order, Active account, Lapsed, Not now, Not a fit) sit beside the unchanged deal stages, with next-action wording.
- Update: one call (`crm_sales_update`) writes the activity row, stage, next step, follow-up date, last touch, closes the earlier "Follow up:" task and opens the new one, and checks crossover.
- Two reps on one account: when a rep updates an account another rep touched in the last 30 days, or records contact with a store another rep owns, an alert row is queued for Nick and Gary (`crm_crossover_alerts`, delivery `queued_email_not_configured`). Nothing is emailed: outbound email for alerts is not configured. Recipients are gary@ and nick@cedargrowthco.com (`SALES_ALERT_NICK_EMAIL` overrides Nick's address).
- Wave and priority: set by hand by the sales manager or an admin (`crm_set_priority`, source `manual`). Suggestions use proposed thresholds (`src/lib/sales/thresholds.ts`). Auto-approval is OFF in code and locked off in the database until Gary and Nick confirm the thresholds.
- Market data: reps see only their own accounts and a short reason (rank and trend, no dollar figures). Admins see figures for every store. Only published data (after provenance confirmation and a named approver) is read.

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
- `npm run test:purchasing`: categories, parsing, gating, screen, plus `scripts/crm-0152-selftest.sh` (applies 0120..0142, 0150, 0151, then 0152 locally; exercises the functions and table checks, grants, rollback, re-apply).
- `npm run test:hoodie`: parser and route tests, the 0142 local migration test, and `scripts/crm-0151-selftest.sh` (reproduces the self-approval gap, applies 0151, checks the refusal, trigger, grants and state function, rolls back, re-applies).
- `SALES_SEED_DIR=<folder> sh scripts/sales-seed-local-dryrun.sh`: LOCAL ONLY dry run of the load on synthetic accounts; prints counts only.

## Rollback
- Switch off: `PORTALS_ENABLED=false` on the dev site. `/sales`, `/admin` and `/purchasing` return 404.
- Schema (only if 0150 was applied): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0150.sql`, after a backup. Restores the 0139 account guard and the 0132 activity kinds.
- Schema 0152 (only if applied; deletes purchasing rows): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0152.sql`.
- Schema 0151 (only if applied): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0151.sql`.
- Code: revert the PR.

## Design only (not built)
- Invites from info@, Gmail and Calendar at sign-up, emailing the crossover alerts, the scored week/month route planner, packaging, Purchasing orders or Canix inventory.
