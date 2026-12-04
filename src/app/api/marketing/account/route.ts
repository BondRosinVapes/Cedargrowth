import { getCrmStore } from '@/lib/crm/store';
import { handleAccount, handleWrite } from '@/lib/marketing/handlers';
import { getMarketingStore } from '@/lib/marketing/store';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET /api/marketing/account?id=<uuid>: one store, its contacts and marketing notes.
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleAccount({ ...ctx, crm: getCrmStore(), mkt: getMarketingStore() }));
}

// POST { action: 'add_contact' | 'add_note', accountId, ... }: the only two writes.
export async function POST(request: Request) {
  return runSales(request, (ctx) => handleWrite({ ...ctx, crm: getCrmStore(), mkt: getMarketingStore() }));
}
