// KELVIN genomics aggregate and the baseline security headers. No database,
// no network, no secrets. Run from npm run test:admin.

import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { kelvinGenomicsBody } from '../src/lib/admin/kelvinGenomics.ts';
import { GenomicsCounts } from '../src/app/admin/kelvin/wings/GenomicsWing.tsx';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    console.error('FAIL:', message);
  } else {
    console.log('ok:', message);
  }
}

const SECRET_SUBJECT = 'SUBJ-TEST-0001';
const SECRET_KIT = 'KIT-TEST-77';
const SECRET_RESULT = 'rs123 AA genotype';
const rows = [
  { id: SECRET_KIT, subject: SECRET_SUBJECT, status: 'Ordered', consent: 'Granted', lab: 'Lab X', ordered: '2026-11-01', result: 'Sealed', delivery: 'Delivered', genotype: SECRET_RESULT },
  { id: 'KIT-TEST-78', subject: 'SUBJ-TEST-0002', status: 'Ordered', consent: 'Pending', result: 'Pending' },
  { id: 'KIT-TEST-79', subject: 'SUBJ-TEST-0003', status: 'At lab', result: SECRET_RESULT },
  { id: 'KIT-TEST-80', subject: 'SUBJ-TEST-0004', status: 'SUBJ-TEST-0004 note: rs123 AA', result: 'Sealed' },
  { status: null, subject: 'SUBJ-TEST-0005', result: SECRET_RESULT },
];

const body = kelvinGenomicsBody(rows);
const json = JSON.stringify(body);
check(body.total === 5 && JSON.stringify(body.byStatus) === JSON.stringify([
  { status: 'Ordered', count: 2 },
  { status: 'Other', count: 2 },
  { status: 'At lab', count: 1 },
]), 'the KELVIN reply is counts by status, and a status that is not a status word is Other');
check(!json.includes(SECRET_SUBJECT) && !json.includes(SECRET_KIT) && !json.includes(SECRET_RESULT) && !/consent|subject|delivery|genotype|"id"|"result"|Sealed|Pending|Lab X/i.test(json), 'no kit, subject, consent, lab, date, delivery, or result value is in the reply');
const keys = new Set<string>();
const walk = (value: unknown) => {
  if (Array.isArray(value)) {
    for (const child of value) walk(child);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      walk(child);
    }
  }
};
walk(body);
check([...keys].every((key) => ['total', 'byStatus', 'status', 'count'].includes(key)), 'the reply keys are only total and byStatus (status, count)');
check(kelvinGenomicsBody([]).total === 0 && kelvinGenomicsBody([]).byStatus.length === 0, 'an empty read is zero counts');

const markup = renderToStaticMarkup(createElement(GenomicsCounts, body));
check(markup.includes('Ordered') && markup.includes('At lab') && markup.includes('Other') && markup.includes('>05<'), 'the wing renders the status counts');
check(!markup.includes(SECRET_SUBJECT) && !markup.includes(SECRET_KIT) && !markup.includes('Sealed') && !markup.includes('Granted') && !markup.includes('Mark shipped'), 'the wing does not render a kit, subject, consent, result, or ship action');

const route = readFileSync(new URL('../src/app/api/admin/kelvin/genomics/route.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const wing = readFileSync(new URL('../src/app/admin/kelvin/wings/GenomicsWing.tsx', import.meta.url), 'utf8');
check(route.includes('select(GENOMICS_COLUMNS)') && !/select\([^)]*(subject|consent|result|\*)/.test(route), 'the KELVIN route selects the status column only');
check(!wing.includes('/genomics/ship') && !wing.includes('x.subject') && !wing.includes('KitDetail'), 'the wing does not list kits or call the ship route');

const config = await import('../next.config.mjs');
const headerGroups = await config.default.headers();
const all = headerGroups.filter((group: { source: string }) => group.source === '/' || group.source === '/:path*');
check(all.length === 2, 'baseline headers cover / and nested paths');
for (const group of all) {
  const headers = Object.fromEntries(group.headers.map((header: { key: string; value: string }) => [header.key.toLowerCase(), header.value]));
  const csp = headers['content-security-policy'] ?? '';
  check(headers['x-content-type-options'] === 'nosniff', `${group.source} sends nosniff`);
  check(headers['referrer-policy'] === 'strict-origin-when-cross-origin', `${group.source} sends the referrer policy`);
  check(typeof headers['permissions-policy'] === 'string' && headers['permissions-policy'].includes('camera=()') && headers['permissions-policy'].includes('geolocation=()'), `${group.source} sends a restrictive permissions policy`);
  check(!('access-control-allow-origin' in headers), `${group.source} does not send a CORS allow-origin`);
  check(csp.includes("default-src 'self'") && csp.includes('https://gncuknpulgzqnpxtxtry.supabase.co') && csp.includes('wss://gncuknpulgzqnpxtxtry.supabase.co') && csp.includes("font-src 'self'") && csp.includes('https://www.bondvapes.com') && csp.includes("'unsafe-inline'"), `${group.source} CSP allows the app, Supabase, same-origin fonts, and the Bond form`);
  check(!csp.includes('frame-ancestors'), `${group.source} leaves framing to the portal routes`);
}
const prodCsp = config.contentSecurityPolicy('production');
const devCsp = config.contentSecurityPolicy('development');
check(!prodCsp.includes('unsafe-eval') && devCsp.includes('unsafe-eval') && prodCsp.includes('upgrade-insecure-requests') && !devCsp.includes('upgrade-insecure-requests'), 'production CSP drops unsafe-eval and upgrades insecure requests; dev keeps eval for webpack');

for (const source of ['/sales', '/sales/:path*', '/admin', '/admin/:path*', '/purchasing', '/purchasing/:path*', '/marketing', '/marketing/:path*']) {
  const group = headerGroups.find((item: { source: string }) => item.source === source);
  const headers = Object.fromEntries((group?.headers ?? []).map((header: { key: string; value: string }) => [header.key.toLowerCase(), header.value]));
  check(headers['x-frame-options'] === 'DENY' && headers['content-security-policy'] === "frame-ancestors 'none'", `${source} refuses to be framed`);
}

if (failed > 0) {
  console.error(`\n${failed} KELVIN genomics / header self-test(s) failed.`);
  process.exit(1);
}
console.log('\nAll KELVIN genomics and header self-tests passed.');
