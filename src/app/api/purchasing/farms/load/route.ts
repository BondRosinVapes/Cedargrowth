import { handleProducerLoad } from '@/lib/purchasing/routes';
import { runPurchasingRoute } from '@/lib/purchasing/routeWiring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

// Admins only. GET: count check against the state list, nothing written.
// POST { expect }: load the state list into crm_producers.
export async function GET(request: Request) {
  return runPurchasingRoute(request, handleProducerLoad);
}

export async function POST(request: Request) {
  return runPurchasingRoute(request, handleProducerLoad);
}
