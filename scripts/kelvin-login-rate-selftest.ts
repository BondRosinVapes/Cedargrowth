// KELVIN owner sign-in uses SigninLimiter, keyed by IP and email, before the
// access code is checked. No database and no real code.

import { POST } from '../src/app/api/admin/kelvin/login/route.ts';
import { kelvinLoginKey } from '../src/lib/kelvinLogin.ts';
import { SIGNIN_LIMIT } from '../src/lib/portals/signinRate.ts';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    process.stderr.write(`FAIL: ${message}\n`);
  } else {
    process.stdout.write(`ok: ${message}\n`);
  }
}

check(kelvinLoginKey(' 203.0.113.8 ', ' Gary@CedarGrowthCo.com ') === 'kelvin:203.0.113.8:gary@cedargrowthco.com', 'the bucket is the trimmed IP plus the lowercased email');
check(kelvinLoginKey('203.0.113.8', 'gary@cedargrowthco.com') !== kelvinLoginKey('203.0.113.9', 'gary@cedargrowthco.com'), 'a different IP is a different bucket');
check(kelvinLoginKey('203.0.113.8', 'gary@cedargrowthco.com') !== kelvinLoginKey('203.0.113.8', 'other@cedargrowthco.com'), 'a different email is a different bucket');

function attempt(ip: string, email: string) {
  return POST(new Request('https://www.cedargrowthco.com/api/admin/kelvin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email, code: 'not-a-real-code' }),
  }));
}

const ip = '198.51.100.14';
const email = 'gary@cedargrowthco.com';
const first: number[] = [];
for (let i = 0; i < SIGNIN_LIMIT; i += 1) first.push((await attempt(ip, email)).status);
check(first.every((status) => status !== 429), 'the first attempts are counted and not yet refused');
check((await attempt(ip, email)).status === 429, 'the next attempt on the same IP and email is refused');
check((await attempt(ip, 'other@cedargrowthco.com')).status !== 429, 'a different email on that IP is its own bucket');
check((await attempt('198.51.100.15', email)).status !== 429, 'the same email from another IP is its own bucket');
const limited = await attempt(ip, email);
const body = await limited.json() as { error?: string };
check(limited.status === 429 && typeof body.error === 'string' && !/password|code|hash/i.test(body.error), 'the refusal does not talk about the access code');

if (failed > 0) {
  process.stderr.write(`${failed} failed\n`);
  process.exit(1);
}
process.stdout.write('kelvin login rate selftest passed\n');
