import Link from 'next/link';
import type { ReactNode } from 'react';
import { CrmDeskFrame } from '@/app/admin/crm/CrmDeskFrame';
import { PORTAL_LABEL, PORTAL_PATH, type Portal } from '@/lib/portals/model';
import { builtPortals, type PortalAccess } from '@/lib/portals/access';
import { PortalSignOut } from './PortalSignOut';
import { PORTAL_HEADER_SHELL, PORTAL_MAIN_SHELL } from './shell';
import { TYPE } from '@/components/sales/look';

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
  return (
    <CrmDeskFrame>
      <header className="border-b border-hairline/60 bg-clinical shadow-card">
        <div className={PORTAL_HEADER_SHELL}>
          <div className="flex flex-col gap-1">
            <p className="font-sans text-eyebrow font-medium uppercase text-cedar">CedarGrowth {PORTAL_LABEL[portal]}</p>
            <p className={TYPE.meta}>{access.email ?? 'Signed in'}</p>
          </div>
          <nav aria-label="Portals" className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-tile bg-bone/50 p-1 sm:rounded-pill">
              {builtPortals(access).map((item) => (
                <Link
                  key={item}
                  href={PORTAL_PATH[item]}
                  aria-current={item === portal ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] items-center rounded-pill px-3 py-2 text-body-s font-medium leading-none sm:px-4 active:translate-y-px motion-safe:transition motion-safe:duration-hover ${item === portal ? 'bg-ink text-inverse shadow-card hover:bg-cedar' : 'text-secondary hover:bg-cedar/10 hover:text-cedar active:bg-cedar/20'}`}
                >
                  {PORTAL_LABEL[item]}
                </Link>
              ))}
            </div>
            <PortalSignOut />
          </nav>
        </div>
      </header>
      <main className={PORTAL_MAIN_SHELL}>
        <h1 className="font-display text-heading-m-m font-medium leading-tight text-primary md:text-heading-m">{title}</h1>
        {children}
      </main>
    </CrmDeskFrame>
  );
}
