import { getCrmStore } from '@/lib/crm/store';
import { handleAdminReports } from '@/lib/admin/reports';
import { runSales } from '@/lib/sales/route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Sales reporting (counts) for the Admin portal. Admins only.
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleAdminReports({ ...ctx, crm: getCrmStore() }));
}
