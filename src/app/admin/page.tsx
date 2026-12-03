import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePortal } from '@/lib/portals/gate';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { AdminSales } from '@/components/sales/AdminSales';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Admin portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Admin only (gary@, kevin@, ops@). Flag off or anyone else: 404.
// Sales oversight only in this slice: market data and priority ranking for
// every store, crossover alerts, and the data import and review queue.
export default async function AdminPortalPage() {
  const { access } = await requirePortal('admin');
  return (
    <PortalFrame portal="admin" access={access} title="Admin">
      <p className="max-w-prose text-body-m text-secondary">
        Sales oversight. The full CRM desk stays at <Link href="/admin/crm" className="underline">/admin/crm</Link>.
      </p>
      <AdminSales />
    </PortalFrame>
  );
}
