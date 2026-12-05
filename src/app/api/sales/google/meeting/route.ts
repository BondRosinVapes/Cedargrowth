import { handleSalesMeeting } from '@/lib/google/salesActions';
import { runGoogleSales } from '@/lib/google/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  return runGoogleSales(request, handleSalesMeeting);
}
