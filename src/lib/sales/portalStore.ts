// Field data for the Sales portal: profiles, contacts, sample drops, routes,
// office days and logged activity. Service role only. When 0157 is not applied
// every call returns 'absent' and the page says so.

import { isPaymentTerms, type PaymentTerms } from './routePlanFile';
import { EMPTY_COMMERCIAL, type AccountCommercial } from './commercial';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crmStorageDetail } from '@/lib/crm/engine';
import type { StoreResult } from '@/lib/crm/store';
import { getSupabaseServerClient } from '@/lib/supabase';
import { isOpeningPackage, type FieldProfile, type OpeningPackage } from './portalModel';

export type PortalContact = {
  id: string;
  accountId: string | null;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  notes: string;
  isBuyer: boolean;
  createdBy: string;
};

export type ContactPatch = {
  accountId?: string | null;
  name?: string;
  title?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string;
  isBuyer?: boolean;
};

// Future contacts: stores kept for later. They are closed accounts whose notes
// carry FUTURE_TAG, so they stay out of every Sales list until restored.
export const FUTURE_TAG = '[Future contacts]';

export type FutureAccount = {
  id: string;
  displayName: string;
  city: string | null;
  county: string | null;
  licenseRef: string | null;
};

// Sales districts (0164): one rep per county.
export type Territory = { county: string; repEmail: string; assignedBy: string; assignedAt: string };

export type SampleLine = { product: string; units: number };

export type SampleDrop = {
  id: string;
  accountId: string;
  droppedOn: string;
  givenTo: string;
  lines: SampleLine[];
  notes: string;
  followUpOn: string | null;
  createdBy: string;
};

export type RouteStop = { accountId: string; visited: boolean; milesFromPrev?: number };

export type FieldRoute = {
  id: string;
  ownerEmail: string;
  kind: 'day' | 'week' | 'month';
  routeOn: string;
  label: string;
  startFrom: string;
  radiusMiles: number;
  returnToStart: boolean;
  miles: number | null;
  driveMinutes: number | null;
  status: 'planned' | 'finished' | 'cleared' | 'deleted';
  stops: RouteStop[];
};

export type FieldActivity = {
  id: string;
  accountId: string | null;
  kind: string;
  summary: string;
  note: string;
  happenedOn: string;
  actor: string;
  createdAt: string;
};

export type AccountCorePatch = {
  accountStage?: string | null;
  nextStep?: string | null;
  followUpOn?: string | null;
  notes?: string | null;
  city?: string | null;
  county?: string | null;
  street?: string | null;
  postalCode?: string | null;
  wave?: 1 | 2 | 3 | null;
  priority?: string | null;
  lastTouchAt?: string | null;
  lastTouchBy?: string | null;
};

export interface PortalStore {
  listProfiles(): Promise<StoreResult<FieldProfile[]>>;
  saveProfile(profile: FieldProfile, actor: string): Promise<StoreResult<boolean>>;
  listContacts(): Promise<StoreResult<PortalContact[]>>;
  saveContact(contact: Omit<PortalContact, 'id'> & { id?: string }): Promise<StoreResult<PortalContact>>;
  // Edits one contact in place (store link, name, role, phone, email, note,
  // buyer flag). The author (created_by) never changes. Optional so older
  // stores and test fakes keep working without it.
  updateContact?(id: string, patch: ContactPatch): Promise<StoreResult<PortalContact | null>>;
  listDrops(): Promise<StoreResult<SampleDrop[]>>;
  saveDrop(drop: Omit<SampleDrop, 'id'>): Promise<StoreResult<SampleDrop>>;
  listRoutes(): Promise<StoreResult<FieldRoute[]>>;
  saveRoute(route: FieldRoute): Promise<StoreResult<FieldRoute>>;
  listOffice(): Promise<StoreResult<{ ownerEmail: string; day: string }[]>>;
  setOffice(ownerEmail: string, day: string, on: boolean): Promise<StoreResult<boolean>>;
  listActivity(): Promise<StoreResult<FieldActivity[]>>;
  saveActivity(row: Omit<FieldActivity, 'id' | 'createdAt'>): Promise<StoreResult<FieldActivity>>;
  patchAccount(accountId: string, patch: AccountCorePatch, actor: string): Promise<StoreResult<boolean>>;
  // Optional so older stores and test fakes keep working without them.
  listFuture?(): Promise<StoreResult<FutureAccount[]>>;
  restoreFuture?(accountId: string, actor: string, today: string): Promise<StoreResult<boolean>>;
  listTerritories?(): Promise<StoreResult<Territory[]>>;
  assignTerritory?(repEmail: string, counties: string[], actor: string): Promise<StoreResult<number>>;
  unassignTerritory?(county: string, actor: string): Promise<StoreResult<number>>;
  // Payment terms per store (0166). Absent until 0166 is applied.
  listPaymentTerms?(): Promise<StoreResult<Map<string, PaymentTerms>>>;
  savePaymentTerms?(accountId: string, terms: PaymentTerms | null, actor: string): Promise<StoreResult<boolean>>;
  // Discount and wholesale price (0169), stored with payment terms.
  // 'terms_only' means the new columns are not applied yet and only payment terms were written.
  listCommercial?(): Promise<StoreResult<Map<string, AccountCommercial>>>;
  saveCommercial?(accountId: string, row: AccountCommercial, actor: string): Promise<StoreResult<'saved' | 'terms_only'>>;
}

