import { streamText, type LanguageModel } from 'ai';
import { NextResponse } from 'next/server';
import { isPortalsEnabled } from '@/lib/flags';
import { NO_ACCESS } from '@/lib/portals/access';
import { resolvePortalSession } from '@/lib/portals/session';
import { HELP_NOT_SET_UP, helpGatewayConfigured, helpModel, prepareHelp } from '@/lib/sales/helpChat';
import type { SalesCtx } from '@/lib/sales/handlers';
import type { SalesStore } from '@/lib/sales/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

function ctxFor(request: Request, enabled: boolean, session: Awaited<ReturnType<typeof resolvePortalSession>> | null): SalesCtx {
  return {
    enabled,
    access: session?.access ?? NO_ACCESS,
    identity: session?.identity ?? { email: null, userId: null },
    request,
    signedIn: session?.signedIn ?? false,
    today: '',
    store: {} as SalesStore,
  };
}

export async function POST(request: Request) {
  const enabled = isPortalsEnabled();
  const session = enabled ? await resolvePortalSession() : null;
  const prepared = await prepareHelp(ctxFor(request, enabled, session));
  if ('status' in prepared) return NextResponse.json(prepared.body, { status: prepared.status, headers });
  if (!helpGatewayConfigured()) return NextResponse.json({ ok: false, reason: HELP_NOT_SET_UP }, { status: 503, headers });
  try {
    const result = streamText({
      model: helpModel() as LanguageModel,
      instructions: prepared.instructions,
      messages: prepared.messages.map((turn) => ({ role: turn.role, content: turn.text })),
      maxRetries: 0,
    });
    return result.toTextStreamResponse({ headers });
  } catch {
    return NextResponse.json({ ok: false, reason: HELP_NOT_SET_UP }, { status: 503, headers });
  }
}
