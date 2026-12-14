// readMustChangePassword must fail closed. A missing table still means there
// is no temporary password. A database error or a thrown client does not.

import { readMustChangePassword } from '../src/lib/portals/inviteAuth.ts';

let failed = 0;
function check(ok: boolean, message: string) {
  if (!ok) {
    failed += 1;
    process.stderr.write(`FAIL: ${message}\n`);
  } else {
    process.stdout.write(`ok: ${message}\n`);
  }
}

const ROW = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'rep1@cedargrowthco.com',
  passwordHash: 'scrypt-hash',
  expiresAt: '2099-01-01T00:00:00.000Z',
};

function client(result: { data: unknown; error: { code?: string; message?: string } | null } | 'throw') {
  return {
    rpc: async () => {
      if (result === 'throw') throw new Error('database down');
      return result;
    },
  } as unknown as NonNullable<Parameters<typeof readMustChangePassword>[1]>;
}

check(await readMustChangePassword('user-1', client({ data: ROW, error: null })) === true, 'a temporary password row still forces a change');
check(await readMustChangePassword('user-1', client({ data: null, error: null })) === false, 'no row means the password was already changed');
check(await readMustChangePassword('user-1', client({ data: null, error: { code: '42P01', message: 'relation does not exist' } })) === false, 'a missing table stays open, so an unmigrated portal does not lock');
check(await readMustChangePassword('user-1', client({ data: null, error: { code: 'PGRST205', message: 'not in the schema cache' } })) === false, 'a missing function stays open');
check(await readMustChangePassword('user-1', client({ data: null, error: { code: 'XX000', message: 'connection refused' } })) === true, 'a database error fails closed');
check(await readMustChangePassword('user-1', client('throw')) === true, 'a thrown client fails closed');
check(await readMustChangePassword('user-1', null) === false, 'no service client is treated as absent, not as an error');

if (failed > 0) {
  process.stderr.write(`${failed} failed\n`);
  process.exit(1);
}
process.stdout.write('portal must-change selftest passed\n');
