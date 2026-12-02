// Per-tab age confirmation. sessionStorage is cleared when the tab closes,
// so there is no expiry timestamp. The key and value are the gate's existing
// flag and must stay stable for visitors who already passed.

export const AGE_VERIFIED_KEY = 'cg_age_verified';
export const AGE_VERIFIED_VALUE = '1';

export function canEnter(confirmed: boolean): boolean {
  return confirmed;
}

export function readVerified(getItem: (key: string) => string | null): boolean {
  try {
    return getItem(AGE_VERIFIED_KEY) === AGE_VERIFIED_VALUE;
  } catch {
    return false;
  }
}

export function writeVerified(setItem: (key: string, value: string) => void): void {
  setItem(AGE_VERIFIED_KEY, AGE_VERIFIED_VALUE);
}
