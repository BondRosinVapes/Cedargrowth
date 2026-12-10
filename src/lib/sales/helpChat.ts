// Help questions for the signed-in Sales portal. How-to answers come from the
// static guide. Data answers come from read-only lookups on the user's own
// database session. Laboratory results and reservation records are not read.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isResult, readJson, type SalesCtx, type SalesResult } from './handlers';
import { helpTools, userJwtHelpCrm, type HelpCrm } from './helpLookup';

export const HELP_NOT_SET_UP = 'Chat is not set up yet.';
// No character limit for people typing (Gary, Dec 10 2026). This ceiling only
// keeps one request under the host's 4.5 MB body cap; nobody types this much.
export const HELP_TEXT_CEILING = 1_000_000;
export const HELP_JSON_BYTES = 4_000_000;
const MAX_USER = HELP_TEXT_CEILING;
const MAX_ASSISTANT = HELP_TEXT_CEILING;
const MAX_MESSAGES = 8;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 12;

export type HelpTurn = { role: 'user' | 'assistant'; text: string };

const hits = new Map<string, number[]>();

export function resetHelpRateLimit(): void {
  hits.clear();
}

// On Vercel functions the OIDC token is on the request (x-vercel-oidc-token),
// not in the environment. The AI SDK gateway provider reads that header itself.
export function helpGatewayConfigured(
  env: Record<string, string | undefined> = process.env,
  request?: { headers: { get(name: string): string | null } },
): boolean {
  if (env.CLAUDE_API_KEY?.trim()) return true;
  if (env.AI_GATEWAY_API_KEY?.trim()) return true;
  if (env.VERCEL === '1' || Boolean(env.VERCEL_ENV?.trim())) return true;
  if (request?.headers.get('x-vercel-oidc-token')?.trim()) return true;
  return Boolean(env.VERCEL_OIDC_TOKEN?.trim());
}

const HELP_STREAM_PROBLEM = '\n\n[The assistant hit a problem. Please try again.]';

export function helpGatewayFailureLabel(error: unknown): string {
  const record = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const status = typeof record.statusCode === 'number' ? record.statusCode : typeof record.status === 'number' ? record.status : undefined;
  return typeof status === 'number' && Number.isFinite(status) ? String(status) : 'unknown';
}

function logGatewayFailure(error: unknown): void {
  console.info(`help gateway error status=${helpGatewayFailureLabel(error)}`);
}

export function helpModel(env: Record<string, string | undefined> = process.env): string {
  const named = env.AI_GATEWAY_MODEL?.trim();
  return named || 'anthropic/claude-sonnet-5.5';
}

export function loadHelpGuide(): string | null {
  try {
    const text = readFileSync(join(process.cwd(), 'src/lib/portals/help-guide.md'), 'utf8').trim();
    return text || null;
  } catch {
    return null;
  }
}

// The chat is on all four portals (Gary, Dec 10 2026). Store and account
// lookups stay Sales-scoped: helpCrmFor returns nothing for someone without
// Sales access, so a Purchasing or Marketing user gets guide answers only.
export const CHAT_PORTALS = ['sales', 'purchasing', 'marketing', 'admin'] as const;
export type ChatPortal = (typeof CHAT_PORTALS)[number];
const CHAT_PORTAL_LABEL: Record<ChatPortal, string> = { sales: 'Sales', purchasing: 'Purchasing', marketing: 'Marketing', admin: 'Admin' };

export function helpInstructions(guide: string, portal: ChatPortal = 'sales'): string {
  return [
    'You are the CedarGrowth portal chat assistant.',
    `The person is using the ${CHAT_PORTAL_LABEL[portal]} portal.`,
    ...(portal === 'sales' ? [] : ['Store and account lookups are part of the Sales portal. If this person has no Sales access, the lookups return nothing: say so, and do not guess.']),
    'Answer only from the guide below.',
    'If the guide does not say it, say you do not know.',
    'Do not guess.',
    'For questions about a store, a count, or recent activity, use the lookup tools. They are read only and already limited to rows this person may see.',
    'If a lookup is empty or unavailable, say the data is not available. Do not invent a store, a contact, or a number.',
    'If phone or website is blank, say those Hoodie contact details are not on file yet.',
    'If the person asks to add, change, or delete a record, refuse and point them to the CRM Upgrade Requests tab.',
    'Do not discuss laboratory results or reservation records.',
    'Do not invent features.',
    '',
    guide,
  ].join('\n');
}

function allow(email: string, now: number): boolean {
  const prev = (hits.get(email) ?? []).filter((at) => now - at < WINDOW_MS);
  if (prev.length >= MAX_PER_WINDOW) {
    hits.set(email, prev);
    return false;
  }
  prev.push(now);
  hits.set(email, prev);
  return true;
}

function turns(value: unknown): HelpTurn[] | SalesResult {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_MESSAGES) {
    return { status: 400, body: { ok: false, reason: 'Send one question at a time.' } };
  }
  const out: HelpTurn[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return { status: 400, body: { ok: false, reason: 'Send one question at a time.' } };
    const role = (item as { role?: unknown }).role;
    const text = (item as { text?: unknown }).text;
    if (role !== 'user' && role !== 'assistant') return { status: 400, body: { ok: false, reason: 'Send one question at a time.' } };
    if (typeof text !== 'string') return { status: 400, body: { ok: false, reason: 'Send one question at a time.' } };
    const clean = text.trim();
    const cap = role === 'user' ? MAX_USER : MAX_ASSISTANT;
    if (!clean || clean.length > cap) return { status: 400, body: { ok: false, reason: 'That message is too long.' } };
    out.push({ role, text: clean });
  }
  if (out[out.length - 1]?.role !== 'user') return { status: 400, body: { ok: false, reason: 'Send one question at a time.' } };
  return out;
}

