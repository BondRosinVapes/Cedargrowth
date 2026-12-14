import Link from 'next/link';
import type { ReactNode } from 'react';
import { CrmDeskFrame } from '@/app/admin/crm/CrmDeskFrame';
import { PORTAL_LABEL, PORTAL_PATH, type Portal } from '@/lib/portals/model';
import { builtPortals, type PortalAccess } from '@/lib/portals/access';
import { PortalSignOut } from './PortalSignOut';
import { SessionKeepAlive } from './SessionKeepAlive';
import { PORTAL_HEADER_SHELL, PORTAL_MAIN_SHELL } from './shell';
import { TYPE } from '@/components/sales/look';

const FINE = '[@media(hover:hover)_and_(pointer:fine)]';

function portalSegmentClass(current: boolean): string {
  const base = `inline-flex min-h-[44px] w-full items-center justify-center rounded-pill px-1 text-center font-medium leading-none max-md:text-caption-m max-md:tracking-[0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar motion-safe:transition motion-safe:duration-hover md:w-auto md:px-4 md:text-body-s ${FINE}:active:translate-y-px`;
  return current
    ? `${base} bg-ink text-inverse shadow-card ${FINE}:hover:bg-cedar`
    : `${base} text-secondary ${FINE}:hover:bg-cedar/10 ${FINE}:hover:text-cedar ${FINE}:active:bg-cedar/20`;
}

// Shared chrome for the three portals. Shows only the portals the person holds.
// Server component; the inert-shell behavior comes from the existing desk frame.
export function PortalFrame({
  portal,
  access,
  title,
  children,
}: {
  portal: Portal;
  access: PortalAccess;
  title: string;
  children: ReactNode;
}) {
  const portals = builtPortals(access);
  return (
    <CrmDeskFrame>
      <SessionKeepAlive />
      <header className="border-b border-hairline/60 bg-clinical shadow-card">
        <div className={PORTAL_HEADER_SHELL}>
          <div className="flex w-full min-w-0 items-center justify-between gap-3 md:w-auto">
            <div className="min-w-0">
              <p className="font-sans text-eyebrow font-medium uppercase text-cedar max-md:text-eyebrow-m">CedarGrowth {PORTAL_LABEL[portal]}</p>
              <p className={`${TYPE.meta} truncate`}>{access.email ?? 'Signed in'}</p>
            </div>
            <div className="shrink-0 md:hidden">
              <PortalSignOut />
            </div>
          </div>
          <nav aria-label="Portals" className="flex w-full min-w-0 items-center gap-2 md:w-auto">
            <div
              className="grid w-full gap-1 rounded-tile bg-bone/50 p-1 md:flex md:w-auto md:items-center md:rounded-pill"
              style={{ gridTemplateColumns: `repeat(${portals.length}, minmax(0, 1fr))` }}
            >
              {portals.map((item) => (
                <Link
                  key={item}
                  href={PORTAL_PATH[item]}
                  aria-current={item === portal ? 'page' : undefined}
                  className={portalSegmentClass(item === portal)}
                >
                  {PORTAL_LABEL[item]}
                </Link>
              ))}
            </div>
            <div className="hidden md:block">
              <PortalSignOut />
            </div>
          </nav>
        </div>
      </header>
      <div className={PORTAL_MAIN_SHELL}>
        <h1 className="font-display text-heading-m-m font-medium leading-tight text-primary md:text-heading-m">{title}</h1>
        {children}
      </div>
    </CrmDeskFrame>
  );
}
