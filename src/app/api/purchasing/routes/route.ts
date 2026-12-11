import { handlePurchasingRouteEdit, handlePurchasingRoutes } from '@/lib/purchasing/routes';
import { runPurchasingRoute } from '@/lib/purchasing/routeWiring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET: the signed-in person's purchasing routes. Ben and admins only.
export async function GET(request: Request) {
  return runPurchasingRoute(request, handlePurchasingRoutes);
}

// POST { routeId, op: visit | remove | move | finish | delete | address }: own routes only.
export async function POST(request: Request) {
  return runPurchasingRoute(request, handlePurchasingRouteEdit);
}
