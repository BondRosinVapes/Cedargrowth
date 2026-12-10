'use client';

import { useEffect, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { canUseRequestTabs } from '@/lib/portals/model';
import { visibleHelpTabs, type HelpPanelTab } from '@/lib/sales/helpPanel';
import { PORTAL_TABS } from '@/lib/sales/portalModel';
import { BTN_BASE, BTN_PRIMARY, BTN_QUIET, TYPE } from './look';

const TAB_LABEL: Record<(typeof PORTAL_TABS)[number], string> = {
  today: 'Today',
  pipeline: 'Pipeline',
  accounts: 'Accounts',
  contacts: 'Contacts',
  priority: 'Priority',
  route: 'Route',
  samples: 'Samples',
  data: 'Vape data',
  prerolls: 'Pre-roll data',
};

type Turn = { role: 'user' | 'assistant'; text: string };
type Listed = { id: string; kind: string; title: string; area: string | null; status: string };

const field = 'flex min-h-[44px] w-full border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';

export function HelpChat({ email, isAdmin }: { email: string | null; isAdmin: boolean }) {
  const canRequest = canUseRequestTabs(email);
  const tabs = visibleHelpTabs(canRequest);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HelpPanelTab>(tabs[0]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState({ title: '', area: '', description: '' });
  const [upgrade, setUpgrade] = useState({ title: '', area: '', description: '' });
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [requests, setRequests] = useState<Listed[] | null>(null);

  useEffect(() => {
    if (!open || !isAdmin) return;
    let stop = false;
    void fetch('/api/sales/requests', { cache: 'no-store' })
      .then((res) => res.json())
      .then((body: { available?: boolean; requests?: Listed[] }) => {
        if (stop) return;
        setRequests(body.available && Array.isArray(body.requests) ? body.requests : null);
      })
      .catch(() => {
        if (!stop) setRequests(null);
      });
    return () => {
      stop = true;
    };
  }, [open, isAdmin, notice]);

  async function send(kind: 'search' | 'upgrade', title: string, description: string, area: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/sales/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' },
        body: JSON.stringify({ kind, title, description, area: area.trim() || null }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; reason?: string };
      if (res.ok && body.ok) {
        setNotice(typeof body.message === 'string' ? body.message : 'Sent.');
        if (kind === 'search') setSearch({ title: '', area: '', description: '' });
        else setUpgrade({ title: '', area: '', description: '' });
      } else {
        setNotice(typeof body.reason === 'string' ? body.reason : "Couldn't send, try again.");
      }
    } catch {
      setNotice("Couldn't send, try again.");
    }
    setBusy(false);
  }

  async function ask() {
    const text = question.trim();
    if (!text) return;
    const history = [...turns, { role: 'user' as const, text }];
    setTurns(history);
    setQuestion('');
    setBusy(true);
    try {
      const res = await fetch('/api/sales/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' },
        body: JSON.stringify({ messages: history.map((turn) => ({ role: turn.role, text: turn.text })) }),
      });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || type.includes('application/json')) {
        const body = (await res.json().catch(() => ({}))) as { reason?: string };
        setTurns((current) => [...current, { role: 'assistant', text: body.reason || 'Help chat is not set up yet.' }]);
      } else {
        const reader = res.body?.getReader();
        let answer = '';
        setTurns((current) => [...current, { role: 'assistant', text: '' }]);
        if (reader) {
          const decoder = new TextDecoder();
          while (true) {
            const step = await reader.read();
            if (step.done) break;
            answer += decoder.decode(step.value, { stream: true });
            const snapshot = answer;
            setTurns((current) => current.map((turn, index) => (index === current.length - 1 ? { role: 'assistant', text: snapshot } : turn)));
          }
        }
      }
    } catch {
      setTurns((current) => [...current, { role: 'assistant', text: 'Help chat is not set up yet.' }]);
    }
    setBusy(false);
  }

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[min(24rem,calc(100vw-2rem))] flex-col items-end gap-2">
      {open ? (
        <section role="dialog" aria-label="Portal help" className="pointer-events-auto flex max-h-[min(32rem,70vh)] w-full flex-col border border-hairline bg-clinical">
          <div className="flex items-center justify-between gap-3 border-b border-hairline px-3 py-2">
            <h2 className={TYPE.title}>Portal help</h2>
            <button type="button" className={`${BTN_BASE} ${BTN_QUIET}`} onClick={() => setOpen(false)} aria-label="Close help">
              <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              Close
            </button>
          </div>
          <div role="tablist" aria-label="Help sections" className="flex border-b border-hairline">
            {tabs.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={tab === item}
                className={`min-h-[44px] flex-1 px-1 py-2 text-center text-caption leading-tight ${tab === item ? 'bg-ink text-inverse' : 'text-secondary'}`}
                onClick={() => {
                  setTab(item);
                  setNotice(null);
                }}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
            {notice ? <p role="status" className={TYPE.bodyStrong}>{notice}</p> : null}
            {tab === 'Search Requests' ? (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send('search', search.title, search.description, search.area);
                }}
              >
                <label className={TYPE.label} htmlFor="help-search-title">What to search for</label>
                <input id="help-search-title" className={field} value={search.title} onChange={(event) => setSearch({ ...search, title: event.target.value })} />
                <label className={TYPE.label} htmlFor="help-search-area">Area or region (optional)</label>
                <input id="help-search-area" className={field} value={search.area} onChange={(event) => setSearch({ ...search, area: event.target.value })} />
                <label className={TYPE.label} htmlFor="help-search-details">Details</label>
                <textarea id="help-search-details" className={`${field} min-h-24`} value={search.description} onChange={(event) => setSearch({ ...search, description: event.target.value })} />
                <button type="submit" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={busy}>Send</button>
              </form>
            ) : null}
            {tab === 'CRM Upgrade Requests' ? (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send('upgrade', upgrade.title, upgrade.description, upgrade.area);
                }}
              >
                <label className={TYPE.label} htmlFor="help-upgrade-title">Title</label>
                <input id="help-upgrade-title" className={field} value={upgrade.title} onChange={(event) => setUpgrade({ ...upgrade, title: event.target.value })} />
                <label className={TYPE.label} htmlFor="help-upgrade-area">Tab or area (optional)</label>
                <select id="help-upgrade-area" className={field} value={upgrade.area} onChange={(event) => setUpgrade({ ...upgrade, area: event.target.value })}>
                  <option value="">No tab</option>
                  {PORTAL_TABS.map((id) => <option key={id} value={TAB_LABEL[id]}>{TAB_LABEL[id]}</option>)}
                </select>
                <label className={TYPE.label} htmlFor="help-upgrade-body">Description</label>
                <textarea id="help-upgrade-body" className={`${field} min-h-24`} value={upgrade.description} onChange={(event) => setUpgrade({ ...upgrade, description: event.target.value })} />
                <button type="submit" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={busy}>Send</button>
              </form>
            ) : null}
            {tab === 'CRM Questions' ? (
              <div className="flex flex-col gap-2">
                <ul className="flex flex-col gap-2">
                  {turns.map((turn, index) => (
                    <li key={`${turn.role}-${index}`} className={turn.role === 'user' ? TYPE.bodyStrong : TYPE.body}>{turn.text}</li>
                  ))}
                </ul>
                <label className={TYPE.label} htmlFor="help-question">Question</label>
                <textarea id="help-question" className={`${field} min-h-24`} value={question} onChange={(event) => setQuestion(event.target.value)} />
                <button type="button" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={busy} onClick={() => void ask()}>Ask</button>
              </div>
            ) : null}
            {isAdmin && requests ? (
              <div className="border-t border-hairline pt-3">
                <h3 className={TYPE.label}>Requests</h3>
                {requests.length === 0 ? <p className={TYPE.meta}>No requests yet.</p> : (
                  <ul className="mt-2 flex flex-col gap-2">
                    {requests.map((row) => (
                      <li key={row.id} className={TYPE.meta}>{row.kind === 'search' ? 'Search' : 'Upgrade'}: {row.title}{row.area ? ` (${row.area})` : ''}, {row.status}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      <button type="button" className={`${BTN_BASE} ${BTN_PRIMARY} pointer-events-auto`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <MessageCircle aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
        Help
      </button>
    </div>
  );
}
