// Store wiring for the Sales portal routes. Server only.
import { getCrmStore } from '@/lib/crm/store';
import { getPortalStore } from '@/lib/sales/portalStore';
import { e2eCreateAccount, e2ePortalStore } from '@/lib/sales/e2eWorld';

export function portalForRequest() {
  const e2e = e2ePortalStore();
  if (e2e) return { portal: e2e, createAccount: e2eCreateAccount() };
  return {
    portal: getPortalStore(),
    createAccount: async (input: { displayName: string; city: string | null; county: string | null; street: string | null; postalCode: string | null; assignedRep: string; actor: string; notes: string }) => {
      const crm = getCrmStore();
      const created = await crm.createAccount('cedargrowth', input.actor, {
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
