# Portals: role model, Sales portal and Admin sales oversight

Status: draft. Slice 1 of the Sales portal sits on top of P1 (PR #90).

Feature flag `PORTALS_ENABLED`: ON by default on the development site only (`VERCEL_PROJECT_PRODUCTION_URL` = `cedargrowth.vercel.app`; Gary, Dec 3 2026: "start full data mode with features on"). OFF everywhere else unless set to `true`/`1`. `false`/`0` is the kill switch, also on the dev site.

Migration `0150_crm_sales_portal_slice1.sql` is written and tested on a throwaway local Postgres only. It is NOT applied to the hosted Supabase project. Applying it and loading any data happens only after LITMUS, SENTINEL, VERNIER and Gary's merge call. Until then every Sales and Admin view says "Sales data is not set up yet" instead of showing zeros.

No invites, no sends, no Gmail or Calendar OAuth, no logins created.

## What exists
- Role model and access rules: `src/lib/portals/model.ts`, `access.ts`. Sales and Admin have pages. Purchasing is modeled only (no page, no data).
- Own-accounts helpers: `src/lib/portals/ownership.ts`. Desk rule: `src/lib/crm/ownScope.ts`.
- Sales (`/sales`): Today queue, one-tap Update, My accounts (stage, next action, short "why"), Already in contact tab with a license check, Market ranking of the rep's own accounts. Link to the field app for "pick stops in a region and open Maps" (unchanged; the scored planner comes later).
- Admin (`/admin`, admins only): market data and priority ranking for every store with figures and a suggested priority, possible opportunities, two-reps-on-one-account alerts, data imports and the review queue.
- API: `/api/sales/today`, `update`, `contact-check`, `market`, `priority`, `alerts`, `imports`, `imports/action`, `review`. Writes need the `x-cedargrowth-portal: 1` header and same origin.

## Rules encoded
- Admins: gary@, kevin@, ops@cedargrowthco.com. Purchasing: thomas@, ben@. Salespeople: own accounts only.
- Own accounts is enforced on the existing desk too. A desk salesperson (`crm_sales_memberships.desk_role = 'salesperson'`) is sent from `/admin/crm` to `/sales` (or `/sales/field` with the flag off), gets 403 on every `/api/admin/crm/*` route except field, visits, samples, media and place photos, and those routes filter or refuse by `assigned_rep` (exact address match). Owner and CRM administrator keep the full desk.
- Account stages (Target, Buyer identified, Pitched, Sampling, Vendor setup, First order, Active account, Lapsed, Not now, Not a fit) sit beside the unchanged deal stages, with next-action wording.
- Update: one call (`crm_sales_update`) writes the activity row, stage, next step, follow-up date, last touch, closes the earlier "Follow up:" task and opens the new one, and checks crossover.
- Two reps on one account: when a rep updates an account another rep touched in the last 30 days, or records contact with a store another rep owns, an alert row is queued for Nick and Gary (`crm_crossover_alerts`, delivery `queued_email_not_configured`). Nothing is emailed: outbound email for alerts is not configured. Nick's address is read from `SALES_ALERT_NICK_EMAIL`; until set, the queue shows "nick (address pending)".
- Wave and priority: set by hand by the sales manager or an admin (`crm_set_priority`, source `manual`). Suggestions use proposed thresholds (`src/lib/sales/thresholds.ts`). Auto-approval is OFF in code and locked off in the database until Gary and Nick confirm the thresholds.
- Market data: reps see only their own accounts and a short reason (rank and trend, no dollar figures). Admins see figures for every store. Only published data (after provenance confirmation and a named approver) is read.

## Data imports (the six files)
Stage, then review, then a named approver who is not the uploader, with a source tag. Never creates an account.
- Target list: keeps license, wave, priority, stage and the flag. Market figures, buyer names, emails, phones and anything Bond are stripped. Flagged and "Verify open" rows go to review. Fills empty fields only; a manual priority is never overwritten.
- Store name to license map: a match aid only.
- Contacts (personal data): matched by license to exactly one CedarGrowth account; everything else (the 354 unlinked, ambiguous, or unknown licenses) waits in review. Storing a contact is not consent to email them. Staged rows are not readable by the app role and are deleted once imported or resolved.
- Activity seed: staged and counted; the one row is not imported in this slice.
- Store-level sales (hoodie.json): staged and hidden. Publish is refused until someone other than the uploader confirms it is an official Hoodie share or an MCP pull (Hoodie terms 4(b)).
- The prototype HTML is never imported. No Bond SKUs, prices, talk tracks or branding.

## Tests
- `npm run test:sales`: unit tests plus `scripts/crm-0150-selftest.sh` (applies 0120..0142 + 0150 locally, exercises every function, RLS and grants, rolls back, re-applies).
- `SALES_SEED_DIR=<folder> sh scripts/sales-seed-local-dryrun.sh`: LOCAL ONLY dry run of the load on synthetic accounts; prints counts only.

## Rollback
- Switch off: `PORTALS_ENABLED=false` on the dev site. `/sales` and `/admin` return 404.
- Schema (only if 0150 was applied): `psql --single-transaction -v ON_ERROR_STOP=1 -f scripts/crm-rollback-0150.sql`, after a backup. Restores the 0139 account guard and the 0132 activity kinds.
- Code: revert the PR.

## Design only (not built)
- Invites from info@, Gmail and Calendar at sign-up, emailing the crossover alerts, the scored week/month route planner, packaging, Purchasing screens.
