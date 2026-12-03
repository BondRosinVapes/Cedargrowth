import { handleAdminOverview } from '@/lib/admin/overview';
import { supabaseMarketStateReader } from '@/lib/crm/marketState';
import { getCrmStore } from '@/lib/crm/store';
import { runSales } from '@/lib/sales/route';
import { getSupabaseServerClient } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Admin bento dashboard counts. Admins only (404 for everyone else).
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleAdminOverview({ ...ctx, crm: getCrmStore(), marketState: supabaseMarketStateReader(getSupabaseServerClient()) }));
}
