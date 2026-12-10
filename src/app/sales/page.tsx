import type { Metadata } from 'next';
import { requirePortal } from '@/lib/portals/gate';
import { accountScopeFor } from '@/lib/portals/access';
import { GoogleConnectionCard } from '@/components/google/GoogleConnectionCard';
import { googleNotice } from '@/lib/google/notice';
import { googleViewFor } from '@/lib/google/route';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { SalesPortal } from '@/components/sales/SalesPortal';
import { HelpChat } from '@/components/sales/HelpChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Sales portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Flag off: 404. The page mounts the 8-tab portal only. The old desk component
// stays in the repo and is not rendered here. Data comes from /api/sales/*,
// which filters to the viewer's own accounts unless they are an admin or the
// sales manager.
export default async function SalesPortalPage({ searchParams }: { searchParams?: { google?: string | string[] } }) {
  const session = await requirePortal('sales');
  const { access } = session;
  const google = await googleViewFor(session);
  const scope = accountScopeFor(access);
  return (
    <PortalFrame portal="sales" access={access} title="Sales">
      <GoogleConnectionCard status={google.status} next="/sales" notice={googleNotice(searchParams?.google)} />
      {scope === 'none' ? <p className="text-body-m text-secondary">Your sign-in has no Sales accounts.</p> : <SalesPortal />}
      <HelpChat email={access.email} isAdmin={access.isAdmin} />
    </PortalFrame>
  );
}
