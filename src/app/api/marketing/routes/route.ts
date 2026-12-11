import { getCrmStore } from '@/lib/crm/store';
import { handleMarketingRouteEdit, handleMarketingRoutes } from '@/lib/marketing/routes';
import { getMarketingStore } from '@/lib/marketing/store';
import { getPortalStore } from '@/lib/sales/portalStore';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET: the signed-in person's marketing routes.
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleMarketingRoutes({ ...ctx, crm: getCrmStore(), mkt: getMarketingStore(), portal: getPortalStore() }));
}

// POST { routeId, op: visit | remove | move | finish | delete }: own routes only.
export async function POST(request: Request) {
  return runSales(request, (ctx) => handleMarketingRouteEdit({ ...ctx, crm: getCrmStore(), mkt: getMarketingStore(), portal: getPortalStore() }));
}
