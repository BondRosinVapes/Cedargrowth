import type { Metadata } from 'next';
import { requirePortal } from '@/lib/portals/gate';
import { accountScopeFor } from '@/lib/portals/access';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { PortalHome } from '@/components/portals/PortalHome';
import { SALES_SECTIONS, type HomeSection } from '@/lib/portals/sections';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Sales portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Flag off: 404. No data is read in this phase.
export default async function SalesPortalPage() {
  const { access } = await requirePortal('sales');
  const scope = accountScopeFor(access);
  const sections: HomeSection[] = SALES_SECTIONS.slice();
  // Admins already have the CRM desk. Salespeople are not linked to it here,
  // because the desk shows every account until the own-accounts filter is wired.
  if (access.isAdmin) {
    sections.push({ title: 'Wholesale CRM desk', detail: 'The existing desk with every CedarGrowth account, pipeline, batches and signals.', href: '/admin/crm' });
  }
  const intro = scope === 'all'
    ? 'Dispensaries and wholesale. You can see every CedarGrowth account. Nothing here is loaded yet, so empty means not built, not zero.'
    : 'Dispensaries and wholesale. You see your own accounts only. Nothing here is loaded yet, so empty means not built, not zero.';
  return (
    <PortalFrame portal="sales" access={access} title="Sales">
      <PortalHome intro={intro} sections={sections} />
    </PortalFrame>
  );
}
