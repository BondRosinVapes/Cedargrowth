'use client';

// Routes for the Marketing and Purchasing portals: build a day route from a
// drafted plan, then work through it. Each person sees only their own routes.

import { useCallback, useEffect, useState } from 'react';
import { BTN_BASE, BTN_OUTLINE, BTN_PRIMARY, BTN_QUIET, MODERN_LOOK, TYPE } from '@/components/sales/look';
import { PlanFileDrop } from '@/components/sales/PlanFileDrop';
import { mapsLinks } from '@/lib/sales/portalModel';

type Stop = { accountId: string; name: string; city: string | null; county?: string | null; address?: string | null; visited: boolean };
type RouteView = { id: string; routeOn: string; label: string; status: string; stops: Stop[] };

function todayIso(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function PlanRoutes({ listUrl, planUrl, stopWord, order, showTerms, editAddress = false }: { listUrl: string; planUrl: string; stopWord: string; order: string; showTerms: boolean; editAddress?: boolean }) {
  const [routes, setRoutes] = useState<RouteView[] | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [routeOn, setRouteOn] = useState(todayIso());
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(listUrl, { cache: 'no-store' });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; reason?: string; routes?: RouteView[] };
      if (body.ok && Array.isArray(body.routes)) {
        setRoutes(body.routes);
        setReason(null);
      } else {
        setRoutes([]);
        setReason(body.reason ?? 'Routes could not be read.');
      }
    } catch {
      setRoutes([]);
      setReason('Routes could not be read.');
    }
  }, [listUrl]);

  useEffect(() => {
    void load();
  }, [load]);

  async function edit(body: Record<string, unknown>, done: string) {
    const res = await fetch(listUrl, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' }, body: JSON.stringify(body) });
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean; reason?: string };
    setStatus(out.ok ? done : out.reason ?? 'Not saved.');
    await load();
  }

  const btn = BTN_BASE;
  const planned = (routes ?? []).filter((row) => row.status === 'planned');
  const finished = (routes ?? []).filter((row) => row.status === 'finished');
  return (
    <section className="flex flex-col gap-4">
      <h2 className={TYPE.title}>Routes</h2>
      <label className={`flex flex-col gap-1.5 ${TYPE.label}`}>
        Route date
        <input type="date" className={MODERN_LOOK.input} value={routeOn} onChange={(event) => setRouteOn(event.target.value || todayIso())} />
      </label>
      <PlanFileDrop endpoint={planUrl} routeOn={routeOn} stopWord={stopWord} order={order} showSales={false} showTerms={showTerms} onDone={load} />
      {status ? <p role="status" className={TYPE.body}>{status}</p> : null}
      {reason ? <p className={TYPE.meta}>{reason}</p> : null}
      {routes === null ? <p className={TYPE.meta}>Loading routes.</p> : null}
      {routes !== null && planned.length === 0 ? <p className={TYPE.meta}>No planned routes yet. Drop a plan to build one.</p> : null}
      {planned.map((route) => {
        const links = mapsLinks('', route.stops.map((stop) => ({ label: stop.name, address: stop.address ?? [stop.name, stop.city, 'NY'].filter(Boolean).join(', ') })));
        return (
          <div key={route.id} className="flex flex-col gap-2 rounded-card border border-hairline bg-clinical p-4">
            <p className={TYPE.bodyStrong}>{route.label}, {route.stops.filter((stop) => stop.visited).length} of {route.stops.length} visited</p>
            <div className="flex flex-wrap gap-2">
              {links.map((link) => <a key={link.part} className={`${btn} ${BTN_PRIMARY}`} href={link.href} target="_blank" rel="noreferrer">Open in Google Maps part {link.part}</a>)}
              <button type="button" className={`${btn} ${BTN_OUTLINE}`} onClick={() => void edit({ routeId: route.id, op: 'finish' }, 'Route finished')}>Finish route</button>
              <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => void edit({ routeId: route.id, op: 'delete' }, 'Route deleted')}>Delete</button>
            </div>
            <ol className="flex flex-col gap-2">
              {route.stops.map((stop, index) => (
                <li key={stop.accountId} className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
                  <span className={TYPE.body}>{index + 1}. {stop.name}{stop.city ? `, ${stop.city}` : ''}</span>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => void edit({ routeId: route.id, op: 'move', accountId: stop.accountId, direction: 'up' }, 'Stop moved')}>Up</button>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => void edit({ routeId: route.id, op: 'move', accountId: stop.accountId, direction: 'down' }, 'Stop moved')}>Down</button>
                  <button type="button" className={`${btn} ${stop.visited ? BTN_PRIMARY : BTN_QUIET}`} onClick={() => void edit({ routeId: route.id, op: 'visit', accountId: stop.accountId, visited: !stop.visited }, 'Visit updated')}>{stop.visited ? 'Visited' : 'Mark visited'}</button>
                  <button type="button" className={`${btn} ${BTN_QUIET}`} onClick={() => void edit({ routeId: route.id, op: 'remove', accountId: stop.accountId }, 'Stop removed')}>Remove</button>
                  {editAddress ? <AddressEdit stop={stop} onSave={(address, city) => edit({ routeId: route.id, op: 'address', accountId: stop.accountId, address, city }, 'Address saved')} /> : null}
                </li>
              ))}
            </ol>
          </div>
        );
      })}
      {finished.length ? (
        <section className="flex flex-col gap-2">
          <h3 className={TYPE.title}>Finished routes</h3>
          {finished.map((route) => (
            <p key={route.id} className={TYPE.meta}>{route.label}, {route.stops.filter((stop) => stop.visited).length} of {route.stops.length} visited</p>
          ))}
        </section>
      ) : null}
    </section>
  );
}

// The state list has no street address, so Purchasing adds one the first
// time a farm is on a route. It is kept for every later route.
function AddressEdit({ stop, onSave }: { stop: Stop; onSave: (address: string, city: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  if (!open) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className={TYPE.meta}>{stop.address ?? (stop.county ? `No address yet, ${stop.county} County` : 'No address yet')}</span>
        <button type="button" className={`${BTN_BASE} ${BTN_QUIET}`} onClick={() => setOpen(true)}>{stop.address ? 'Change address' : 'Add address'}</button>
      </span>
    );
  }
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); void onSave(address, city).then(() => setOpen(false)); }}>
      <input className={MODERN_LOOK.input} aria-label={`Street address for ${stop.name}`} placeholder="Street address" value={address} onChange={(event) => setAddress(event.target.value)} />
      <input className={MODERN_LOOK.input} aria-label={`City for ${stop.name}`} placeholder="City" value={city} onChange={(event) => setCity(event.target.value)} />
      <button type="submit" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={!address.trim()}>Save address</button>
      <button type="button" className={`${BTN_BASE} ${BTN_QUIET}`} onClick={() => setOpen(false)}>Cancel</button>
    </form>
  );
}
