import { handleProducerFinder } from '@/lib/purchasing/routes';
import { runPurchasingRoute } from '@/lib/purchasing/routeWiring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET ?product=<category>&county=&q=: farms that can supply that product.
// There is no way to list every farm.
export async function GET(request: Request) {
  return runPurchasingRoute(request, handleProducerFinder);
}
