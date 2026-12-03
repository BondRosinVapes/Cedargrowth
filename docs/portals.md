# Portals: role model and Sales portal (P1)

Status: draft. Feature flag `PORTALS_ENABLED` is OFF by default. No migration, no database write, no invite, no send, no OAuth, no login created.

## What exists in this phase
- Role model and access rules: `src/lib/portals/model.ts`, `access.ts`. Three portals are modeled (Sales, Purchasing, Admin) so the allowlists and rules are settled once. Only Sales has a page.
- Own-accounts helpers (pure, tested): `src/lib/portals/ownership.ts`.
- Target scaffolding (pure, tested, metric registry ships empty): `src/lib/portals/targets.ts`.
- Sales portal shell at `/sales` (no data read): `src/app/sales/page.tsx`.
- Flag-gated sign-in change: with the flag on, an allowlisted admin (no CRM membership) may sign in and lands on `/sales`. Flag off: sign-in is byte-for-byte the old logic.

## Rules encoded (Gary, Dec 3 2026)
- Admins: gary@, kevin@, ops@cedargrowthco.com. All three portals. Exact match after trim and lowercase. The address must be confirmed in Supabase Auth. Listing an address does not create a login.
- Purchasing users: thomas@, ben@cedargrowthco.com (QC and logistics manager added to `PURCHASING_EMAILS` on hire). Purchasing is a separate portal. It is not built, so they have no landing and cannot sign in through the portals yet.
- Salespeople: Sales portal, own accounts only (`filterAccountsForViewer`). Admin and the sales manager role see all CedarGrowth accounts. Bond rows are always dropped.
- Email and password sign-in, no MFA. Purchasing costs are visible to every signed-in portal user (`canViewPurchasingCosts`).
- Targets are set individually per rep by the sales manager (or admin). Metrics are undecided, so the registry is empty and nothing validates until it is filled.

## Limits to know before merging
- The own-accounts rule is not enforced on the existing CRM desk (`/admin/crm`, `/api/admin/crm/*`). Those still show every CedarGrowth account to a salesperson who opens them. The `/sales` page does not link salespeople to the desk. Wiring the filter into the store and API is the next Sales step.
- Sales access still comes from `crm_sales_memberships`. No grants table exists yet, so `resolvePortalAccess` runs in allowlist-ceiling mode. `sales_manager` can only come from a future grant row, so nobody holds it.
- `/sales` reads no data. Every section says Not built yet.
- Sessions, rate limiting and sign-out behavior are unchanged (about one hour access token, in-memory throttle).

## Design only (not built, not wired)
- Invites sent from info@cedargrowthco.com.
- Gmail and Google Calendar linked at sign-up in all portals (needs OAuth consent and an approved scopes review).
- An agent that monitors crossover and alerts a rep when another rep is already working an account they try to contact.
- Orders go through Canix to Metrc. Portals do not file with Metrc or move money.

## Not in this PR
Purchasing and Admin screens, the Admin bento dashboard and Employees tab are parked on branch `cursor/portals-parked-admin-purchasing` and are not part of this PR.

## Rollback
The flag is off, so reverting is optional for behavior. To remove: revert the PR (no schema to undo). To switch off in an environment: unset `PORTALS_ENABLED`. `/sales` then returns 404 again.
