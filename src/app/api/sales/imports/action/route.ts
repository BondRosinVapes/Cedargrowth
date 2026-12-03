import { handleImportAction } from '@/lib/sales/handlers';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  return runSales(request, handleImportAction);
}