export type PreparedHelp = { instructions: string; messages: HelpTurn[] };

// Returns the exact model input, or a gate result. Extra JSON keys are dropped.
// Anyone signed in to a portal may chat. Unknown or anonymous: 401; a signed-in
// person with no portal: 403. Flag off: 404.
export function chatGate(ctx: SalesCtx): SalesResult | null {
  if (!ctx.enabled) return { status: 404, body: { ok: false, reason: 'Not found' } };
  const email = (ctx.access.email ?? ctx.identity.email ?? '').trim();
  const identified = ctx.signedIn === true || !!email || ctx.access.portals.length > 0 || ctx.access.isAdmin;
  if (!identified) return { status: 401, body: { ok: false, reason: 'Sign in required.' } };
  if (ctx.access.portals.length === 0 && !ctx.access.isAdmin) return { status: 403, body: { ok: false, reason: 'Not allowed' } };
  return null;
}

function chatPortal(ctx: SalesCtx, value: unknown): ChatPortal {
  const asked = typeof value === 'string' && (CHAT_PORTALS as readonly string[]).includes(value) ? (value as ChatPortal) : null;
  if (asked && (ctx.access.isAdmin || (ctx.access.portals as readonly string[]).includes(asked))) return asked;
  const first = CHAT_PORTALS.find((p) => (ctx.access.portals as readonly string[]).includes(p));
  return first ?? 'sales';
}

export async function prepareHelp(ctx: SalesCtx, now = Date.now()): Promise<PreparedHelp | SalesResult> {
  const gate = chatGate(ctx);
  if (gate) return gate;
  const body = await readJson(ctx.request, HELP_JSON_BYTES);
  if (isResult(body)) return body;
  const portal = chatPortal(ctx, body.portal);
  const parsed = turns(body.messages);
  if (isResult(parsed)) return parsed;
  const guide = loadHelpGuide();
  if (!guide) return { status: 503, body: { ok: false, reason: HELP_NOT_SET_UP } };
  const email = (ctx.access.email ?? ctx.identity.email ?? '').trim().toLowerCase();
  if (!allow(email, now)) return { status: 429, body: { ok: false, reason: 'Too many questions. Try again in a few minutes.' } };
  return { instructions: helpInstructions(guide, portal), messages: parsed };
}

export type HelpStreamer = (input: { model: string; instructions: string; messages: HelpTurn[] }) => AsyncIterable<string>;

const HELP_HEADERS = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

function notSetUp(): Response {
  return Response.json({ ok: false, reason: HELP_NOT_SET_UP }, { status: 503, headers: HELP_HEADERS });
}

// The Vercel AI Gateway free tier has no Claude models (Dec 10 2026: every
// question failed with RestrictedModelsError). When CLAUDE_API_KEY is set the
// chat calls Anthropic directly with it; otherwise it uses the gateway.
export function directClaudeModel(gatewayModel: string, env: Record<string, string | undefined> = process.env): string | null {
  if (!env.CLAUDE_API_KEY?.trim()) return null;
  const named = env.CLAUDE_MODEL?.trim();
  if (named) return named;
  const bare = gatewayModel.startsWith('anthropic/') ? gatewayModel.slice('anthropic/'.length) : gatewayModel;
  return bare.replace(/\./g, '-');
}

async function* gatewayText(input: { model: string; instructions: string; messages: HelpTurn[]; crm: HelpCrm }): AsyncIterable<string> {
  const { streamText, gateway, isStepCount } = await import('ai');
  const direct = directClaudeModel(input.model);
  let model: Parameters<typeof streamText>[0]['model'] = gateway(input.model);
  if (direct) {
    const { createAnthropic } = await import('@ai-sdk/anthropic');
    model = createAnthropic({ apiKey: process.env.CLAUDE_API_KEY?.trim() })(direct);
  }
  const result = streamText({
    model,
    instructions: input.instructions,
    messages: input.messages.map((turn) => ({ role: turn.role, content: turn.text })),
    tools: helpTools(input.crm),
    stopWhen: isStepCount(5),
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(20000),
  });
  for await (const chunk of result.textStream) yield chunk;
}

// Calls the AI SDK gateway. A failure before any text (auth, credits) becomes
// the friendly not-set-up response. A later failure stays in the stream as a
// generic line. The log line is only a numeric HTTP status.
export async function respondHelp(
  prepared: PreparedHelp,
  options: {
    env?: Record<string, string | undefined>;
    request?: { headers: { get(name: string): string | null } };
    stream?: HelpStreamer;
    accessToken?: string | null;
    crm?: HelpCrm;
  } = {},
): Promise<Response> {
  const env = options.env ?? process.env;
  if (!helpGatewayConfigured(env, options.request)) return notSetUp();
  const crm = options.crm ?? userJwtHelpCrm(options.accessToken);
  const stream = options.stream ?? ((payload) => gatewayText({ ...payload, crm }));
  const iterator = stream({ model: helpModel(env), instructions: prepared.instructions, messages: prepared.messages })[Symbol.asyncIterator]();
  let first: IteratorResult<string>;
  try {
    first = await iterator.next();
  } catch (error) {
    logGatewayFailure(error);
    return notSetUp();
  }
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (!first.done && first.value) controller.enqueue(encoder.encode(first.value));
        while (true) {
          const next = await iterator.next();
          if (next.done) break;
          if (next.value) controller.enqueue(encoder.encode(next.value));
        }
        controller.close();
      } catch (error) {
        logGatewayFailure(error);
        controller.enqueue(encoder.encode(HELP_STREAM_PROBLEM));
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { ...HELP_HEADERS, 'content-type': 'text/plain; charset=utf-8' } });
}
