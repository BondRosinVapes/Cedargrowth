// Request box file drop (0163): who can upload, own requests only, size and
// count limits, safe names, and who can download.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolvePortalAccess, NO_ACCESS, type PortalAccess } from '../src/lib/portals/access.ts';
import { FILE_DROP_EMAILS, REQUEST_TAB_EMAILS, canDropFiles } from '../src/lib/portals/model.ts';
import { FILE_MAX_BYTES, FILES_PER_REQUEST, FILE_TOO_BIG, cleanFileName, handleRequestFileDownload, handleRequestFileUpload, type RequestFileStore, type StoredFile } from '../src/lib/sales/requestFiles.ts';
import type { SalesCtx } from '../src/lib/sales/handlers.ts';
import type { SalesStore } from '../src/lib/sales/store.ts';

let failed = 0;
function check(ok: boolean, label: string) {
  if (ok) console.log(`ok: ${label}`);
  else {
    failed += 1;
    console.error(`FAIL: ${label}`);
  }
}

const ORIGIN = 'https://cedargrowth.vercel.app';
const REQ = '22222222-2222-4222-8222-222222222222';
const src = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

function accessFor(email: string): PortalAccess {
  return resolvePortalAccess({ email, emailConfirmed: true, userId: `u-${email}`, memberships: [] });
}

function ctx(access: PortalAccess, body: unknown, signedIn = true): SalesCtx {
  return {
    enabled: true,
    access,
    identity: { email: access.email, userId: access.userId },
    signedIn,
    today: '2026-12-10',
    store: {} as SalesStore,
    request: new Request(`${ORIGIN}/api/sales/requests/files`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1', origin: ORIGIN },
      body: JSON.stringify(body),
    }),
  };
}

function memoryStore(owner: string, existing = 0, kind: 'search' | 'upgrade' = 'search') {
  const files: (StoredFile & { data: Buffer })[] = [];
  const store: RequestFileStore = {
    requestOwner: async (id) => ({ state: 'ok', email: id === REQ ? owner : null, kind }),
    countFor: async () => existing + files.length,
    insert: async (row) => {
      const id = `33333333-3333-4333-8333-33333333333${files.length}`;
      files.push({ id, requestId: row.requestId, name: row.name, mime: row.mime, sizeBytes: row.data.length, uploadedByEmail: row.email, createdAt: '2026-12-10T00:00:00Z', data: row.data });
      return { state: 'ok', id };
    },
    read: async (id) => {
      const file = files.find((f) => f.id === id);
      return file ? { state: 'ok', file } : { state: 'missing' };
    },
  };
  return { store, files };
}

const b64 = (text: string) => Buffer.from(text).toString('base64');

check(JSON.stringify([...FILE_DROP_EMAILS].sort()) === JSON.stringify(['gary@cedargrowthco.com', 'kevin@cedargrowthco.com', 'nick@cedargrowthco.com', 'ops@cedargrowthco.com']), 'file drop is Gary, Nick, Kevin and ops only');
check(FILE_DROP_EMAILS.every((e) => REQUEST_TAB_EMAILS.includes(e)), 'everyone who can drop files can already file requests');
check(!canDropFiles('thomas@cedargrowthco.com') && !canDropFiles('ben@cedargrowthco.com') && !canDropFiles('rep1@cedargrowthco.com') && canDropFiles('OPS@cedargrowthco.com'), 'Thomas, Ben and reps cannot drop files; case does not matter');