// Keep the newest part of a note. Slicing from the front drops the line just added.
export function trimNotesTail(notes: string, max = 4000): string {
  return notes.length <= max ? notes : notes.slice(notes.length - max);
}

function failed<T>(error: { code?: string; message?: string } | null): StoreResult<T> {
  return crmStorageDetail(error) === 'schema_absent' ? { state: 'absent' } : { state: 'unavailable' };
}

function columnMissing(error: { code?: string; message?: string } | null): boolean {
  return crmStorageDetail(error) === 'schema_absent' || error?.code === 'PGRST204';
}

function ok<T>(value: T): StoreResult<T> {
  return { state: 'ok', value };
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function lines(value: unknown): SampleLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const product = str(row.product);
    const units = typeof row.units === 'number' ? row.units : Number(row.units);
    if (!product || !Number.isFinite(units)) return [];
    return [{ product, units }];
  });
}

function stops(value: unknown): RouteStop[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const accountId = str(row.accountId) ?? str(row.account_id);
    if (!accountId) return [];
    return [{ accountId, visited: row.visited === true, milesFromPrev: typeof row.milesFromPrev === 'number' ? row.milesFromPrev : undefined }];
  });
}

export class MemoryPortalStore implements PortalStore {
  profiles: FieldProfile[] = [];
  contacts: PortalContact[] = [];
  drops: SampleDrop[] = [];
  routes: FieldRoute[] = [];
  office: { ownerEmail: string; day: string }[] = [];
  activity: FieldActivity[] = [];
  patches: { accountId: string; patch: AccountCorePatch; actor: string }[] = [];

  async listProfiles() { return { state: 'ok' as const, value: this.profiles }; }
  async saveProfile(profile: FieldProfile) {
    this.profiles = this.profiles.filter((row) => row.accountId !== profile.accountId).concat(profile);
    return { state: 'ok' as const, value: true };
  }
  async listContacts() { return { state: 'ok' as const, value: this.contacts }; }
  async saveContact(contact: Omit<PortalContact, 'id'> & { id?: string }) {
    const row = { ...contact, id: contact.id ?? crypto.randomUUID() };
    this.contacts = this.contacts.filter((item) => item.id !== row.id).concat(row);
    return { state: 'ok' as const, value: row };
  }
  async updateContact(id: string, patch: ContactPatch) {
    const found = this.contacts.find((item) => item.id === id);
    if (!found) return { state: 'ok' as const, value: null };
    const next: PortalContact = { ...found };
    if (patch.accountId !== undefined) next.accountId = patch.accountId;
    if (patch.name !== undefined) next.name = patch.name;
    if (patch.title !== undefined) next.title = patch.title;
    if (patch.email !== undefined) next.email = patch.email;
    if (patch.phone !== undefined) next.phone = patch.phone;
    if (patch.notes !== undefined) next.notes = patch.notes;
    if (patch.isBuyer !== undefined) next.isBuyer = patch.isBuyer;
    this.contacts = this.contacts.map((item) => (item.id === id ? next : item));
    return { state: 'ok' as const, value: next };
  }

