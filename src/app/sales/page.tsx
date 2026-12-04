import type { Metadata } from 'next';
import { requirePortal } from '@/lib/portals/gate';
import { accountScopeFor } from '@/lib/portals/access';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { SalesWorkspace } from '@/components/sales/SalesWorkspace';
import { TYPE } from '@/components/sales/look';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Sales portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Flag off: 404. Data comes from /api/sales/*, which filters to the viewer's
// own accounts unless they are an admin or the sales manager.
export default async function SalesPortalPage() {
  const { access } = await requirePortal('sales');
  const scope = accountScopeFor(access);
  const intro = scope === 'all'
    ? 'Dispensaries and wholesale. You see every CedarGrowth account.'
    : 'Dispensaries and wholesale. You see your own accounts only.';
  return (
    <PortalFrame portal="sales" access={access} title="Sales">
      <p className={`max-w-prose ${TYPE.intro}`}>{intro}</p>
      {scope === 'none' ? <p className="text-body-m text-secondary">Your sign-in has no Sales accounts.</p> : <SalesWorkspace scope={scope} />}
    </PortalFrame>
  );
}
