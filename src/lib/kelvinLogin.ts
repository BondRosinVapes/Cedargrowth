// Bucket for the KELVIN owner sign-in limiter. IP plus email, so one address
// cannot lock every admin and one email is limited per address.

export function kelvinLoginKey(ip: string, email: string): string {
  const cleanIp = ip.trim().slice(0, 80) || 'unknown';
  const cleanEmail = email.trim().toLowerCase().slice(0, 200);
  return `kelvin:${cleanIp}:${cleanEmail}`;
}