  async listDrops() { return { state: 'ok' as const, value: this.drops }; }
  async saveDrop(drop: Omit<SampleDrop, 'id'>) {
    const row = { ...drop, id: crypto.randomUUID() };
    this.drops = this.drops.concat(row);
    return { state: 'ok' as const, value: row };
  }
  async listRoutes() { return { state: 'ok' as const, value: this.routes.filter((row) => row.status !== 'deleted') }; }
  async saveRoute(route: FieldRoute) {
    const existing = this.routes.find((row) => row.id === route.id);
    this.routes = existing ? this.routes.map((row) => (row.id === route.id ? route : row)) : this.routes.concat(route);
    return { state: 'ok' as const, value: route };
  }
  async listOffice() { return { state: 'ok' as const, value: this.office }; }
  async setOffice(ownerEmail: string, day: string, on: boolean) {
    this.office = this.office.filter((row) => !(row.ownerEmail === ownerEmail && row.day === day));
    if (on) this.office.push({ ownerEmail, day });
    return { state: 'ok' as const, value: true };
  }
  async listActivity() { return { state: 'ok' as const, value: this.activity }; }
  async saveActivity(row: Omit<FieldActivity, 'id' | 'createdAt'>) {
    const saved = { ...row, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    this.activity = [saved, ...this.activity];
    return { state: 'ok' as const, value: saved };
  }
  async patchAccount(accountId: string, patch: AccountCorePatch, actor: string) {
    this.patches.push({ accountId, patch, actor });
    return { state: 'ok' as const, value: true };
  }
  future: FutureAccount[] = [];
  restored: { accountId: string; actor: string }[] = [];
  async listFuture() { return { state: 'ok' as const, value: this.future }; }
  territories: Territory[] = [];
  async listTerritories() { return { state: 'ok' as const, value: this.territories }; }
  paymentTerms = new Map<string, PaymentTerms>();
  commercial = new Map<string, AccountCommercial>();
  async listPaymentTerms() { return { state: 'ok' as const, value: this.paymentTerms }; }
  async savePaymentTerms(accountId: string, terms: PaymentTerms | null) {
    const prev = this.commercial.get(accountId) ?? { ...EMPTY_COMMERCIAL };
    await this.saveCommercial(accountId, { ...prev, paymentTerms: terms }, 'memory');
    return { state: 'ok' as const, value: true };
  }
  async listCommercial() { return { state: 'ok' as const, value: this.commercial }; }
  async saveCommercial(accountId: string, row: AccountCommercial, _actor: string) {
    const empty = row.paymentTerms === null && row.discountPercent === null && row.wholesalePriceCents === null;
    if (empty) this.commercial.delete(accountId);
    else this.commercial.set(accountId, { ...row });
    if (row.paymentTerms) this.paymentTerms.set(accountId, row.paymentTerms);
    else this.paymentTerms.delete(accountId);
    return { state: 'ok' as const, value: 'saved' as const };
  }
  async assignTerritory(repEmail: string, counties: string[], actor: string) {
    this.territories = this.territories.filter((row) => !counties.includes(row.county))
      .concat(counties.map((county) => ({ county, repEmail, assignedBy: actor, assignedAt: '2026-12-10T00:00:00Z' })));
    return { state: 'ok' as const, value: counties.length };
  }
  async unassignTerritory(county: string) {
    const before = this.territories.length;
    this.territories = this.territories.filter((row) => row.county !== county);
    return { state: 'ok' as const, value: before - this.territories.length };
  }
  async restoreFuture(accountId: string, actor: string) {
    const found = this.future.some((row) => row.id === accountId);
    if (found) {
      this.future = this.future.filter((row) => row.id !== accountId);
      this.restored.push({ accountId, actor });
    }
    return { state: 'ok' as const, value: found };
  }
}

export class SupabasePortalStore implements PortalStore {
  private readonly db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.db = db;
  }

