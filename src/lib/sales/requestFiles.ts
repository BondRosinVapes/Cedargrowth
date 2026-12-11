// Files dropped into a portal request (0163). Anyone can attach files to their
// own CRM Upgrade Request (Gary, Dec 10 2026); on Search Requests only Gary,
// Nick, Kevin and ops can. Admins can download them. Files are kept
// in the database so Claude's request runs can read them. No delete here.

import { canDropFiles, normalizeEmail } from '@/lib/portals/model';
import { chatGate, isResult, readJson, writeCheck, type SalesCtx, type SalesResult } from './handlers';

import { FILE_MAX_BYTES, FILES_PER_REQUEST } from './requestFileLimits';

export { FILE_MAX_BYTES, FILES_PER_REQUEST };
export const FILE_JSON_BYTES = 4_400_000;
export const FILE_TOO_BIG = 'That file is over 3 MB. Put it in Google Drive and paste the link in the details.';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type StoredFile = { id: string; requestId: string; name: string; mime: string | null; sizeBytes: number; uploadedByEmail: string; createdAt: string };

export type RequestFileStore = {
  requestOwner(requestId: string): Promise<{ state: 'ok'; email: string | null; kind?: 'search' | 'upgrade' | null } | { state: 'absent' | 'failed' }>;
  countFor(requestId: string): Promise<number | null>;
  insert(row: { requestId: string; name: string; mime: string | null; data: Buffer; email: string }): Promise<{ state: 'ok'; id: string } | { state: 'absent' | 'failed' }>;
  listFor?(requestIds: string[]): Promise<{ id: string; requestId: string; name: string; sizeBytes: number }[]>;
  read(id: string): Promise<{ state: 'ok'; file: StoredFile & { data: Buffer } } | { state: 'missing' | 'absent' | 'failed' }>;
};

// Keep the name readable but harmless in a download header.
export function cleanFileName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const base = value.split(/[\\/]/).pop() ?? '';
  const clean = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return clean && clean !== '.' && clean !== '..' ? clean : null;
}

function cleanMime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(v) && v.length <= 120 ? v : null;
}

function decodeBase64(value: unknown): Buffer | null {
  if (typeof value !== 'string' || !value) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const buf = Buffer.from(value, 'base64');
  return buf.length > 0 ? buf : null;
}

export async function handleRequestFileUpload(ctx: SalesCtx, store: RequestFileStore): Promise<SalesResult> {
  const gate = chatGate(ctx);
  if (gate) return gate;
  const email = normalizeEmail(ctx.access.email ?? ctx.identity.email);
  if (!email) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request, FILE_JSON_BYTES);
  if (isResult(body)) return body.status === 413 ? { status: 413, body: { ok: false, reason: FILE_TOO_BIG } } : body;
  const requestId = typeof body.requestId === 'string' && UUID.test(body.requestId) ? body.requestId : null;
  if (!requestId) return { status: 400, body: { ok: false, reason: 'Request not found.' } };
  const name = cleanFileName(body.name);
  if (!name) return { status: 400, body: { ok: false, reason: 'That file has no usable name.' } };
  const data = decodeBase64(body.data);
  if (!data) return { status: 400, body: { ok: false, reason: 'That file is empty or could not be read.' } };
  if (data.length > FILE_MAX_BYTES) return { status: 413, body: { ok: false, reason: FILE_TOO_BIG } };
  const owner = await store.requestOwner(requestId);
  if (owner.state !== 'ok') return { status: 503, body: { ok: false, reason: "Couldn't attach the file, try again." } };
  if (normalizeEmail(owner.email) !== email) return { status: 404, body: { ok: false, reason: 'Request not found.' } };
  if (owner.kind !== 'upgrade' && !canDropFiles(email)) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  const count = await store.countFor(requestId);
  if (count === null) return { status: 503, body: { ok: false, reason: "Couldn't attach the file, try again." } };
  if (count >= FILES_PER_REQUEST) return { status: 400, body: { ok: false, reason: `Up to ${FILES_PER_REQUEST} files per request.` } };
  const saved = await store.insert({ requestId, name, mime: cleanMime(body.type), data, email });
  if (saved.state !== 'ok') return { status: 503, body: { ok: false, reason: "Couldn't attach the file, try again." } };
  return { status: 201, body: { ok: true, fileId: saved.id, name } };
}

// Admins download any attachment; the person who filed the request can
// download their own.
export async function handleRequestFileDownload(ctx: SalesCtx, store: RequestFileStore, id: string): Promise<{ status: number; file?: StoredFile & { data: Buffer }; body?: Record<string, unknown> }> {
  const gate = chatGate(ctx);
  if (gate) return gate;
  if (!UUID.test(id)) return { status: 404, body: { ok: false, reason: 'File not found.' } };
  const email = normalizeEmail(ctx.access.email ?? ctx.identity.email);
  if (!email) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  const res = await store.read(id);
  if (res.state !== 'ok') return { status: res.state === 'missing' ? 404 : 503, body: { ok: false, reason: 'File not found.' } };
  if (!ctx.access.isAdmin && normalizeEmail(res.file.uploadedByEmail) !== email) return { status: 404, body: { ok: false, reason: 'File not found.' } };
  return { status: 200, file: res.file };
}
