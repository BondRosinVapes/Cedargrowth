import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isPortalsEnabled } from '@/lib/flags';
import { PortalSignOut } from '@/components/portals/PortalSignOut';
import { readTempPassword } from '@/lib/portals/inviteAuth';
import { resolvePortalSession } from '@/lib/portals/session';
import { SetPasswordForm } from '../PasswordForms';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Set password',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Portals flag off: 404. A signed-in person with a temporary password must set
// their own here before any other portal page. With a one-time link token
// (?token_hash=…&type=recovery|invite) it sets a first or new password;
// without one, a signed-in portal user changes their password by confirming
// the current one.
export default async function SetPasswordPage({ searchParams }: { searchParams?: { token_hash?: string; type?: string } }) {
  if (!isPortalsEnabled()) notFound();
  const session = await resolvePortalSession();
  let expired = false;
  if (session.mustChangePassword && session.identity.userId) {
    const read = await readTempPassword(session.identity.userId);
    const expires = read.state === 'ok' && read.row ? Date.parse(read.row.expiresAt) : Number.NaN;
    expired = !Number.isFinite(expires) || expires <= Date.now();
  }
  const raw = typeof searchParams?.token_hash === 'string' ? searchParams.token_hash : null;
  const tokenHash = raw && /^[A-Za-z0-9_-]{16,256}$/.test(raw) ? raw : null;
  const type = searchParams?.type === 'invite' ? 'invite' : searchParams?.type === 'recovery' ? 'recovery' : null;
  const required = session.mustChangePassword;
  const title = required ? 'Set a new password' : tokenHash && type ? 'Set your password' : 'Change password';
  return (
    <section className="bg-parchment py-16 md:py-24">
      <div className="mx-auto flex w-full max-w-editorial flex-col gap-8 px-page-margin-mobile md:px-page-margin">
        <div className="flex flex-col gap-3">
          <p className="font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase text-tertiary">Portal</p>
          <h1 className="font-display text-heading-m-m md:text-heading-m text-primary">{title}</h1>
        </div>
        {required && expired ? (
          <div className="flex flex-col gap-4">
            <p className="text-body-m text-secondary">That temporary password has expired. Ask an admin to send a new invite. The portal stays closed until then.</p>
            <PortalSignOut />
          </div>
        ) : (
          <SetPasswordForm tokenHash={required ? null : tokenHash} type={required ? null : type} required={required} />
        )}
        {required && !expired ? <PortalSignOut /> : null}
      </div>
    </section>
  );
}