  async listProfiles() {
    const { data, error } = await this.db.from('crm_account_field').select('account_id,website,opening_package,buyer_name,store_phone,store_email,license_name,is_chain').eq('brand', 'cedargrowth').limit(20000);
    if (error || !data) return failed<FieldProfile[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map((row) => ({
      accountId: String(row.account_id),
      website: str(row.website),
      openingPackage: isOpeningPackage(row.opening_package) ? row.opening_package : null,
      buyerName: str(row.buyer_name),
      storePhone: str(row.store_phone),
      storeEmail: str(row.store_email),
      licenseName: str(row.license_name),
      isChain: row.is_chain === true,
    })) };
  }

  async saveProfile(profile: FieldProfile, actor: string) {
    const { error } = await this.db.from('crm_account_field').upsert({
      account_id: profile.accountId,
      brand: 'cedargrowth',
      website: profile.website,
      opening_package: profile.openingPackage,
      buyer_name: profile.buyerName,
      store_phone: profile.storePhone,
      store_email: profile.storeEmail,
      license_name: profile.licenseName,
      is_chain: profile.isChain,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'account_id' });
    if (error) return failed<boolean>(error);
    return { state: 'ok' as const, value: true };
  }

  async listContacts() {
    const { data, error } = await this.db.from('crm_portal_contacts').select('id,account_id,name,title,email,phone,notes,is_buyer,created_by').eq('brand', 'cedargrowth').order('created_at', { ascending: false }).limit(5000);
    if (error || !data) return failed<PortalContact[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map(mapContact) };
  }

  async saveContact(contact: Omit<PortalContact, 'id'> & { id?: string }) {
    const { data, error } = await this.db.from('crm_portal_contacts').insert({
      brand: 'cedargrowth',
      account_id: contact.accountId,
      name: contact.name,
      title: contact.title,
      email: contact.email,
      phone: contact.phone,
      notes: contact.notes,
      is_buyer: contact.isBuyer,
      created_by: contact.createdBy,
    }).select('id,account_id,name,title,email,phone,notes,is_buyer,created_by').maybeSingle();
    if (error || !data) return failed<PortalContact>(error);
    return { state: 'ok' as const, value: mapContact(data as Record<string, unknown>) };
  }

