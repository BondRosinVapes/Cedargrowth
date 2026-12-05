import Link from 'next/link';
import { CalendarDays, Mail, ShieldCheck } from 'lucide-react';
import { NOT_SET_UP } from '@/lib/google/shared';
import { ConnectGoogleButton } from './GoogleConnectionCard';
import { BTN_BASE, TYPE } from '@/components/sales/look';
import { Chip } from '@/components/sales/ui';

// Same as BENTO_TILE in sales/ui (a 'use client' module, whose constants a
// server component cannot read).
const BENTO_TILE = 'rounded-card border border-hairline/60 bg-clinical shadow-card';

// The connect step body (P21). Server component.
export function ConnectGoogleStep({ status, landing, email }: { status: 'not_configured' | 'unavailable' | 'disconnected' | 'connected'; landing: string; email: string | null }) {
  const items = [
    { icon: Mail, title: 'Gmail: send only', body: 'Email a store from its Sales account. Sent only when you click Send. CedarGrowth cannot read your mail.' },
    { icon: CalendarDays, title: 'Calendar: events', body: 'Add a meeting to your calendar from an account, only when you click Create event.' },
    { icon: ShieldCheck, title: 'Your work account only', body: 'cedargrowthco.com accounts only. Disconnect any time from your portal; access is revoked at Google.' },
  ];
  return (
    <section className="bg-parchment py-16 md:py-24">
      <div className="mx-auto flex w-full max-w-content flex-col gap-8 px-page-margin-mobile md:px-page-margin">
        <div className="flex max-w-editorial flex-col gap-3">
          <p className="font-sans text-eyebrow-m font-medium uppercase text-tertiary md:text-eyebrow">Portal · optional step</p>
          <h1 className="font-display text-heading-m-m text-primary md:text-heading-m">Connect Google</h1>
          <p className={TYPE.intro}>Link {email ?? 'your'} Google account so you can email stores and schedule meetings from the portal. You can skip this and do it later.</p>
        </div>
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {items.map(({ icon: Icon, title, body }) => (
            <li key={title} className={`${BENTO_TILE} flex flex-col gap-3 p-5 motion-safe:transition motion-safe:duration-hover motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift md:p-6`}>
              <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-pill bg-cedar/10 text-cedar"><Icon className="h-5 w-5" strokeWidth={1.75} /></span>
              <p className={TYPE.title}>{title}</p>
              <p className={TYPE.body}>{body}</p>
            </li>
          ))}
        </ul>
        <div className={`${BENTO_TILE} flex flex-col gap-4 p-5 md:p-6`}>
          {status === 'connected' ? <Chip tone="pass">Google is already connected</Chip> : null}
          {status === 'not_configured' || status === 'unavailable' ? (
            <p className={`rounded-tile bg-parchment/70 px-4 py-3 ${TYPE.bodyStrong}`}>{status === 'not_configured' ? `${NOT_SET_UP}. You can connect later from your portal.` : 'The Google connection could not be read right now. You can connect later from your portal.'}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            {status === 'disconnected' ? <ConnectGoogleButton next={landing} /> : null}
            <Link href={landing} className={`${BTN_BASE} ${status === 'connected' ? 'border-ink bg-ink text-inverse hover:border-cedar hover:bg-cedar' : 'border-hairline bg-clinical text-primary hover:border-cedar/50 hover:bg-cedar/5 hover:text-cedar active:bg-cedar/10'}`}>{status === 'connected' ? 'Continue to your portal' : 'Skip for now'}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
