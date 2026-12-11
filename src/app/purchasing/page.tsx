import type { Metadata } from 'next';
import { requirePortal } from '@/lib/portals/gate';
import { GoogleConnectionCard } from '@/components/google/GoogleConnectionCard';
import { googleNotice } from '@/lib/google/notice';
import { googleViewFor } from '@/lib/google/route';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { PurchasingWorkspace } from '@/components/purchasing/PurchasingWorkspace';
import { FarmFinder, FarmListLoad } from '@/components/purchasing/FarmFinder';
import { PlanRoutes } from '@/components/portals/PlanRoutes';
import { TYPE } from '@/components/sales/look';
import { HelpChat } from '@/components/sales/HelpChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Purchasing portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Purchasing staff (ben@) and admins. Flag off or anyone else: 404.
// Supplier inquiries by category: list with filters, detail, add, edit, quick
// status change. No orders (Nabis handles orders and collections; Metrc is
// wholesale only). No Canix. Sales reps and the sales manager get 404.
export default async function PurchasingPortalPage({ searchParams }: { searchParams?: { google?: string | string[] } }) {
  const session = await requirePortal('purchasing');
  const { access } = session;
  const google = await googleViewFor(session);
  return (
    <PortalFrame portal="purchasing" access={access} title="Purchasing">
      <GoogleConnectionCard status={google.status} next="/purchasing" notice={googleNotice(searchParams?.google)} />
      <p className={`max-w-prose ${TYPE.intro}`}>
        Supplier inquiries by category. Orders and collections stay in Nabis; Canix is not connected.
      </p>
      <PurchasingWorkspace />
      <FarmFinder />
      <PlanRoutes listUrl="/api/purchasing/routes" planUrl="/api/purchasing/routes/plan-file" stopWord="farms and producers" order="grouped by county, in the order your plan names them" showTerms={false} editAddress />
      {access.isAdmin ? <FarmListLoad /> : null}
      <HelpChat email={access.email} isAdmin={access.isAdmin} portal="purchasing" />
    </PortalFrame>
  );
}