  async updateContact(id: string, patch: ContactPatch) {
    const row: Record<string, unknown> = {};
    if (patch.accountId !== undefined) row.account_id = patch.accountId;
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.title !== undefined) row.title = patch.title;
    if (patch.email !== undefined) row.email = patch.email;
    if (patch.phone !== undefined) row.phone = patch.phone;
    if (patch.notes !== undefined) row.notes = patch.notes;
    if (patch.isBuyer !== undefined) row.is_buyer = patch.isBuyer;
    const { data, error } = await this.db.from('crm_portal_contacts').update(row).eq('id', id).eq('brand', 'cedargrowth').select('id,account_id,name,title,email,phone,notes,is_buyer,created_by').maybeSingle();
    if (error) return failed<PortalContact | null>(error);
    return { state: 'ok' as const, value: data ? mapContact(data as Record<string, unknown>) : null };
  }

  async listDrops() {
    const { data, error } = await this.db.from('crm_sample_drops').select('id,account_id,dropped_on,given_to,lines,notes,follow_up_on,created_by').eq('brand', 'cedargrowth').order('dropped_on', { ascending: false }).limit(5000);
    if (error || !data) return failed<SampleDrop[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map(mapDrop) };
  }

  async saveDrop(drop: Omit<SampleDrop, 'id'>) {
    const { data, error } = await this.db.from('crm_sample_drops').insert({
      brand: 'cedargrowth',
      account_id: drop.accountId,
      dropped_on: drop.droppedOn,
      given_to: drop.givenTo,
      lines: drop.lines,
      notes: drop.notes,
      follow_up_on: drop.followUpOn,
      created_by: drop.createdBy,
    }).select('id,account_id,dropped_on,given_to,lines,notes,follow_up_on,created_by').maybeSingle();
    if (error || !data) return failed<SampleDrop>(error);
    return { state: 'ok' as const, value: mapDrop(data as Record<string, unknown>) };
  }

  async listRoutes() {
    const { data, error } = await this.db.from('crm_field_routes').select('id,owner_email,kind,route_on,label,start_from,radius_miles,return_to_start,miles,drive_minutes,status,stops').eq('brand', 'cedargrowth').neq('status', 'deleted').order('route_on', { ascending: false }).limit(500);
    if (error || !data) return failed<FieldRoute[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map(mapRoute) };
  }

  async saveRoute(route: FieldRoute) {
    const row = {
      id: route.id,
      brand: 'cedargrowth',
      owner_email: route.ownerEmail,
      kind: route.kind,
      route_on: route.routeOn,
      label: route.label,
      start_from: route.startFrom,
      radius_miles: route.radiusMiles,
      return_to_start: route.returnToStart,
      miles: route.miles,
      drive_minutes: route.driveMinutes,
      status: route.status,
      stops: route.stops,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await this.db.from('crm_field_routes').upsert(row, { onConflict: 'id' }).select('id,owner_email,kind,route_on,label,start_from,radius_miles,return_to_start,miles,drive_minutes,status,stops').maybeSingle();
    if (error || !data) return failed<FieldRoute>(error);
    return { state: 'ok' as const, value: mapRoute(data as Record<string, unknown>) };
  }

  async listOffice() {
    const { data, error } = await this.db.from('crm_office_days').select('owner_email,day,active').eq('brand', 'cedargrowth').eq('active', true).limit(500);
    if (error || !data) return failed<{ ownerEmail: string; day: string }[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map((row) => ({ ownerEmail: String(row.owner_email), day: String(row.day).slice(0, 10) })) };
  }

  async setOffice(ownerEmail: string, day: string, on: boolean) {
    const { error } = await this.db.from('crm_office_days').upsert({ brand: 'cedargrowth', owner_email: ownerEmail, day, active: on }, { onConflict: 'owner_email,day' });
    if (error) return failed<boolean>(error);
    return { state: 'ok' as const, value: true };
  }

  async listActivity() {
    const { data, error } = await this.db.from('crm_field_activity').select('id,account_id,kind,summary,note,happened_on,actor,created_at').eq('brand', 'cedargrowth').order('created_at', { ascending: false }).limit(200);
    if (error || !data) return failed<FieldActivity[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map(mapActivity) };
  }

  async saveActivity(row: Omit<FieldActivity, 'id' | 'createdAt'>) {
    const { data, error } = await this.db.from('crm_field_activity').insert({
      brand: 'cedargrowth',
      account_id: row.accountId,
      kind: row.kind,
      summary: row.summary,
      note: row.note,
      happened_on: row.happenedOn,
      actor: row.actor,
    }).select('id,account_id,kind,summary,note,happened_on,actor,created_at').maybeSingle();
    if (error || !data) return failed<FieldActivity>(error);
    return { state: 'ok' as const, value: mapActivity(data as Record<string, unknown>) };
  }

  async listPaymentTerms() {
    const { data, error } = await this.db.from('crm_account_field').select('account_id,payment_terms').eq('brand', 'cedargrowth').not('payment_terms', 'is', null).limit(20000);
    if (error || !data) return failed<Map<string, PaymentTerms>>(error);
    const out = new Map<string, PaymentTerms>();
    for (const row of data as Record<string, unknown>[]) if (isPaymentTerms(row.payment_terms)) out.set(String(row.account_id), row.payment_terms);
    return { state: 'ok' as const, value: out };
  }

  async savePaymentTerms(accountId: string, terms: PaymentTerms | null, actor: string) {
    const { error } = await this.db.from('crm_account_field').upsert({
      account_id: accountId,
      brand: 'cedargrowth',
      payment_terms: terms,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'account_id' });
    if (error) return failed<boolean>(error);
    return { state: 'ok' as const, value: true };
  }

  async listCommercial() {
    const { data, error } = await this.db.from('crm_account_field').select('account_id,payment_terms,discount_percent,wholesale_price_cents').eq('brand', 'cedargrowth').limit(20000);
    if (error) return columnMissing(error) ? { state: 'absent' as const } : failed<Map<string, AccountCommercial>>(error);
    const out = new Map<string, AccountCommercial>();
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      const discount = row.discount_percent === null || row.discount_percent === undefined ? null : Number(row.discount_percent);
      const cents = row.wholesale_price_cents === null || row.wholesale_price_cents === undefined ? null : Number(row.wholesale_price_cents);
      out.set(String(row.account_id), {
        paymentTerms: isPaymentTerms(row.payment_terms) ? row.payment_terms : null,
        discountPercent: discount !== null && Number.isFinite(discount) ? discount : null,
        wholesalePriceCents: cents !== null && Number.isFinite(cents) ? cents : null,
      });
    }
    return { state: 'ok' as const, value: out };
  }

  async saveCommercial(accountId: string, row: AccountCommercial, actor: string) {
    const stamp = new Date().toISOString();
    const full = await this.db.from('crm_account_field').upsert({
      account_id: accountId,
      brand: 'cedargrowth',
      payment_terms: row.paymentTerms,
      discount_percent: row.discountPercent,
      wholesale_price_cents: row.wholesalePriceCents,
      updated_by: actor,
      updated_at: stamp,
    }, { onConflict: 'account_id' });
    if (!full.error) return { state: 'ok' as const, value: 'saved' as const };
    if (!columnMissing(full.error)) return failed<'saved' | 'terms_only'>(full.error);
    const terms = await this.savePaymentTerms(accountId, row.paymentTerms, actor);
    if (terms.state !== 'ok') return terms.state === 'absent' ? { state: 'absent' as const } : { state: 'unavailable' as const };
    return { state: 'ok' as const, value: 'terms_only' as const };
  }

  async listTerritories() {
    const { data, error } = await this.db.from('crm_rep_territories').select('county,rep_email,assigned_by,assigned_at').eq('brand', 'cedargrowth').order('county').limit(200);
    if (error || !data) return failed<Territory[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map((row) => ({
      county: String(row.county ?? ''),
      repEmail: String(row.rep_email ?? ''),
      assignedBy: String(row.assigned_by ?? ''),
      assignedAt: String(row.assigned_at ?? ''),
    })) };
  }

  async assignTerritory(repEmail: string, counties: string[], actor: string) {
    const { data, error } = await this.db.rpc('crm_assign_territory', { p_rep: repEmail, p_counties: counties, p_actor: actor });
    if (error) return error.code === 'P0001' ? { state: 'rejected' as const } : failed<number>(error);
    return { state: 'ok' as const, value: typeof data === 'number' ? data : Number(data) || 0 };
  }

  async unassignTerritory(county: string, actor: string) {
    const { data, error } = await this.db.rpc('crm_unassign_territory', { p_county: county, p_actor: actor });
    if (error) return error.code === 'P0001' ? { state: 'rejected' as const } : failed<number>(error);
    return { state: 'ok' as const, value: typeof data === 'number' ? data : Number(data) || 0 };
  }

  async listFuture() {
    const { data, error } = await this.db.from('crm_accounts').select('id,display_name,city,county,license_ref')
      .eq('brand', 'cedargrowth').eq('status', 'closed').ilike('notes', `%${FUTURE_TAG}%`).order('display_name').limit(5000);
    if (error || !data) return failed<FutureAccount[]>(error);
    return { state: 'ok' as const, value: (data as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      displayName: String(row.display_name ?? ''),
      city: str(row.city),
      county: str(row.county),
      licenseRef: str(row.license_ref),
    })) };
  }

  // Moves one Future contacts store back to the working list (prospect). The
  // tag line stays in the notes as history; the status is what the lists use.
  async restoreFuture(accountId: string, actor: string, today: string) {
    const { data: found, error: readError } = await this.db.from('crm_accounts').select('id,notes')
      .eq('id', accountId).eq('brand', 'cedargrowth').eq('status', 'closed').ilike('notes', `%${FUTURE_TAG}%`).maybeSingle();
    if (readError) return failed<boolean>(readError);
    if (!found) return { state: 'ok' as const, value: false };
    const notes = trimNotesTail(`${String((found as Record<string, unknown>).notes ?? '')}\n[${today}] Moved from Future contacts to the working list by ${actor}.`);
    const { error } = await this.db.from('crm_accounts').update({ status: 'prospect', notes, updated_by: actor })
      .eq('id', accountId).eq('brand', 'cedargrowth').eq('status', 'closed');
    if (error) return failed<boolean>(error);
    return { state: 'ok' as const, value: true };
  }

  async patchAccount(accountId: string, patch: AccountCorePatch, actor: string) {
    const row: Record<string, unknown> = { updated_by: actor };
    if (patch.accountStage !== undefined) {
      row.account_stage = patch.accountStage;
      row.stage_changed_at = new Date().toISOString();
    }
    if (patch.nextStep !== undefined) row.next_step = patch.nextStep;
    if (patch.followUpOn !== undefined) row.follow_up_on = patch.followUpOn;
    if (patch.notes !== undefined) row.notes = patch.notes ?? '';
    if (patch.city !== undefined) row.city = patch.city;
    if (patch.county !== undefined) row.county = patch.county;
    if (patch.street !== undefined) row.street = patch.street;
    if (patch.postalCode !== undefined) row.postal_code = patch.postalCode;
    if (patch.lastTouchAt !== undefined) row.last_touch_at = patch.lastTouchAt;
    if (patch.lastTouchBy !== undefined) row.last_touch_by = patch.lastTouchBy;
    const { error } = await this.db.from('crm_accounts').update(row).eq('id', accountId).eq('brand', 'cedargrowth');
    if (error) return failed<boolean>(error);
    return { state: 'ok' as const, value: true };
  }
}

