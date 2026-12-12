# Proposed SQL

NOT APPLIED. Nothing in this folder has been run against the hosted database.

`supabase db push` reads `supabase/migrations` only. The shell tests in
`scripts/` name specific migration files. Neither picks up this folder.

Each file requires Gary's explicit approval before anyone runs it, in the
Supabase SQL editor, as a role that can bypass row level security (the
`postgres` role). Do not run these as `anon`, `authenticated`, or
`service_role`.

- `a_practice_view_and_function_grants.sql` makes the five
  `practice_*_current_*` views `security_invoker`, revokes anon access, and
  pins `search_path` on the three Practice functions whose search_path is
  unset.
- `b_assigned_rep_and_memberships.sql` is a template. It aborts while the
  placeholder rep-to-account rows are still in place. It does not contain a
  real assignment.
- `c_portal_contact_dedupe.sql` backs up `crm_portal_contacts`, deletes only
  exact duplicates (same account and email, keeper is the oldest row), and
  includes a report query for rows whose `account_id` is null. The delete
  aborts unless it still sees the audited shape: 9 groups and 10 extra rows.
