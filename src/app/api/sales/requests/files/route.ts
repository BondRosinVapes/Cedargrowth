import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { NO_ACCESS } from '@/lib/portals/access';
import { denyIfMustChange } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import type { SalesCtx } from '@/lib/sales/handlers';
import type { SalesStore } from '@/lib/sales/store';
import { handleRequestFileDownload, handleRequestFileUpload } from '@/lib/sales/requestFiles';
import { requestFileStore } from '@/lib/sales/requestFileStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

async function context(request: Request): Promise<{ ctx: SalesCtx; denied: ReturnType<typeof denyIfMustChange> }> {
  const enabled = isPortalsEnabled();
  const session = enabled ? await resolvePortalSession() : null;
  return {
    denied: denyIfMustChange(session),
    ctx: {
      enabled,
      access: session?.access ?? NO_ACCESS,
      identity: session?.identity ?? { email: null, userId: null },
      request,
      signedIn: session?.signedIn ?? false,
      today: '',
      store: {} as SalesStore,
    },
  };
}

export async function POST(request: Request) {
  const { ctx, denied } = await context(request);
  if (denied) return NextResponse.json(denied.body, { status: denied.status, headers });
  const result = await handleRequestFileUpload(ctx, requestFileStore());
  return NextResponse.json(result.body, { status: result.status, headers });
}

// Download is always an attachment, never shown inline, so a dropped file
// cannot run as a page on this site.
export async function GET(request: Request) {
  const { ctx, denied } = await context(request);
  if (denied) return NextResponse.json(denied.body, { status: denied.status, headers });
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const result = await handleRequestFileDownload(ctx, requestFileStore(), id);
  if (!result.file) return NextResponse.json(result.body ?? { ok: false }, { status: result.status, headers });
  const ascii = result.file.name.replace(/[^\x20-\x7e]/g, '_');
  return new NextResponse(new Uint8Array(result.file.data), {
    status: 200,
    headers: {
      ...headers,
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(result.file.name)}`,
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}
