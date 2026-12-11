import { handlePurchasingPlanFile } from '@/lib/purchasing/routes';
import { runPurchasingRoute } from '@/lib/purchasing/routeWiring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 30;

// A drafted plan (Word, PDF, Excel, CSV or text) becomes a purchasing day route.
export async function POST(request: Request) {
  return runPurchasingRoute(request, handlePurchasingPlanFile);
}
