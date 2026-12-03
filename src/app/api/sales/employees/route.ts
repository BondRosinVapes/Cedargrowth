import { handleEmployees, supabaseRosterSource } from '@/lib/admin/employees';
import { runSales } from '@/lib/sales/route';
import { getSupabaseServerClient } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Employees roster: name, email, role, portal access. Admins only.
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleEmployees({ ...ctx, roster: supabaseRosterSource(getSupabaseServerClient()) }));
}
