// Answer-engine ingest, figures, and empty states.
// Run: node --experimental-strip-types --import ./scripts/crm-ts-loader.mjs scripts/aeo-selftest.ts
// No database and no network. The secret below is a test value, not a credential.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { signIntake } from '../src/lib/crm/intake.ts';
import { AEO_MAX_BYTES, AEO_HOUR_LIMIT, handleAeoIngest, type AeoStore } from '../src/lib/admin/aeo/ingest.ts';
import { ENGINE_IDS, MANUAL_ONLY } from '../src/lib/admin/aeo/catalog.ts';
import {
  CAPTION_EMPTY,
  CAPTION_UNMEASURED,
  SOURCE_UNREAD,
  aeoSpan,
  analyticsHref,
  axisTicks,
  buildAeoModel,
  daysEnding,
  filterRuns,
  formatRunAt,
  parseAnalyticsQuery,
  unreadAeoModel,
  withEngine,
} from '../src/lib/admin/aeo/analytics.ts';
import { weeklyRollup } from '../src/lib/admin/aeo/summary.ts';
import { adminPageStatus } from '../src/lib/portals/adminOnly.ts';
import { isPortalPath } from '../src/lib/portals/model.ts';
import type { AeoBundle, RunRow } from '../src/lib/admin/aeo/types.ts';
import { KpiStrip } from '../src/components/admin/aeo/kpi-strip.tsx';
import { EngineGrid } from '../src/components/admin/aeo/engine-grid.tsx';
import { MentionChart } from '../src/components/admin/aeo/mention-chart.tsx';
import { ShareChart } from '../src/components/admin/aeo/share-chart.tsx';
import { CitationChart } from '../src/components/admin/aeo/citation-chart.tsx';
import { Heatmap } from '../src/components/admin/aeo/heatmap.tsx';
import { SeoBoard } from '../src/components/admin/aeo/seo-board.tsx';
import { GET, HEAD, PUT, PATCH, DELETE, OPTIONS } from '../src/app/api/admin/aeo/ingest/route.ts';

let failed = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log(`ok: ${msg}`);
  else {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  }
}

const root = join(import.meta.dirname, '..');
const src = (path: string) => readFileSync(join(root, path), 'utf8');
const SECRET = 'test-secret';
const ENV = { CG_AEO_INGEST_SECRET: SECRET };
const NOW = Date.parse('2026-12-13T15:00:00.000Z');
const KEY = '11111111-1111-4111-8111-111111111111';

function memoryStore() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  let calls = 0;
  const store: AeoStore = {
    async upsert(table, rows) {
      calls += 1;
      const map = tables.get(table) ?? new Map<string, Record<string, unknown>>();
      tables.set(table, map);
      for (const row of rows) {
        const id = String(row.id ?? row.engine ?? row.domain ?? row.url ?? row.article_id ?? calls);
        const key = table === 'cg_aeo_ai_runs' ? `${row.engine}|${row.prompt_id}|${row.run_at}` : table === 'cg_aeo_prompts' ? String(row.id) : `${id}|${calls}`;
        map.set(key, row);
      }
      return 'ok';
    },
  };
  return { store, calls: () => calls, size: (table: string) => tables.get(table)?.size ?? 0 };
}

function signed(body: string, options?: { stamp?: string; signature?: string; key?: string; url?: string }) {
  const stamp = options?.stamp ?? String(Math.floor(NOW / 1000));
  const signature = options?.signature ?? signIntake(SECRET, stamp, body);
  return new Request(options?.url ?? 'https://cedargrowth.test/api/admin/aeo/ingest', {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      'x-cg-timestamp': stamp,
      'x-cg-signature': signature,
      'idempotency-key': options?.key ?? KEY,
    },
  });
}

const promptBody = JSON.stringify({
  table: 'cg_aeo_prompts',
  rows: [{ id: 'p1', prompt: 'How do licensed New York growers describe their process?', category: 'explainer', intent: 'research', added_by: 'selftest' }],
});

