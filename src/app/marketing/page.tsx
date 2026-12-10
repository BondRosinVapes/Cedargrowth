import type { Metadata } from 'next';
import { requirePortal } from '@/lib/portals/gate';
import { GoogleConnectionCard } from '@/components/google/GoogleConnectionCard';
import { googleNotice } from '@/lib/google/notice';
import { googleViewFor } from '@/lib/google/route';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { MarketingWorkspace } from '@/components/marketing/MarketingWorkspace';
import { TYPE } from '@/components/sales/look';
import { HelpChat } from '@/components/sales/HelpChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Marketing portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// The marketing coordinator and admins (gary@, kevin@, ops@, thomas@). Flag off or
// anyone else, including the sales manager, salespeople and Purchasing: 404.
// Slice M1: home, target search over CedarGrowth accounts, store contacts and
// marketing notes. The schedule, events and street teams come in a later slice.
export default async function MarketingPortalPage({ searchParams }: { searchParams?: { google?: string | string[] } }) {
  const session = await requirePortal('marketing');
  const { access } = session;
  const google = await googleViewFor(session);
  return (
    <PortalFrame portal="marketing" access={access} title="Marketing">
      <GoogleConnectionCard status={google.status} next="/marketing" notice={googleNotice(searchParams?.google)} />
      <p className={`max-w-prose ${TYPE.intro}`}>
        Find stores to work with and keep contacts and notes in one place. You see every CedarGrowth store. Wave, priority, assigned rep and deals stay with Sales.
      </p>
      <MarketingWorkspace />
      <HelpChat email={access.email} isAdmin={access.isAdmin} portal="marketing" />
    </PortalFrame>
  );
}
