import { getCrmStore } from '@/lib/crm/store';
import { handleMarketingPlanFile } from '@/lib/marketing/routes';
import { getMarketingStore } from '@/lib/marketing/store';
import { getPortalStore } from '@/lib/sales/portalStore';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 30;

// A drafted plan (Word, PDF, Excel, CSV or text) becomes a marketing day route.
export async function POST(request: Request) {
  return runSales(request, (ctx) => handleMarketingPlanFile({ ...ctx, crm: getCrmStore(), mkt: getMarketingStore(), portal: getPortalStore() }));
}
