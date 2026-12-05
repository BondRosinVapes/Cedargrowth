import { handleDisconnect } from '@/lib/google/handlers';
import { runGoogle } from '@/lib/google/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  return runGoogle(request, handleDisconnect);
}
