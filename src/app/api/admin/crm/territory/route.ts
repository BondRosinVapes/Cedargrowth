import { runCrm } from '@/lib/crm/routeGate';
import { handleTerritory, handleTerritoryAssign } from '@/lib/crm/handlers';
import { supabaseMarketStateReader } from '@/lib/crm/marketState';
import { getSupabaseServerClient } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export function GET(request: Request) {
  return runCrm(request, (ctx) => handleTerritory({ ...ctx, marketState: supabaseMarketStateReader(getSupabaseServerClient()) }));
}

export function PUT(request: Request) {
  return runCrm(request, (ctx) => handleTerritoryAssign(ctx));
}
