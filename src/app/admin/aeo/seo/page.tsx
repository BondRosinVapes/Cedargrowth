import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePortal } from '@/lib/portals/gate';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { axisDays, axisTicks, parseAnalyticsQuery } from '@/lib/admin/aeo/analytics';
import { AeoControls } from '@/components/admin/aeo/controls';
import { SeoBoard } from '@/components/admin/aeo/seo-board';
import { TYPE } from '@/components/sales/look';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'SEO',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function SeoPage({ searchParams }: { searchParams?: Record<string, string | string[] | undefined> }) {
  const session = await requirePortal('admin');
  const query = parseAnalyticsQuery(searchParams ?? {});
  const ticks = axisTicks(axisDays(query.range, [], Date.now()));
  return (
    <PortalFrame portal="admin" access={session.access} title="SEO">
      <p className={TYPE.intro}>
        No search figures are stored on this desk. These figures fill when a search data source is connected. <Link href="/admin" prefetch={false} className="font-medium text-primary underline underline-offset-2">Admin</Link>
      </p>
      <AeoControls path="/admin/aeo/seo" query={query} />
      <SeoBoard ticks={ticks} />
    </PortalFrame>
  );
}
