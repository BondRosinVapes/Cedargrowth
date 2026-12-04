import { handleGenomicsTile, supabaseGenomicsReader } from '@/lib/admin/genomics';
import { runSales } from '@/lib/sales/route';
import { getSupabaseServerClient } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Admin only. Counts by kit status; nothing else is selected or returned.
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleGenomicsTile({ ...ctx, genomics: supabaseGenomicsReader(getSupabaseServerClient) }));
}
