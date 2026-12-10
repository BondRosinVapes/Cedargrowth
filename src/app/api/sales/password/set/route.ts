import { handleSetPassword } from '@/lib/portals/password';
import { runPassword } from '@/lib/portals/passwordRoute';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: Request) {
  return runPassword(request, handleSetPassword, { allowMustChange: true });
}
