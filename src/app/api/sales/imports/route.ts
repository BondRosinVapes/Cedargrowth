import { handleImports } from '@/lib/sales/handlers';
import { runSales } from '@/lib/sales/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  return runSales(request, (ctx) => handleImports(ctx, 'GET'));
}

export async function POST(request: Request) {
  return runSales(request, (ctx) => handleImports(ctx, 'POST'));
}
