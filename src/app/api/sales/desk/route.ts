import { getCrmStore } from '@/lib/crm/store';
import { handleDeskRead, handleDeskWrite } from '@/lib/sales/desk';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET /api/sales/desk?tab=pipeline|tasks|contacts|notes|batches|prospects
export async function GET(request: Request) {
  const tab = new URL(request.url).searchParams.get('tab');
  return runSales(request, (ctx) => handleDeskRead({ ...ctx, crm: getCrmStore() }, tab));
}

// POST /api/sales/desk { action: add_note | add_contact | add_task | complete_task | add_deal | move_deal | add_prospect, ... }
export async function POST(request: Request) {
  return runSales(request, (ctx) => handleDeskWrite({ ...ctx, crm: getCrmStore() }));
}
