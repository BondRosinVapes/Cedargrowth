import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isPortalsEnabled } from '@/lib/flags';
import { ResetPasswordForm } from '../PasswordForms';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Reset password',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Portals flag off: 404. Password emails are not set up yet, so the server
// replies "not configured" and nothing is sent.
export default function ResetPasswordPage() {
  if (!isPortalsEnabled()) notFound();
  return (
    <section className="bg-parchment py-16 md:py-24">
      <div className="mx-auto flex w-full max-w-editorial flex-col gap-8 px-page-margin-mobile md:px-page-margin">
        <div className="flex flex-col gap-3">
          <p className="font-sans text-eyebrow-m md:text-eyebrow font-medium uppercase text-tertiary">Portal</p>
          <h1 className="font-display text-heading-m-m md:text-heading-m text-primary">Reset password</h1>
        </div>
        <ResetPasswordForm />
      </div>
    </section>
  );
}
