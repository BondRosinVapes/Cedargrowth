// Shared copy and path for a portal account that still has a temporary password.

export { SET_OWN_PASSWORD_PATH as MUST_CHANGE_PATH } from './tempPassword';

export const MUST_CHANGE_REASON = 'Set a new password before using the portal.';

// Shared 403 for portal APIs. Null when this session may continue.
export function denyIfMustChange(session: { mustChangePassword: boolean } | null | undefined): { status: 403; body: { ok: false; mustChangePassword: true; reason: string } } | null {
  if (!session?.mustChangePassword) return null;
  return { status: 403, body: { ok: false, mustChangePassword: true, reason: MUST_CHANGE_REASON } };
}
