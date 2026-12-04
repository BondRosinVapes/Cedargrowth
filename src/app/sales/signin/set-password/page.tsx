import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isPortalsEnabled } from '@/lib/flags';
import { SetPasswordForm } from '../PasswordForms';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Set password',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Portals flag off: 404. With a one-time link token (?token_hash=…&type=
// recovery|invite) it sets a first or new password; without one, a signed-in
// portal user changes their password by confirming the current one.
export default function SetPasswordPage({ searchParams }: { searchParams?: { token_hash?: string; type?: string } }) {
  if (!isPortalsEnabled()) notFound();
  const raw = typeof searchParams?.token_hash === 'string' ? searchParams.token_hash : null;
  const tokenHash = raw && /^[A-Za-z0-9_-]{16,256}$/.test(raw) ? raw : null;
  const type = searchParams?.type === 'invite' ? 'invite' : searchParams?.type === 'recovery' ? 'recovery' : null;
  return (
    <section className="bg-parchment py-16 md:py-24">
      <div className="mx-auto flex w-full max-w-editorial flex-col gap-8 px-page-margin-mobile md:px-page-margin">
        <div className="flex flex-col gap-3">
          <p className="font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase text-tertiary">Portal</p>
          <h1 className="font-display text-heading-m-m md:text-heading-m text-primary">{tokenHash && type ? 'Set your password' : 'Change password'}</h1>
        </div>
        <SetPasswordForm tokenHash={tokenHash} type={type} />
      </div>
    </section>
  );
}
