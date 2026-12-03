// Own-accounts rule on the existing CRM desk. Pure.
// A desk salesperson (crm_sales_memberships.desk_role = 'salesperson') sees
// only their own accounts. The full desk (/admin/crm) and every desk API that
// lists or edits accounts across reps are closed to that role. The field app
// routes stay open and are filtered to the accounts assigned to the rep.
// Owner (KELVIN) and CRM administrator keep the full desk unchanged.

import type { DeskGrant, DeskRole } from './engine';

export const SALESPERSON_DESK_ROUTES: readonly string[] = [
  '/api/admin/crm/field',
  '/api/admin/crm/visits',
  '/api/admin/crm/samples',
  '/api/admin/crm/media',
  '/api/admin/crm/places/photo',
];

export const OWN_SCOPE_REFUSAL = 'Your sales access covers your own accounts. Use the Sales portal or the field app.';

export function isOwnScoped(role: DeskRole): boolean {
  return role === 'salesperson';
}

export function salespersonMayUse(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '');
  return SALESPERSON_DESK_ROUTES.includes(path);
}

// Every grant is salesperson: this person has no full-desk brand at all.
export function onlySalesperson(grants: readonly DeskGrant[]): boolean {
  return grants.length > 0 && grants.every((grant) => grant.role === 'salesperson');
}

// Exact match after trim and lowercase, the same rule as the portal filter and
// the database check in crm_sales_update.
export function ownedBy(email: string | null, assignedRep: string | null | undefined): boolean {
  if (!email || typeof assignedRep !== 'string') return false;
  const me = email.trim().toLowerCase();
  const rep = assignedRep.trim().toLowerCase();
  return me.length > 0 && rep.length > 0 && me === rep;
}
