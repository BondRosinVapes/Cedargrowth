import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePortal } from '@/lib/portals/gate';
import { PortalFrame } from '@/components/portals/PortalFrame';
import { loadAeoDashboard } from '@/lib/admin/aeo/load';
import { buildAeoModel, parseAnalyticsQuery, unreadAeoModel } from '@/lib/admin/aeo/analytics';
import { AeoControls } from '@/components/admin/aeo/controls';
import { KpiStrip } from '@/components/admin/aeo/kpi-strip';
import { EngineGrid } from '@/components/admin/aeo/engine-grid';
import { MentionChart } from '@/components/admin/aeo/mention-chart';
import { ShareChart } from '@/components/admin/aeo/share-chart';
import { CitationChart } from '@/components/admin/aeo/citation-chart';
import { Heatmap } from '@/components/admin/aeo/heatmap';
import { BENTO_GRID } from '@/components/sales/ui';
import { TYPE } from '@/components/sales/look';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'AEO',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function AeoPage({ searchParams }: { searchParams?: Record<string, string | string[] | undefined> }) {
  const session = await requirePortal('admin');
  const query = parseAnalyticsQuery(searchParams ?? {});
  const loaded = await loadAeoDashboard();
  const model = loaded.available ? buildAeoModel(loaded.value, query, Date.now()) : unreadAeoModel(loaded.reason, query, Date.now());
  return (
    <PortalFrame portal="admin" access={session.access} title="AEO">
      <p className={TYPE.intro}>
        Counts come from stored runs. <Link href="/admin" prefetch={false} className="font-medium text-primary underline underline-offset-2">Admin</Link>
      </p>
      <AeoControls path="/admin/aeo" query={query} />
      <div className="flex flex-col gap-4 motion-safe:animate-fade">
        <KpiStrip cards={model.kpis} />
        <EngineGrid model={model} />
        <div className={BENTO_GRID}>
          <MentionChart model={model} />
          <ShareChart model={model} />
          <CitationChart model={model} />
          <Heatmap model={model} />
        </div>
      </div>
    </PortalFrame>
  );
}
