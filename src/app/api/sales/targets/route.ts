import { getCrmStore } from '@/lib/crm/store';
import { runSales } from '@/lib/sales/route';
import { handleTargets } from '@/lib/sales/targets';
import { getTargetsStore } from '@/lib/sales/targetsStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Admins and the sales manager see every rep; a salesperson sees only their own.
export async function GET(request: Request) {
  return runSales(request, (ctx) => handleTargets({ ...ctx, crm: getCrmStore(), targets: getTargetsStore() }, 'GET'));
}

export async function POST(request: Request) {
  return runSales(request, (ctx) => handleTargets({ ...ctx, crm: getCrmStore(), targets: getTargetsStore() }, 'POST'));
}