const seen = new Set<string>();
const hits: number[] = [];
const goodStore = memoryStore();
const good = await handleAeoIngest(signed(promptBody), { nowMs: NOW, env: ENV, store: goodStore.store, seenKeys: seen, rateHits: hits });
check(good.status === 200 && good.body.ok === true && good.body.count === 1 && goodStore.size('cg_aeo_prompts') === 1, 'good signature stores one row');
check(!JSON.stringify(good.body).includes(SECRET), 'good response does not include the secret');

const badStore = memoryStore();
const bad = await handleAeoIngest(signed(promptBody, { signature: '0'.repeat(64), key: '22222222-2222-4222-8222-222222222222' }), { nowMs: NOW, env: ENV, store: badStore.store, seenKeys: new Set(), rateHits: [] });
check(bad.status === 401 && bad.body.ok === false && badStore.calls() === 0, 'bad signature is rejected and stores nothing');

const staleStamp = String(Math.floor(NOW / 1000) - 301);
const stale = await handleAeoIngest(signed(promptBody, { stamp: staleStamp, signature: signIntake(SECRET, staleStamp, promptBody), key: '33333333-3333-4333-8333-333333333333' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(stale.status === 401 && stale.body.ok === false, 'stale timestamp is rejected');

const replayStore = memoryStore();
const replaySeen = new Set<string>();
const replayKey = '44444444-4444-4444-8444-444444444444';
const first = await handleAeoIngest(signed(promptBody, { key: replayKey }), { nowMs: NOW, env: ENV, store: replayStore.store, seenKeys: replaySeen, rateHits: [] });
const second = await handleAeoIngest(signed(promptBody, { key: replayKey }), { nowMs: NOW, env: ENV, store: replayStore.store, seenKeys: replaySeen, rateHits: [] });
check(first.status === 200 && second.status === 409 && replayStore.calls() === 1, 'replayed idempotency key does not write again');

const againKey = '55555555-5555-4555-8555-555555555555';
const againStore = memoryStore();
await handleAeoIngest(signed(promptBody, { key: replayKey }), { nowMs: NOW, env: ENV, store: againStore.store, seenKeys: new Set(), rateHits: [] });
const again = await handleAeoIngest(signed(promptBody, { key: againKey }), { nowMs: NOW, env: ENV, store: againStore.store, seenKeys: new Set(), rateHits: [] });
check(again.status === 200 && again.body.count === 1 && againStore.size('cg_aeo_prompts') === 1, 'a new key upserts the same prompt without a second row');

const huge = 'x'.repeat(AEO_MAX_BYTES + 1);
const over = await handleAeoIngest(signed(huge, { key: '66666666-6666-4666-8666-666666666666' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(over.status === 413 && over.body.ok === false && !('fields' in over.body && JSON.stringify(over.body).includes(huge.slice(0, 20))), 'oversize body is rejected');

const planted = 'PLANTED-VALUE-SHOULD-NOT-LEAK';
const badRow = JSON.stringify({
  table: 'cg_aeo_ai_runs',
  rows: [{
    engine: 'chatgpt',
    model: planted,
    prompt_id: 'p1',
    run_at: '2026-12-12T15:00:00Z',
    response_state: 'refused',
    mentioned: true,
    sentiment: 'not_applicable',
    source: 'api',
    answer_excerpt: planted,
  }],
});
const fields = await handleAeoIngest(signed(badRow, { key: '77777777-7777-4777-8777-777777777777' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
const fieldBody = JSON.stringify(fields.body);
check(fields.status === 400 && fields.body.ok === false && fields.body.fields?.includes('mentioned') && !fieldBody.includes(planted), 'field-named error names mentioned and does not echo the row');

const manual = JSON.stringify({
  table: 'cg_aeo_ai_runs',
  rows: [{ engine: 'google_ai_overviews', model: 'hand', prompt_id: 'p1', run_at: '2026-12-12T15:00:00Z', response_state: 'answered', mentioned: true, sentiment: 'neutral', source: 'api' }],
});
const manualRes = await handleAeoIngest(signed(manual, { key: '88888888-8888-4888-8888-888888888888' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(manualRes.status === 400 && manualRes.body.fields?.includes('source'), 'manual-only engine with source api is a field error');

const bondName = JSON.stringify({
  table: 'cg_aeo_citation_domains',
  rows: [{ domain: 'ny.gov', period: '2026-W50', engine: 'all', citations: 1, prompts_cited_for: 1, mentions_bond: true, domain_type: 'regulator' }],
});
const renamed = await handleAeoIngest(signed(bondName, { key: '99999999-9999-4999-8999-999999999999' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(renamed.status === 400 && renamed.body.fields?.includes('mentions_bond') && !JSON.stringify(renamed.body).includes('ny.gov'), 'a renamed column is a field name, not a stored value');

const dup = JSON.stringify({
  table: 'cg_aeo_prompts',
  rows: [
    { id: 'p1', prompt: 'First', category: 'brand', intent: 'buyer', added_by: 'selftest' },
    { id: 'p1', prompt: 'Second', category: 'brand', intent: 'buyer', added_by: 'selftest' },
  ],
});
const dupRes = await handleAeoIngest(signed(dup, { key: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(dupRes.status === 400 && dupRes.body.fields?.includes('id'), 'duplicate natural key inside one request is rejected');

const unset = await handleAeoIngest(signed(promptBody), { nowMs: NOW, env: {}, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(unset.status === 404, 'unset secret returns 404');

const queried = await handleAeoIngest(signed(promptBody, { url: 'https://cedargrowth.test/api/admin/aeo/ingest?x=1' }), { nowMs: NOW, env: ENV, store: memoryStore().store, seenKeys: new Set(), rateHits: [] });
check(queried.status === 404, 'a query string returns 404');

const limitedHits = Array.from({ length: AEO_HOUR_LIMIT }, () => NOW);
const limitedStore = memoryStore();
const limited = await handleAeoIngest(signed(promptBody, { key: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }), { nowMs: NOW, env: ENV, store: limitedStore.store, seenKeys: new Set(), rateHits: limitedHits });
check(limited.status === 429 && limited.retryAfter && limited.retryAfter > 0 && limitedStore.calls() === 0, 'hourly limit returns 429');

for (const respond of [GET, HEAD, PUT, PATCH, DELETE, OPTIONS]) {
  const response = respond();
  check(response.status === 404, `${respond.name} returns 404`);
}

const migration = src('supabase/migrations/0168_aeo_tables.sql');
const engineList = migration.match(/constraint cg_aeo_ai_runs_engine check \(engine in \(([^)]+)\)\)/);
const engines = (engineList?.[1] ?? '').split(',').map((part) => part.trim().replace(/'/g, ''));
check(engines.join() === ENGINE_IDS.join(), 'SQL engine check matches the catalog');
const manualList = migration.match(/constraint cg_aeo_ai_runs_manual_only check \(\s*engine not in \(([^)]+)\)/);
const manualEngines = (manualList?.[1] ?? '').split(',').map((part) => part.trim().replace(/'/g, ''));
check(manualEngines.join() === MANUAL_ONLY.join(), 'SQL manual-only list matches the catalog');
check(migration.includes('mentions_cedargrowth') && !migration.includes('mentions_bond') && !/brand text/.test(migration), 'citation column is mentions_cedargrowth and there is no brand column');
check(migration.includes('FILE ONLY') && migration.includes('Do not apply from CI'), 'migration header says file only, do not apply from CI');

const run = (partial: Partial<RunRow> & Pick<RunRow, 'engine' | 'runAt' | 'responseState' | 'mentioned'>): RunRow => ({
  promptId: 'p1',
  position: null,
  citedUrls: [],
  ...partial,
});
const bundle: AeoBundle = {
  prompts: [
    { id: 'p1', prompt: 'How do licensed New York growers describe their process?', active: true },
    { id: 'p2', prompt: 'Where can a retailer read a certificate of analysis?', active: true },
  ],
  runs: [
    run({ engine: 'chatgpt', runAt: '2026-12-12T15:00:00.000Z', responseState: 'answered', mentioned: true, position: 1, citedUrls: ['https://cedargrowth.com/a'] }),
    run({ engine: 'chatgpt', promptId: 'p1', runAt: '2026-12-11T15:00:00.000Z', responseState: 'answered', mentioned: false, position: 3, citedUrls: [] }),
    run({ engine: 'gemini', promptId: 'p2', runAt: '2026-12-12T15:00:00.000Z', responseState: 'refused', mentioned: null }),
    run({ engine: 'perplexity', runAt: '2026-12-03T15:00:00.000Z', responseState: 'hedged', mentioned: true, position: 2, citedUrls: ['https://news.test/y', 'https://shop.test/z'] }),
  ],
  citations: [],
};
const all = buildAeoModel(bundle, { range: 'all', engines: [], metric: 'mention' }, NOW);
const week = buildAeoModel(bundle, { range: 7, engines: [], metric: 'mention' }, NOW);
const byId = (model: typeof all, id: string) => model.kpis.find((card) => card.id === id);
check(byId(all, 'engines')?.value === '3' && byId(all, 'prompts')?.value === '2', 'all range counts engines and prompts');
check(byId(all, 'mention')?.value === '66.7%' && byId(all, 'citation')?.value === '66.7%', 'mention rate and citation share match the fixture');
check(byId(all, 'position')?.value === '2.0' && byId(all, 'last')?.value === '12 Dec 2026, 15:00 UTC', 'position and last run use one decimal and a UTC label');
check(all.kpis.every((card) => card.delta === null), 'range all has no period chip');
check(byId(week, 'engines')?.value === '2' && byId(week, 'mention')?.value === '50.0%' && byId(week, 'mention')?.delta === '-50.0 pp', '7 day window drops the older run and shows the rate change');
check(byId(week, 'last')?.delta === null && byId(week, 'position')?.delta === '0.0', 'last run has no chip and position shows the signed difference');
check(formatRunAt('2026-12-12T15:00:00.000Z') === '12 Dec 2026, 15:00 UTC', 'run time prints the zone');
check(all.share.map((row) => row.key).join() === 'chatgpt,perplexity' && all.citations.map((row) => row.label).sort().join() === 'cedargrowth.com,news.test,shop.test', 'share omits zero engines and citations use cited hosts');
check(all.heat.find((row) => row.id === 'p1')?.cells[0]?.text === '50.0%' && all.heat.find((row) => row.id === 'p2')?.cells[1]?.text === CAPTION_UNMEASURED, 'heatmap prints the rate and an unmeasured cell');
check(all.line.find((series) => series.id === 'chatgpt')?.points.map((point) => point.rate).join() === '0,1', 'line points sit on calendar days, including a measured zero');

const query = parseAnalyticsQuery({ range: '14', engines: 'chatgpt,nope,gemini', metric: 'citation' });
check(query.range === 'all' && query.engines.join() === 'chatgpt,gemini' && query.metric === 'citation', 'bad range and unknown engines fall back, citation metric is kept');
check(parseAnalyticsQuery({ engines: 'all', metric: 'nope' }).engines.length === 0 && parseAnalyticsQuery({ metric: 'nope' }).metric === 'mention', 'engines=all and a bad metric use the defaults');
check(analyticsHref('/admin/aeo/seo', { range: 30, engines: ['chatgpt'], metric: 'citation' }) === '/admin/aeo/seo?range=30&engines=chatgpt&metric=citation', 'switching pages keeps the other parameters');
check(analyticsHref('/admin/aeo', { range: 'all', engines: [], metric: 'mention' }) === '/admin/aeo', 'default parameters are omitted');
check(withEngine({ range: 'all', engines: [], metric: 'mention' }, 'claude').engines.join() === 'claude', 'choosing one engine leaves the all selection');
const seven = filterRuns(bundle.runs, { range: 7, engines: ['chatgpt'], metric: 'mention' }, NOW);
check(seven.length === 2 && seven.every((row) => row.engine === 'chatgpt'), 'engine filter drops other engines');
check(aeoSpan('kpi', 0, 6) === 'md:col-span-3 xl:col-span-4' && aeoSpan('kpi', 4, 5) === 'md:col-span-6 xl:col-span-6' && aeoSpan('kpi', 2, 5).includes('xl:col-span-4'), 'five and six KPI cards leave no hole');
check(aeoSpan('engine', 8, 10) === 'md:col-span-3 xl:col-span-6' && aeoSpan('engine', 7, 10) === 'md:col-span-3 xl:col-span-3' && aeoSpan('chart', 0, 4) === 'md:col-span-3 xl:col-span-6', 'ten engine cards and four charts fill the row');
check(axisTicks(daysEnding(NOW, 7)).length === 7 && axisTicks(daysEnding(NOW, 30)).length === 5, 'seven days label every day, longer ranges label five');

const rollup = weeklyRollup(bundle.runs).find((row) => row.engine === 'chatgpt' && row.week === '2026-12-07');
check(rollup?.runs === 2 && rollup.answered === 2 && rollup.mentionRate === 0.5 && rollup.refused === 0, 'weekly rollup counts the stored chatgpt runs');

const empty = buildAeoModel({ prompts: [], runs: [], citations: [] }, { range: 'all', engines: [], metric: 'mention' }, NOW);
const unread = unreadAeoModel(SOURCE_UNREAD, { range: 30, engines: [], metric: 'mention' }, NOW);
const markup = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(node);
const emptyMarkup = [
  markup(createElement(KpiStrip, { cards: empty.kpis })),
  markup(createElement(EngineGrid, { model: empty })),
  markup(createElement(MentionChart, { model: empty })),
  markup(createElement(ShareChart, { model: empty })),
  markup(createElement(CitationChart, { model: empty })),
  markup(createElement(Heatmap, { model: empty })),
  markup(createElement(SeoBoard, { ticks: empty.ticks })),
].join('\n');
check(emptyMarkup.includes('UNKNOWN') && emptyMarkup.includes(CAPTION_EMPTY) && emptyMarkup.includes(CAPTION_UNMEASURED), 'empty states use UNKNOWN with the honest captions');
check(!emptyMarkup.includes('66.7') && !emptyMarkup.includes('12.5') && !/\b42\b/.test(emptyMarkup), 'empty states do not invent a figure');
const unreadMarkup = markup(createElement(EngineGrid, { model: unread })) + markup(createElement(KpiStrip, { cards: unread.kpis })) + markup(createElement(MentionChart, { model: unread }));
check(unread.emptyCaption === SOURCE_UNREAD && unreadMarkup.includes('could not be read') && !unreadMarkup.includes(CAPTION_EMPTY), 'a failed read does not claim there are no runs');
const filled = markup(createElement(KpiStrip, { cards: all.kpis }));
check(filled.includes('66.7%') && filled.includes('12 Dec 2026, 15:00 UTC'), 'a real row renders the calculated figure');

const componentDir = join(root, 'src/components/admin/aeo');
const banned = /\b(sample|example|lorem|fixture|demo)\b/i;
for (const file of readdirSync(componentDir)) {
  const text = readFileSync(join(componentDir, file), 'utf8');
  check(!banned.test(text), `${file} does not ship a sample dataset`);
  check(!/#[0-9a-fA-F]{3,8}\b/.test(text) && !text.includes('\u2014') && !text.includes('\u2013'), `${file} has no raw hex or dash glyph`);
}
check(!src('src/components/admin/aeo/controls.tsx').toLowerCase().includes('csv'), 'csv export is not on the page');
check(!src('src/app/sitemap.ts').includes('/admin/aeo'), 'sitemap does not list the answer-engine pages');
check(src('src/app/admin/aeo/page.tsx').includes("requirePortal('admin')") && src('src/app/admin/aeo/seo/page.tsx').includes('index: false'), 'pages are admin gated and noindex');
check(isPortalPath('/admin/aeo') && isPortalPath('/admin/aeo/seo') && !isPortalPath('/admin/crm'), 'middleware treats the new pages as portal paths');
const nobody = { email: 'rep1@cedargrowthco.com', userId: null, portals: ['sales'] as const, roles: ['salesperson'] as const, isAdmin: false };
check(adminPageStatus(true, { ...nobody, portals: ['sales'], roles: ['salesperson'] }, true, '/admin/aeo') === 404 && adminPageStatus(true, { ...nobody, isAdmin: true, roles: ['admin'] }, true, '/admin/aeo/seo') === 200 && adminPageStatus(false, { ...nobody, isAdmin: true }, true, '/admin/aeo') === 404, 'signed-in non-admins get 404 on the answer-engine pages');

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('aeo selftest passed');