function mapContact(row: Record<string, unknown>): PortalContact {
  return {
    id: String(row.id),
    accountId: str(row.account_id),
    name: String(row.name ?? ''),
    title: str(row.title),
    email: str(row.email),
    phone: str(row.phone),
    notes: typeof row.notes === 'string' ? row.notes : '',
    isBuyer: row.is_buyer === true,
    createdBy: String(row.created_by ?? ''),
  };
}

function mapDrop(row: Record<string, unknown>): SampleDrop {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    droppedOn: String(row.dropped_on).slice(0, 10),
    givenTo: String(row.given_to ?? ''),
    lines: lines(row.lines),
    notes: typeof row.notes === 'string' ? row.notes : '',
    followUpOn: str(row.follow_up_on)?.slice(0, 10) ?? null,
    createdBy: String(row.created_by ?? ''),
  };
}

function mapRoute(row: Record<string, unknown>): FieldRoute {
  const kind = row.kind === 'week' || row.kind === 'month' ? row.kind : 'day';
  const status = row.status === 'finished' || row.status === 'cleared' || row.status === 'deleted' ? row.status : 'planned';
  return {
    id: String(row.id),
    ownerEmail: String(row.owner_email ?? ''),
    kind,
    routeOn: String(row.route_on).slice(0, 10),
    label: String(row.label ?? ''),
    startFrom: String(row.start_from ?? ''),
    radiusMiles: typeof row.radius_miles === 'number' ? row.radius_miles : Number(row.radius_miles) || 40,
    returnToStart: row.return_to_start === true,
    miles: typeof row.miles === 'number' ? row.miles : row.miles === null ? null : Number(row.miles),
    driveMinutes: typeof row.drive_minutes === 'number' ? row.drive_minutes : row.drive_minutes === null ? null : Number(row.drive_minutes),
    status,
    stops: stops(row.stops),
  };
}

function mapActivity(row: Record<string, unknown>): FieldActivity {
  return {
    id: String(row.id),
    accountId: str(row.account_id),
    kind: String(row.kind ?? 'note'),
    summary: String(row.summary ?? ''),
    note: typeof row.note === 'string' ? row.note : '',
    happenedOn: String(row.happened_on ?? '').slice(0, 10),
    actor: String(row.actor ?? ''),
    createdAt: String(row.created_at ?? ''),
  };
}

const ABSENT: PortalStore = new Proxy({} as PortalStore, { get: () => async () => ({ state: 'absent' as const }) });

export function getPortalStore(): PortalStore {
  const client = getSupabaseServerClient();
  if (!client) return ABSENT;
  return new SupabasePortalStore(client);
}

export type { OpeningPackage };
