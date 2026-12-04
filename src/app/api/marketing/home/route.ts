import { getCrmStore } from '@/lib/crm/store';
import { handleHome } from '@/lib/marketing/handlers';
import { getMarketingStore } from '@/lib/marketing/store';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  return runSales(request, (ctx) => handleHome({ ...ctx, crm: getCrmStore(), mkt: getMarketingStore() }));
}
