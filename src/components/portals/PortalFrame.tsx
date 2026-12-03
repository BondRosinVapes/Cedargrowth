import Link from 'next/link';
import type { ReactNode } from 'react';
import { CrmDeskFrame } from '@/app/admin/crm/CrmDeskFrame';
import { PORTAL_LABEL, PORTAL_PATH, type Portal } from '@/lib/portals/model';
import { builtPortals, type PortalAccess } from '@/lib/portals/access';
import { PortalSignOut } from './PortalSignOut';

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
      <header className="border-b border-hairline bg-clinical">
        <div className="mx-auto flex max-w-editorial flex-wrap items-center justify-between gap-3 px-page-margin-mobile py-4 md:px-page-margin">
          <div className="flex flex-col gap-1">
            <p className="font-sans text-eyebrow uppercase text-tertiary">CedarGrowth {PORTAL_LABEL[portal]}</p>
            <p className="font-mono text-specimen text-tertiary">{access.email ?? 'Signed in'}</p>
          </div>
          <nav aria-label="Portals" className="flex flex-wrap items-center gap-2">
            {builtPortals(access).map((item) => (
              <Link
                key={item}
                href={PORTAL_PATH[item]}
                aria-current={item === portal ? 'page' : undefined}
                className={`min-h-[44px] border px-3 py-3 font-mono text-specimen uppercase ${item === portal ? 'border-ink bg-ink text-inverse' : 'border-hairline text-primary'}`}
              >
                {PORTAL_LABEL[item]}
              </Link>
            ))}
            <PortalSignOut />
          </nav>
        </div>
      </header>
      <main className="mx-auto flex max-w-editorial flex-col gap-6 px-page-margin-mobile py-8 md:px-page-margin">
        <h1 className="font-display text-heading-m-m md:text-heading-m text-primary">{title}</h1>
        {children}
      </main>
    </CrmDeskFrame>
  );
}
