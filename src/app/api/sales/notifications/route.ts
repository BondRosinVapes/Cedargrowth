import { handleNotifications } from '@/lib/sales/notifications';
import { runSales } from '@/lib/sales/route';
import { getSignoffStore } from '@/lib/sales/signoffStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  return runSales(request, (ctx) => handleNotifications({ ...ctx, signoff: getSignoffStore() }, 'GET'));
}

export async function POST(request: Request) {
  return runSales(request, (ctx) => handleNotifications({ ...ctx, signoff: getSignoffStore() }, 'POST'));
}
