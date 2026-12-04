import { handleMarket } from '@/lib/sales/handlers';
import { runSales } from '@/lib/sales/route';
import { getSignoffStore } from '@/lib/sales/signoffStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  return runSales(request, (ctx) => handleMarket({ ...ctx, signoff: getSignoffStore() }));
}
