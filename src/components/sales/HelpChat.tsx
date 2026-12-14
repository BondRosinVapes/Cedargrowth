'use client';

import { useEffect, useState } from 'react';
import { MessageCircle, Paperclip, X } from 'lucide-react';
import { canDropFiles, canRequestUpgrade } from '@/lib/portals/model';
import { FILE_MAX_BYTES, FILES_PER_REQUEST } from '@/lib/sales/requestFileLimits';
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
  future: 'Future contacts',
  salespeople: 'Salespeople',
};

type Turn = { role: 'user' | 'assistant'; text: string };
type Listed = { id: string; kind: string; title: string; area: string | null; portal?: ChatPortalId | null; status: string; files?: { id: string; name: string; sizeBytes: number }[] };

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Drop zone plus a picker. Files over 3 MB are refused here, before sending.
function FileDrop({ id, files, onChange, onNotice }: { id: string; files: File[]; onChange: (files: File[]) => void; onNotice: (text: string) => void }) {
  const [over, setOver] = useState(false);
  function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    const big: string[] = [];
    for (const file of Array.from(list)) {
      if (file.size > FILE_MAX_BYTES) big.push(file.name);
      else if (next.length < FILES_PER_REQUEST) next.push(file);
    }
    if (big.length) onNotice(`Over 3 MB, not added: ${big.join(', ')}. Put large files in Google Drive and paste the link in the details.`);
    else if (files.length + list.length > FILES_PER_REQUEST) onNotice(`Up to ${FILES_PER_REQUEST} files per request.`);
    onChange(next);
  }
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        data-testid={`${id}-drop`}
        className={`flex min-h-[64px] cursor-pointer flex-col items-center justify-center gap-1 border border-dashed px-3 py-3 text-center text-body-s ${over ? 'border-ink bg-bone' : 'border-hairline'}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          add(event.dataTransfer.files);
        }}
      >
        <Paperclip aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
        <span>Drop a Word, Excel, PDF or other file here, or click to choose</span>
        <span className={TYPE.meta}>Up to {FILES_PER_REQUEST} files, 3 MB each</span>
      </label>
      <input id={id} type="file" multiple className="sr-only" onChange={(event) => { add(event.target.files); event.target.value = ''; }} />
      {files.length ? (
        <ul className="flex flex-col gap-1">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className={`flex items-center justify-between gap-2 ${TYPE.meta}`}>
              <span className="truncate">{file.name} ({sizeLabel(file.size)})</span>
              <button type="button" className={`${BTN_BASE} ${BTN_QUIET}`} onClick={() => onChange(files.filter((_, i) => i !== index))} aria-label={`Remove ${file.name}`}>
                <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const field = 'flex min-h-[44px] w-full border border-hairline bg-clinical px-3 py-2 text-body-s text-primary';

type ChatPortalId = 'sales' | 'purchasing' | 'marketing' | 'admin';
const CHAT_PORTAL_IDS: readonly ChatPortalId[] = ['sales', 'purchasing', 'marketing', 'admin'];
const CHAT_PORTAL_NAME: Record<ChatPortalId, string> = { sales: 'Sales', purchasing: 'Purchasing', marketing: 'Marketing', admin: 'Admin' };

export function HelpChat({ email, isAdmin, portal = 'sales' }: { email: string | null; isAdmin: boolean; portal?: ChatPortalId }) {
  // Search Requests: anyone on the portal. CRM Upgrade Requests: the portal's
  // own list (Sales: Nick; Purchasing: Ben and Thomas; Marketing: Robyn and
  // Torrie) and admins, who can pick any portal. The server checks again.
  const canRequest = true;
  const canUpgrade = canRequestUpgrade({ isAdmin, email }, portal);
  const [upgradePortal, setUpgradePortal] = useState<ChatPortalId>(portal);
  const canDrop = canDropFiles(email);
  const tabs = visibleHelpTabs(canRequest, canUpgrade);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HelpPanelTab>(tabs[0]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState({ title: '', area: '', description: '' });
  const [upgrade, setUpgrade] = useState({ title: '', area: '', description: '' });
  const [question, setQuestion] = useState('');
  const [searchFiles, setSearchFiles] = useState<File[]>([]);
  const [upgradeFiles, setUpgradeFiles] = useState<File[]>([]);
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

  async function attach(requestId: string, files: File[]): Promise<string[]> {
    const failed: string[] = [];
    for (const file of files) {
      try {
        const res = await fetch('/api/sales/requests/files', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' },
          body: JSON.stringify({ requestId, name: file.name, type: file.type, data: await toBase64(file) }),
        });
        if (!res.ok) failed.push(file.name);
      } catch {
        failed.push(file.name);
      }
    }
    return failed;
  }

  async function send(kind: 'search' | 'upgrade', title: string, description: string, area: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/sales/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' },
        body: JSON.stringify({ kind, title, description, area: area.trim() || null, portal: kind === 'upgrade' ? upgradePortal : portal }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; reason?: string; requestId?: string | null };
      if (res.ok && body.ok) {
        const files = kind === 'search' ? searchFiles : upgradeFiles;
        let message = typeof body.message === 'string' ? body.message : 'Sent.';
        if ((kind === 'upgrade' || canDrop) && files.length) {
          if (!body.requestId) message = `${message} The files were not attached. Send them again in a new request.`;
          else {
            const failed = await attach(body.requestId, files);
            const done = files.length - failed.length;
            message = `${message} ${done} of ${files.length} file${files.length === 1 ? '' : 's'} attached.${failed.length ? ` Not attached: ${failed.join(', ')}.` : ''}`;
          }
        }
        setNotice(message);
        if (kind === 'search') {
          setSearch({ title: '', area: '', description: '' });
          setSearchFiles([]);
        } else {
          setUpgrade({ title: '', area: '', description: '' });
          setUpgradeFiles([]);
        }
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
        body: JSON.stringify({ portal, messages: history.map((turn) => ({ role: turn.role, text: turn.text })) }),
      });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || type.includes('application/json')) {
        const body = (await res.json().catch(() => ({}))) as { reason?: string };
        setTurns((current) => [...current, { role: 'assistant', text: body.reason || 'Chat is not set up yet.' }]);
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
      setTurns((current) => [...current, { role: 'assistant', text: 'Chat is not set up yet.' }]);
    }
    setBusy(false);
  }

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[min(24rem,calc(100vw-2rem))] flex-col items-end gap-2">
      {open ? (
        <section role="dialog" aria-label="Portal chat" className="pointer-events-auto flex max-h-[min(32rem,70vh)] w-full flex-col rounded-card border border-hairline bg-clinical">
          <div className="flex items-center justify-between gap-3 border-b border-hairline px-3 py-2">
            <h2 className={TYPE.title}>Chat</h2>
            <button type="button" className={`${BTN_BASE} ${BTN_QUIET}`} onClick={() => setOpen(false)} aria-label="Close chat">
              <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
              Close
            </button>
          </div>
          <div role="tablist" aria-label="Chat sections" className="flex border-b border-hairline">
            {tabs.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={tab === item}
                className={`min-h-[44px] flex-1 rounded-tile px-1 py-2 text-center text-caption leading-tight ${tab === item ? 'bg-ink text-inverse' : 'text-secondary'}`}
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
                {canDrop ? <FileDrop id="help-search-files" files={searchFiles} onChange={setSearchFiles} onNotice={setNotice} /> : null}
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
                {isAdmin ? (
                  <>
                    <label className={TYPE.label} htmlFor="help-upgrade-portal">Portal</label>
                    <select id="help-upgrade-portal" className={field} value={upgradePortal} onChange={(event) => { setUpgradePortal(event.target.value as ChatPortalId); setUpgrade({ ...upgrade, area: '' }); }}>
                      {CHAT_PORTAL_IDS.map((id) => <option key={id} value={id}>{CHAT_PORTAL_NAME[id]}</option>)}
                    </select>
                  </>
                ) : (
                  <p className={TYPE.meta}>For the {CHAT_PORTAL_NAME[portal]} portal.</p>
                )}
                <label className={TYPE.label} htmlFor="help-upgrade-area">Tab or area (optional)</label>
                {upgradePortal === 'sales' ? (
                  <select id="help-upgrade-area" className={field} value={upgrade.area} onChange={(event) => setUpgrade({ ...upgrade, area: event.target.value })}>
                    <option value="">No tab</option>
                    {PORTAL_TABS.map((id) => <option key={id} value={TAB_LABEL[id]}>{TAB_LABEL[id]}</option>)}
                  </select>
                ) : (
                  <input id="help-upgrade-area" className={field} value={upgrade.area} onChange={(event) => setUpgrade({ ...upgrade, area: event.target.value })} />
                )}
                <label className={TYPE.label} htmlFor="help-upgrade-body">Description</label>
                <textarea id="help-upgrade-body" className={`${field} min-h-24`} value={upgrade.description} onChange={(event) => setUpgrade({ ...upgrade, description: event.target.value })} />
                <FileDrop id="help-upgrade-files" files={upgradeFiles} onChange={setUpgradeFiles} onNotice={setNotice} />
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
                      <li key={row.id} className={TYPE.meta}>
                        {row.portal ? `${CHAT_PORTAL_NAME[row.portal]} ${row.kind === 'search' ? 'search' : 'upgrade'}` : row.kind === 'search' ? 'Search' : 'Upgrade'}: {row.title}{row.area ? ` (${row.area})` : ''}, {row.status}
                        {row.files?.length ? (
                          <span className="mt-1 flex flex-col">
                            {row.files.map((file) => (
                              <a key={file.id} className="underline" href={`/api/sales/requests/files?id=${encodeURIComponent(file.id)}`} download>
                                {file.name} ({sizeLabel(file.sizeBytes)})
                              </a>
                            ))}
                          </span>
                        ) : null}
                      </li>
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
        Chat
      </button>
    </div>
  );
}
