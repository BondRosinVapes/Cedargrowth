// Which portal a saved route belongs to. crm_field_routes has no portal
// column, so routes made in Marketing or Purchasing carry a label prefix, and
// routes owned by Marketing or Purchasing staff never show in Sales.

import { MARKETING_COORDINATOR_EMAILS, PURCHASING_EMAILS, normalizeEmail } from '@/lib/portals/model';

export const MARKETING_ROUTE_PREFIX = 'Marketing · ';
export const PURCHASING_ROUTE_PREFIX = 'Purchasing · ';

export function isMarketingRoute(route: { label: string; ownerEmail: string }): boolean {
  const owner = normalizeEmail(route.ownerEmail);
  return route.label.startsWith(MARKETING_ROUTE_PREFIX) || (owner !== null && MARKETING_COORDINATOR_EMAILS.includes(owner) && !route.label.startsWith(PURCHASING_ROUTE_PREFIX));
}

export function isPurchasingRoute(route: { label: string; ownerEmail: string }): boolean {
  const owner = normalizeEmail(route.ownerEmail);
  return route.label.startsWith(PURCHASING_ROUTE_PREFIX) || (owner !== null && PURCHASING_EMAILS.includes(owner) && !route.label.startsWith(MARKETING_ROUTE_PREFIX));
}

export function isOtherPortalRoute(route: { label: string; ownerEmail: string }): boolean {
  return isMarketingRoute(route) || isPurchasingRoute(route);
}
