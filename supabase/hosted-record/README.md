# Hosted migration records

These files are a copy of rows that are already in the hosted CedarGrowth
project `gncuknpulgzqnpxtxtry`, table `supabase_migrations.schema_migrations`.
They are not in `supabase/migrations`. Nothing in this folder is applied by
`supabase db push` or by the scripts in this repo. Do not run them again.

Read on 2026-12-12 with a read-only `select` against `schema_migrations`.
No statement here was executed.

## Rows copied into this folder

| version | name | file |
| --- | --- | --- |
| 20261109233139 | crm_dedupe_accounts_20261109 | `20261109233139_crm_dedupe_accounts_20261109.sql` |
| 20261110000946 | crm_remove_test_only_agent_account | `20261110000946_crm_remove_test_only_agent_account.sql` |

Each file is the hosted `statements` text plus a record-only header. The dedupe
removed duplicate accounts by normalized `license_ref` after counting 913
duplicate rows and checking they had no other records attached. The second
removed one row whose license was `TEST-ONLY-AGENT-0001` and whose name was
`TEST ONLY CODEX intake check`.

## `0001` practice_foundation is not 0100-0109

Hosted history has one row, version `0001`, name `practice_foundation`, with
22 statements. That SQL is the earlier Prompt 09 foundation: singular tables
`practice_person`, `practice_document`, `practice_document_version`,
`practice_acknowledgment`, `practice_assignment`, and `practice_audit`. It does
not mention `practice_persons` or the `practice_*_current_*` views.

Repo files `0100` through `0109` are not rows in `schema_migrations`. The
plural Practice tables and the five current-state views are present on the
host. `docs/practice-09e-provisioning.md` records that `0100` through `0109`
were applied on 2026-08-11 through the Management API, and that the six empty
singular tables from the earlier `0001` apply were dropped first. The `0001`
history row was left in place. It is not a squash of `0100` through `0109`.

## 0110 and 0111

`0110_kelvin_intake_receipts.sql` and `0111_kelvin_intake_receipt_contract_v2.sql`
are not rows in `schema_migrations`. The only kelvin receipt history row is
version `20261109001939`, name `kelvin_intake_receipt_contract_v3`, which
matches repo file `0112`. On the host, `public.kelvin_intake_receipts` exists,
`kelvin_intake_receipt_contract_v3()` exists, and
`kelvin_intake_receipt_contract()` and `kelvin_intake_receipt_contract_v2()`
do not. `0112` says it is the whole apply path when the receipt table is
absent, and that it does not bulk-apply `0110` or `0111`.
