import { NextResponse } from 'next/server';
import { handleAeoIngest } from '@/lib/admin/aeo/ingest';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

function notFound() {
  return new NextResponse('Not found', {
    status: 404,
    headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' },
  });
}

export function GET() { return notFound(); }
export function HEAD() { return notFound(); }
export function PUT() { return notFound(); }
export function PATCH() { return notFound(); }
export function DELETE() { return notFound(); }
export function OPTIONS() { return notFound(); }

export async function POST(request: Request) {
  const result = await handleAeoIngest(request);
  if (result.status === 404) return notFound();
  const responseHeaders = result.retryAfter ? { ...headers, 'retry-after': String(result.retryAfter) } : headers;
  return NextResponse.json(result.body, { status: result.status, headers: responseHeaders });
}
