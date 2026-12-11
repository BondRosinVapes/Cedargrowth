import { handleRoutePlanFile } from '@/lib/sales/portalHandlers';
import { runSales } from '@/lib/sales/route';
import { portalForRequest } from '@/lib/sales/portalWiring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
// Reading a PDF or Word file can take a few seconds.
export const maxDuration = 30;

// A drafted plan (Word, PDF, Excel, CSV or text) becomes a planned day route.
export async function POST(request: Request) {
  return runSales(request, (ctx) => handleRoutePlanFile({ ...ctx, ...portalForRequest() }));
}
