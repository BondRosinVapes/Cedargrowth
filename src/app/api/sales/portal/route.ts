import { getCrmStore } from '@/lib/crm/store';
import { handlePortalRead, handlePortalWrite } from '@/lib/sales/portalHandlers';
import { getPortalStore } from '@/lib/sales/portalStore';
import { runSales } from '@/lib/sales/route';
import { e2eCreateAccount, e2ePortalStore } from '@/lib/sales/e2eWorld';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function portalForRequest() {
  const e2e = e2ePortalStore();
  if (e2e) return { portal: e2e, createAccount: e2eCreateAccount() };
  return {
    portal: getPortalStore(),
    createAccount: async (input: { displayName: string; city: string | null; county: string | null; street: string | null; postalCode: string | null; assignedRep: string; notes: string }) => {
      const crm = getCrmStore();
      const created = await crm.createAccount('cedargrowth', input.assignedRep, {
        displayName: input.displayName,
        status: 'prospect',
        city: input.city,
        county: input.county,
        notes: input.notes,
        assignedRep: input.assignedRep,
      });
      if (created.state !== 'ok') return created;
      return { state: 'ok' as const, value: { id: created.value.id } };
    },
  };
}

export async function GET(request: Request) {
  return runSales(request, (ctx) => handlePortalRead({ ...ctx, ...portalForRequest() }));
}

export async function POST(request: Request) {
  return runSales(request, (ctx) => handlePortalWrite({ ...ctx, ...portalForRequest() }));
}