{
  const { store, files } = memoryStore('nick@cedargrowthco.com');
  const ok = await handleRequestFileUpload(ctx(accessFor('nick@cedargrowthco.com'), { requestId: REQ, name: 'plan.md', type: 'text/markdown', data: b64('# Plan') }), store);
  check(ok.status === 201 && files.length === 1 && files[0].data.toString() === '# Plan' && files[0].mime === 'text/markdown', 'Nick attaches a file to his own request');
  const other = await handleRequestFileUpload(ctx(accessFor('kevin@cedargrowthco.com'), { requestId: REQ, name: 'x.txt', data: b64('x') }), store);
  check(other.status === 404 && files.length === 1, "Kevin cannot attach to Nick's request");
  const thomas = await handleRequestFileUpload(ctx(accessFor('thomas@cedargrowthco.com'), { requestId: REQ, name: 'x.txt', data: b64('x') }), store);
  const rep = await handleRequestFileUpload(ctx(accessFor('rep1@cedargrowthco.com'), { requestId: REQ, name: 'x.txt', data: b64('x') }), store);
  const anon = await handleRequestFileUpload(ctx(NO_ACCESS, { requestId: REQ, name: 'x.txt', data: b64('x') }, false), store);
  check(thomas.status === 404 && rep.status >= 400 && anon.status >= 400 && files.length === 1, 'Thomas, a rep and a signed-out visitor cannot upload');
  const big = await handleRequestFileUpload(ctx(accessFor('nick@cedargrowthco.com'), { requestId: REQ, name: 'big.bin', data: Buffer.alloc(FILE_MAX_BYTES + 1).toString('base64') }), store);
  check(big.status === 413 && big.body.reason === FILE_TOO_BIG, 'a file over 3 MB is refused with the Drive tip');
  const empty = await handleRequestFileUpload(ctx(accessFor('nick@cedargrowthco.com'), { requestId: REQ, name: 'e.txt', data: '' }), store);
  const junk = await handleRequestFileUpload(ctx(accessFor('nick@cedargrowthco.com'), { requestId: REQ, name: 'j.txt', data: 'not base64!!' }), store);
  const badId = await handleRequestFileUpload(ctx(accessFor('nick@cedargrowthco.com'), { requestId: 'nope', name: 'x.txt', data: b64('x') }), store);
  check(empty.status === 400 && junk.status === 400 && badId.status === 400, 'empty, unreadable and unknown-request uploads are refused');

  const mine = await handleRequestFileDownload({ ...ctx(accessFor('nick@cedargrowthco.com'), {}) }, store, files[0].id);
  const admin = await handleRequestFileDownload({ ...ctx(accessFor('gary@cedargrowthco.com'), {}) }, store, files[0].id);
  const kevinOwn = await handleRequestFileDownload({ ...ctx(accessFor('kevin@cedargrowthco.com'), {}) }, store, files[0].id);
  const repDl = await handleRequestFileDownload({ ...ctx(accessFor('rep1@cedargrowthco.com'), {}) }, store, files[0].id);
  check(mine.status === 200 && admin.status === 200 && kevinOwn.status === 200 && (repDl.status === 403 || repDl.status === 404), 'the uploader and admins can download; a rep cannot');
}

// CRM Upgrade Requests: anyone signed in to a portal can attach to their own.
{
  const ben = accessFor('ben@cedargrowthco.com');
  const robyn = accessFor('robyn@cedargrowthco.com');
  const upgrade = memoryStore('ben@cedargrowthco.com', 0, 'upgrade');
  const ok = await handleRequestFileUpload(ctx(ben, { requestId: REQ, name: 'spec.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data: b64('word') }), upgrade.store);
  check(ok.status === 201 && upgrade.files.length === 1, 'Ben attaches a Word file to his own upgrade request');
  const pdf = await handleRequestFileUpload(ctx(ben, { requestId: REQ, name: 'flow.pdf', type: 'application/pdf', data: b64('%PDF') }), upgrade.store);
  check(pdf.status === 201 && upgrade.files.length === 2, 'Ben attaches a PDF to his own upgrade request');
  const notHers = await handleRequestFileUpload(ctx(robyn, { requestId: REQ, name: 'x.pdf', data: b64('x') }), upgrade.store);
  check(notHers.status === 404 && upgrade.files.length === 2, "Robyn cannot attach to Ben's upgrade request");
  const search = memoryStore('ben@cedargrowthco.com', 0, 'search');
  const onSearch = await handleRequestFileUpload(ctx(ben, { requestId: REQ, name: 'x.pdf', data: b64('x') }), search.store);
  check(onSearch.status === 403 && search.files.length === 0, 'search requests keep the file-drop list');
  const nobody = await handleRequestFileUpload(ctx(accessFor('stranger@example.com'), { requestId: REQ, name: 'x.pdf', data: b64('x') }), upgrade.store);
  check(nobody.status === 403, 'someone with no portal cannot upload');
}

{
  const { store } = memoryStore('gary@cedargrowthco.com', FILES_PER_REQUEST);
  const full = await handleRequestFileUpload(ctx(accessFor('gary@cedargrowthco.com'), { requestId: REQ, name: 'x.txt', data: b64('x') }), store);
  check(full.status === 400, `no more than ${FILES_PER_REQUEST} files per request`);
}

check(cleanFileName('../../etc/passwd') === 'passwd' && cleanFileName('C:\\x\\report "q4".xlsx') === 'report q4.xlsx' && cleanFileName('..') === null && cleanFileName('a\u0000b.txt') === 'ab.txt', 'file names are stripped of paths and unsafe characters');

const route = src('src/app/api/sales/requests/files/route.ts');
check(route.includes("'content-disposition': `attachment;") && route.includes("'application/octet-stream'") && route.includes('sandbox'), 'downloads are always attachments, never shown as a page');
const box = src('src/components/sales/HelpChat.tsx');
check(box.includes('<FileDrop id="help-upgrade-files"') && !box.includes('{canDrop ? <FileDrop id="help-upgrade-files"'), 'every upgrade request has the file box');
check(!box.includes('maxLength') && box.includes('canDropFiles(email)') && box.includes("from '@/lib/sales/requestFileLimits'"), 'the box has no maxLength, shows the drop only to the allowed people, and keeps server code out of the browser');

if (failed > 0) {
  console.error(`${failed} request file self-test(s) failed.`);
  process.exit(1);
}
console.log('All request file self-tests passed.');
