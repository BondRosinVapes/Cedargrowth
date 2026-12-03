// Two reps on one account. Pure helpers for the "Already in contact" tab and
// for who gets the alert. Alerts are recorded and queued in the database
// (crm_crossover_alerts, delivery = queued_email_not_configured); no email is
// sent from this build because outbound email for this is not configured.

import { normalizeEmail } from '@/lib/portals/model';

export const GARY_ALERT_EMAIL = 'gary@cedargrowthco.com';

// Nick's address is not in the codebase yet. It is read from
// SALES_ALERT_NICK_EMAIL when set; until then alerts are addressed to Gary and
// to the placeholder "nick (address pending)" so the queue shows both names.
export const NICK_PENDING = 'nick (address pending)';

export function crossoverRecipients(env: Record<string, string | undefined> = process.env): string[] {
  const nick = normalizeEmail(env.SALES_ALERT_NICK_EMAIL);
  return [GARY_ALERT_EMAIL, nick ?? NICK_PENDING];
}

export type CrossoverAlert = {
  id: string;
  accountId: string;
  accountLabel: string;
  workingRep: string;
  otherRep: string;
  reason: 'recent_touch_by_other' | 'contact_attempt_on_other_rep_account';
  recipients: string[];
  delivery: 'queued_email_not_configured' | 'acknowledged';
  detectedOn: string;
  createdAt: string;
};

export type InContactRow = { accountId: string; accountLabel: string; otherRep: string; since: string; reason: CrossoverAlert['reason'] };

// What a salesperson sees on the "Already in contact" tab: accounts where they
// were flagged alongside another rep, naming that rep. Only rows where the
// viewer is one of the two reps; never another pair's alert.
export function inContactFor(viewerEmail: string | null, alerts: readonly CrossoverAlert[]): InContactRow[] {
  const me = normalizeEmail(viewerEmail);
  if (!me) return [];
  const rows: InContactRow[] = [];
  const seen = new Set<string>();
  for (const alert of alerts) {
    const working = normalizeEmail(alert.workingRep) ?? alert.workingRep.toLowerCase();
    const other = normalizeEmail(alert.otherRep) ?? alert.otherRep.toLowerCase();
    let otherRep: string | null = null;
    if (working === me) otherRep = alert.otherRep;
    else if (other === me) otherRep = alert.workingRep;
    if (!otherRep) continue;
    const key = `${alert.accountId}|${otherRep.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ accountId: alert.accountId, accountLabel: alert.accountLabel, otherRep, since: alert.detectedOn, reason: alert.reason });
  }
  return rows;
}

// Before a rep logs contact with a store, tell them if another rep owns it.
export function ownerConflict(viewerEmail: string | null, assignedRep: string | null): string | null {
  const me = normalizeEmail(viewerEmail);
  const owner = typeof assignedRep === 'string' ? assignedRep.trim() : '';
  if (!me || !owner) return null;
  return owner.toLowerCase() === me ? null : owner;
}
