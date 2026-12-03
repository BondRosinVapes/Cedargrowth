// LOCAL ONLY. Writes a SQL file that stages and publishes the source files
// against a throwaway local database (see sales-seed-local-dryrun.sh), so the
// parser and the 0150 publish path can be proven on real file shapes. Accounts
// are synthetic: one "TEST ONLY" account per target-list license, nothing
// else. Never point this at a hosted database. The SQL file holds personal data
// from the contacts file and is deleted by the shell wrapper.

import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { parseSeedFile, type SeedKind } from '../src/lib/sales/seedParsers.ts';

const dir = process.argv[2];
const out = process.argv[3];
if (!dir || !out) throw new Error('usage: sales-seed-local-dryrun.ts <dir> <out.sql>');
const files: [SeedKind, string][] = [
  ['target_list', '19b07cdfe954df7d657f47df342a5fbafc51ca91528ea950bab565cec3f38d74.json'],
  ['name_map', '16ab6927a2e61fcce205c8403af067c28eac3fd63af8db1d1fb2af7d822e25cb.json'],
  ['contacts', '98d62d542e9ec8b885a7391b517c00de851fcb844c8f778271f4f52a10d8a8ab.json'],
  ['activity_seed', '56154019b09a38a035fc8fe6c0ad65c09d1994d3df98d4a41550ff904e5510a9.json'],
  ['store_sales', 'eca9bef592149f1690abd34798b92f2362cb1df2fc9ab992cbba59a23cb8dfbb.json'],
];
const q = (s: string) => `$j$${s}$j$`;
let sql = '\\set ON_ERROR_STOP on\n';
const targets = JSON.parse(readFileSync(join(dir, files[0][1]), 'utf8')) as { id: string }[];
const licenses = Array.from(new Set(targets.map((t) => t.id).filter(Boolean)));
sql += `insert into public.crm_accounts (brand, display_name, status, created_by, updated_by, license_ref) select 'cedargrowth', 'TEST ONLY ' || l, 'prospect', 'dryrun@example.test', 'dryrun@example.test', l from jsonb_array_elements_text(${q(JSON.stringify(licenses))}::jsonb) l;\n`;
for (const [kind, name] of files) {
  const text = readFileSync(join(dir, name), 'utf8');
  const parsed = parseSeedFile(kind, JSON.parse(text));
  if ('error' in parsed) throw new Error(`${kind}: ${parsed.error}`);
  const sha = createHash('sha256').update(text).digest('hex');
  sql += `select public.crm_seed_stage('${kind}', 'nick-prototype-dryrun', 'unconfirmed', '${sha}', '${kind}.json', 'uploader@example.test', ${q(JSON.stringify({ dropped: parsed.dropped }))}::jsonb, ${q(JSON.stringify(parsed.rows))}::jsonb) as run_${kind} \\gset\n`;
}
sql += `select count(*) as metrics_visible_before from public.crm_store_metrics_latest();\n`;
for (const [kind] of files) {
  if (kind === 'store_sales') sql += `select public.crm_seed_confirm_provenance(:'run_store_sales', 'hoodie_share', 'confirmer@example.test');\n`;
  sql += `select '${kind}' as kind, public.crm_seed_publish(:'run_${kind}', 'approver@example.test') as counts;\n`;
}
sql += `select kind, reason, count(*) from public.crm_seed_review group by 1, 2 order by 1, 2;\n`;
sql += `select count(*) as accounts_total, count(*) filter (where display_name not like 'TEST ONLY %') as accounts_not_synthetic from public.crm_accounts;\n`;
sql += `select wave, priority, priority_source, count(*) from public.crm_accounts group by 1, 2, 3 order by 1, 2, 3;\n`;
sql += `select count(*) as contacts_linked from public.crm_contacts;\n`;
sql += `select count(*) as metrics_visible_after from public.crm_store_metrics_latest();\n`;
sql += `select count(*) as staged_rows_left from public.crm_seed_rows;\n`;
writeFileSync(out, sql, { mode: 0o600 });
console.log(`wrote ${licenses.length} synthetic accounts and ${files.length} staged files`);
