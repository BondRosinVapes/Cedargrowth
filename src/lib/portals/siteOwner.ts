// The site owner never gets the must-change-password gate and is never sent a
// temporary password (Gary, 2026-12-10). Everyone else who is invited must set
// their own password (new + confirm) on first sign-in.
export const SITE_OWNER_EMAIL = 'gary@cedargrowthco.com';

export function isSiteOwner(email: string | null | undefined): boolean {
  return (email ?? '').trim().toLowerCase() === SITE_OWNER_EMAIL;
}
