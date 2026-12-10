import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePortal } from '@/lib/portals/gate';
import { GoogleConnectionCard } from '@/components/google/GoogleConnectionCard';
import { googleNotice } from '@/lib/google/notice';
import { googleViewFor } from '@/lib/google/route';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import { BUILT_PORTALS } from '@/lib/portals/model';
import { TYPE } from '@/components/sales/look';
import { HelpChat } from '@/components/sales/HelpChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Admin portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Admin only (gary@, kevin@, ops@, thomas@). Flag off or anyone else: 404.
// Bento dashboard built from CRM data already stored (accounts, stages,
// activity, tasks, regions, reps, alerts, imports, connection state), the
// existing market data, priority, alerts and import sections, and an
// Employees roster.
export default async function AdminPortalPage({ searchParams }: { searchParams?: { google?: string | string[] } }) {
  const session = await requirePortal('admin');
  const { access } = session;
  const google = await googleViewFor(session);
  return (
    <PortalFrame portal="admin" access={access} title="Admin">
      <GoogleConnectionCard status={google.status} next="/admin" team={google.team} notice={googleNotice(searchParams?.google)} />
      <p className={`max-w-prose ${TYPE.intro}`}>
        CedarGrowth at a glance, from data already in the CRM. The full CRM desk stays at <Link href="/admin/crm" prefetch={false} className="font-medium text-cedar underline underline-offset-2 hover:text-ink active:text-primary motion-safe:transition motion-safe:duration-hover">/admin/crm</Link> for staff with a desk grant; reporting, accounts, targets and manager tools are in the tabs below.
      </p>
      <AdminDashboard purchasingBuilt={BUILT_PORTALS.includes('purchasing')} />
      <HelpChat email={access.email} isAdmin={access.isAdmin} portal="admin" />
    </PortalFrame>
  );
}
