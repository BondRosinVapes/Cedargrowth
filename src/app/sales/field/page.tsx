import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { resolveDeskAccess } from '@/lib/crm/salesSession';
import { isPortalsEnabled } from '@/lib/flags';
import { MUST_CHANGE_PATH } from '@/lib/portals/mustChange';
import { resolvePortalSession } from '@/lib/portals/session';
import { PORTAL_FIELD_EMPTY_SHELL } from '@/components/portals/shell';
import { SessionKeepAlive } from '@/components/portals/SessionKeepAlive';
import { FieldApp } from './FieldApp';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function FieldPage() {
  const access = await resolveDeskAccess();
  if (isPortalsEnabled() && access.source !== 'kelvin_owner') {
    const portal = await resolvePortalSession();
    if (portal.mustChangePassword) redirect(MUST_CHANGE_PATH);
  }
  if (!access.actorId || access.grants.length === 0) {
    if (access.actorId) {
      return (
        <section className={PORTAL_FIELD_EMPTY_SHELL}>
          <h1 className="font-display text-heading-m-m text-primary">Sales access is not provisioned.</h1>
          <Link href="/sales/signin" className="min-h-[44px] font-mono text-specimen uppercase text-primary">Sign in</Link>
        </section>
      );
    }
    notFound();
  }
  return (
    <>
      <SessionKeepAlive />
      <FieldApp brands={access.grants.map((grant) => grant.brand)} actorId={access.actorId} label={access.label} />
    </>
  );
}
