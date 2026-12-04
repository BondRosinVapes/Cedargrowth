// Own-accounts filter helpers. Pure and tested. A salesperson sees only the
// accounts assigned to them. Matching is exact after trim and lowercase:
// never a prefix, never a substring, never a first-name guess, because a wrong
// match shows one rep another rep's account. Crossover alerts (two reps on one
// account) live in src/lib/sales/crossover.ts and migration 0150; this file
// only decides what a viewer may see.

import { PORTAL_BRAND, normalizeEmail } from './model';
import { accountScopeFor, type PortalAccess } from './access';

export type RepIdentity = {
  email: string | null;
  userId: string | null;
  // Optional label the sales manager uses in assigned_rep when it is not an
  // email (for example a display name). Supplied from an employee record later.
  repLabel?: string | null;
};

// The subset of crm_accounts the filter needs. assigned_rep is a free-text
// label today (0123), not a foreign key.
export type OwnableAccount = {
  id: string;
  brand: string;
  assignedRep: string | null;
  // Future: assigned_employee_id. Not in the schema yet.
  assignedEmployeeId?: string | null;
};

export type OwnableTask = {
  brand: string;
  ownerActor: string | null;
  accountId?: string | null;
};

function norm(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return v.length > 0 ? v : null;
}

function identityKeys(identity: RepIdentity): Set<string> {
  const keys = new Set<string>();
  const email = normalizeEmail(identity.email);
  if (email) keys.add(email);
  const label = norm(identity.repLabel);
  if (label) keys.add(label);
  return keys;
}

export function ownsAccount(identity: RepIdentity, account: OwnableAccount): boolean {
  if (account.brand !== PORTAL_BRAND) return false;
  const keys = identityKeys(identity);
  const assigned = norm(account.assignedRep);
  if (assigned && keys.has(assigned)) return true;
  const employee = norm(account.assignedEmployeeId);
  if (employee && identity.userId && employee === identity.userId.trim().toLowerCase()) return true;
  return false;
}

export function ownsTask(identity: RepIdentity, task: OwnableTask, ownedAccountIds?: ReadonlySet<string>): boolean {
  if (task.brand !== PORTAL_BRAND) return false;
  const owner = norm(task.ownerActor);
  if (owner) {
    if (identity.userId && owner === identity.userId.trim().toLowerCase()) return true;
    if (identityKeys(identity).has(owner)) return true;
  }
  return !!(task.accountId && ownedAccountIds && ownedAccountIds.has(task.accountId));
}

// Bond rows are always dropped, whatever the role. Unassigned accounts are
// visible to admin and the sales manager only, never to a salesperson.
export function filterAccountsForViewer<T extends OwnableAccount>(
  access: PortalAccess,
  identity: RepIdentity,
  accounts: readonly T[],
): T[] {
  const scope = accountScopeFor(access);
  const cedar = accounts.filter((account) => account.brand === PORTAL_BRAND);
  if (scope === 'all') return cedar;
  if (scope === 'own') return cedar.filter((account) => ownsAccount(identity, account));
  return [];
}

export function filterTasksForViewer<T extends OwnableTask>(
  access: PortalAccess,
  identity: RepIdentity,
  tasks: readonly T[],
  ownedAccountIds: ReadonlySet<string>,
): T[] {
  const scope = accountScopeFor(access);
  const cedar = tasks.filter((task) => task.brand === PORTAL_BRAND);
  if (scope === 'all') return cedar;
  if (scope === 'own') return cedar.filter((task) => ownsTask(identity, task, ownedAccountIds));
  return [];
}

// Whether a single account may be opened by this viewer. Use it on every read
// by id, not only on lists, so a guessed id does not leak another rep's account.
export function canOpenAccount(access: PortalAccess, identity: RepIdentity, account: OwnableAccount): boolean {
  return filterAccountsForViewer(access, identity, [account]).length === 1;
}
