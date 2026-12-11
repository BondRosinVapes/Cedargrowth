import { handlePortalRead, handlePortalWrite } from '@/lib/sales/portalHandlers';
import { runSales } from '@/lib/sales/route';
import { portalForRequest } from '@/lib/sales/portalWiring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  return runSales(request, (ctx) => handlePortalRead({ ...ctx, ...portalForRequest() }));
}

export async function POST(request: Request) {
  return runSales(request, (ctx) => handlePortalWrite({ ...ctx, ...portalForRequest() }));
}
