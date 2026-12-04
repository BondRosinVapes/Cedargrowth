// B9: threshold sign-off. Nick (sales manager) and Gary each record "approve"
// or "changes needed" against one numbered version of the A/B/C cut points.
// Editing the cut points records a new version, so approvals start over.
// Both approving the same version does NOT turn on auto-approval:
// AUTO_APPROVAL_ENABLED stays false in code and crm_priority_settings keeps its
// auto_approval_enabled = false lock (0150). Turning it on is a separate
// developer change after both approvals and Gary's go. Nothing is emailed.

import { canSetTargets } from '@/lib/portals/access';
import { normalizeEmail } from '@/lib/portals/model';
import { AUTO_APPROVAL_ENABLED, PROPOSED_THRESHOLDS } from './thresholds';
import { GARY_ALERT_EMAIL, NICK_ALERT_EMAIL } from './crossover';
import { isResult, me, readJson, salesGate, storeFail, writeCheck, type SalesCtx, type SalesResult } from './handlers';
import type { SignoffDecision, SignoffStore, ThresholdCuts, ThresholdState } from './signoffStore';

// Fixed on purpose (the database checks the same two addresses).
export const SIGNOFF_APPROVERS = [NICK_ALERT_EMAIL, GARY_ALERT_EMAIL] as const;

export const AUTO_APPROVAL_NOTE =
  'Auto-approval is still OFF. It stays off even after Nick and Gary both approve the same version: turning it on needs a separate developer change, made only after both approvals and Gary\'s go.';

export const CUT_LABEL: Record<keyof ThresholdCuts, string> = {
  rosinTopK: 'Top rosin cut ($K, 12 months)',
  rosinStrongK: 'Strong rosin cut ($K, 12 months)',
  rosinMedianK: 'Median rosin ($K, reference only)',
  vapeGapMinK: 'Vape-gap: vape at least ($K)',
  rosinGapMaxK: 'Vape-gap: rosin under ($K)',
};

export function ruleLines(t: ThresholdCuts): string[] {
  return [
    `A: independent store in Wave 1 or 2 with $${t.rosinTopK}K+ rosin.`,
    `A: independent store in Wave 1 with $${t.rosinStrongK}K+ rosin.`,
    'B: any other independent store in Wave 1.',
    `B: chain store in Wave 1 with $${t.rosinStrongK}K+ rosin.`,
    `B: independent store in Wave 2 with $${t.rosinStrongK}K+ rosin, or a vape-gap store ($${t.vapeGapMinK}K+ vape with under $${t.rosinGapMaxK}K rosin).`,
    'C: everything else, including all of Wave 3.',
    '"Verify open" stays a manual flag.',
  ];
}

export function isApprover(email: string | null | undefined): boolean {
  const e = normalizeEmail(email);
  return !!e && (SIGNOFF_APPROVERS as readonly string[]).includes(e);
}

export function validateCuts(input: unknown): ThresholdCuts | { error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Enter every cut point.' };
  const v = input as Record<string, unknown>;
  const keys = Object.keys(PROPOSED_THRESHOLDS) as (keyof ThresholdCuts)[];
  if (Object.keys(v).some((k) => !keys.includes(k as keyof ThresholdCuts))) return { error: 'Unknown cut point.' };
  const out = {} as ThresholdCuts;
  for (const key of keys) {
    const raw = typeof v[key] === 'string' && (v[key] as string).trim() !== '' ? Number(v[key]) : v[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > 100000) return { error: `${CUT_LABEL[key]} must be a number above 0.` };
    out[key] = Math.round(raw * 10) / 10;
  }
  if (out.rosinStrongK > out.rosinTopK) return { error: 'The strong rosin cut cannot be above the top rosin cut.' };
  return out;
}

export function sameCuts(a: ThresholdCuts, b: ThresholdCuts): boolean {
  return (Object.keys(PROPOSED_THRESHOLDS) as (keyof ThresholdCuts)[]).every((k) => a[k] === b[k]);
}

export type SignoffStatus = {
  version: number;
  recorded: boolean;
  approvals: Record<string, SignoffDecision | null>;
  bothApproved: boolean;
  waitingOn: string[];
};

// Latest decision per approver for the current version only.
export function signoffStatus(state: ThresholdState | null): SignoffStatus {
  const version = state?.current?.version ?? 1;
  const approvals: Record<string, SignoffDecision | null> = {};
  for (const who of SIGNOFF_APPROVERS) approvals[who] = null;
  if (state?.current) {
    const sorted = [...state.decisions].filter((d) => d.version === version).sort((a, b) => (a.decidedAt < b.decidedAt ? 1 : -1));
    for (const d of sorted) {
      const who = normalizeEmail(d.approver);
      if (who && who in approvals && approvals[who] === null) approvals[who] = d;
    }
  }
  const waitingOn = SIGNOFF_APPROVERS.filter((who) => approvals[who]?.decision !== 'approve');
  return { version, recorded: !!state?.current, approvals, bothApproved: waitingOn.length === 0, waitingOn: [...waitingOn] };
}

export type SignoffCtx = SalesCtx & { signoff: SignoffStore };

