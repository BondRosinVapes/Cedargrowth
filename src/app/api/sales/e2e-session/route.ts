import { NextResponse } from 'next/server';
import { E2E_COOKIE, e2eEnabled, type E2ERole } from '@/lib/sales/e2eWorld';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ROLES: readonly E2ERole[] = ['rep', 'admin', 'manager', 'purchasing', 'marketing'];

export async function POST(request: Request) {
  if (!e2eEnabled()) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404 });
  let body: { token?: unknown; role?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, reason: 'Request could not be read.' }, { status: 400 });
  }
  if (body.token !== process.env.SALES_E2E_TOKEN) return NextResponse.json({ ok: false, reason: 'Not found' }, { status: 404 });
  if (typeof body.role !== 'string' || !ROLES.includes(body.role as E2ERole)) return NextResponse.json({ ok: false, reason: 'Pick a role.' }, { status: 400 });
  const res = NextResponse.json({ ok: true, role: body.role });
  res.cookies.set(E2E_COOKIE, `${process.env.SALES_E2E_TOKEN}:${body.role}`, { httpOnly: true, sameSite: 'lax', path: '/', secure: false });
  return res;
}