function managerGate(ctx: SalesCtx): SalesResult | null {
  const gate = salesGate(ctx);
  if (gate) return gate;
  if (!canSetTargets(ctx.access)) return { status: 404, body: { ok: false, reason: 'Not found' } };
  return null;
}

function view(ctx: SalesCtx, state: ThresholdState | null) {
  const cuts = state?.current?.cuts ?? { ...PROPOSED_THRESHOLDS };
  const status = signoffStatus(state);
  return {
    ok: true,
    autoApproval: AUTO_APPROVAL_ENABLED,
    autoApprovalNote: AUTO_APPROVAL_NOTE,
    current: state?.current ?? { version: 1, cuts, note: 'Built-in proposal (threshold-proposal.md), not recorded yet', createdBy: null, createdAt: null },
    recorded: status.recorded,
    rule: ruleLines(cuts),
    labels: CUT_LABEL,
    approvers: SIGNOFF_APPROVERS,
    approvals: status.approvals,
    bothApproved: status.bothApproved,
    waitingOn: status.waitingOn,
    history: state?.decisions ?? [],
    canEdit: canSetTargets(ctx.access),
    canDecide: isApprover(me(ctx)),
    delivery: 'In-app only. Nothing is emailed.',
  };
}

export async function handleSignoff(ctx: SignoffCtx, method: 'GET' | 'POST'): Promise<SalesResult> {
  const gate = managerGate(ctx);
  if (gate) return gate;
  if (method === 'GET') {
    const res = await ctx.signoff.thresholdState();
    if (res.state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: 'Threshold sign-off is not set up yet (migration 0153 is not applied).', detail: 'schema_absent' } };
    if (res.state !== 'ok') return storeFail(res.state);
    return { status: 200, body: view(ctx, res.value) };
  }
  const bad = writeCheck(ctx.request);
  if (bad) return bad;
  const body = await readJson(ctx.request);
  if (isResult(body)) return body;
  const actor = me(ctx);
  const stateRes = await ctx.signoff.thresholdState();
  if (stateRes.state === 'absent') return { status: 503, body: { ok: false, configured: false, reason: 'Threshold sign-off is not set up yet (migration 0153 is not applied).', detail: 'schema_absent' } };
  if (stateRes.state !== 'ok') return storeFail(stateRes.state);
  const state = stateRes.value;
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

  if (body.action === 'edit') {
    const cuts = validateCuts(body.cuts);
    if ('error' in cuts) return { status: 400, body: { ok: false, reason: cuts.error } };
    const currentCuts = state.current?.cuts ?? PROPOSED_THRESHOLDS;
    if (state.current && sameCuts(cuts, currentCuts)) return { status: 400, body: { ok: false, reason: 'Nothing changed.' } };
    const saved = await ctx.signoff.proposeThresholds(cuts, note, actor);
    if (saved.state !== 'ok') return saved.state === 'rejected' ? { status: 409, body: { ok: false, reason: 'The change was refused. Reload and try again.' } } : storeFail(saved.state);
    return { status: 200, body: { ok: true, version: saved.value, message: `Saved as version ${saved.value}. Approvals start over: Nick and Gary both need to approve this version.` } };
  }

  if (body.action === 'decide') {
    if (!isApprover(actor)) return { status: 403, body: { ok: false, reason: 'Only Nick and Gary record threshold sign-off.' } };
    const decision = body.decision === 'approve' || body.decision === 'changes_needed' ? body.decision : null;
    if (!decision) return { status: 400, body: { ok: false, reason: 'Choose approve or changes needed.' } };
    if (decision === 'changes_needed' && !note) return { status: 400, body: { ok: false, reason: 'Say what should change.' } };
    const version = typeof body.version === 'number' && Number.isInteger(body.version) ? body.version : null;
    if (version === null) return { status: 400, body: { ok: false, reason: 'Reload and try again.' } };
    let target = state.current?.version ?? null;
    if (target === null) {
      // Nothing recorded yet: the first decision records the built-in
      // proposal as version 1, exactly as shown on screen.
      if (version !== 1) return { status: 409, body: { ok: false, reason: 'Those thresholds have changed. Review the current version.' } };
      const first = await ctx.signoff.proposeThresholds({ ...PROPOSED_THRESHOLDS }, 'Built-in proposal (threshold-proposal.md)', actor);
      if (first.state === 'rejected') return { status: 409, body: { ok: false, reason: 'Those thresholds have changed. Review the current version.' } };
      if (first.state !== 'ok') return storeFail(first.state);
      target = first.value;
    }
    if (version !== target) return { status: 409, body: { ok: false, reason: 'Those thresholds have changed. Review the current version.' } };
    const saved = await ctx.signoff.decideThresholds(target, decision, note, actor);
    if (saved.state === 'rejected') return { status: 409, body: { ok: false, reason: 'Those thresholds have changed. Review the current version.' } };
    if (saved.state !== 'ok') return storeFail(saved.state);
    return { status: 200, body: { ok: true, version: target, decision, message: `${decision === 'approve' ? 'Approval' : 'Changes needed'} recorded for version ${target}. ${AUTO_APPROVAL_NOTE}` } };
  }
  return { status: 400, body: { ok: false, reason: 'Unknown action.' } };
}
