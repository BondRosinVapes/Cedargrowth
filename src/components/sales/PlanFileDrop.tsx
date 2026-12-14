'use client';

import { useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { BTN_BASE, BTN_PRIMARY, BTN_QUIET, TYPE } from './look';
import { PLAN_FILE_ACCEPT, PLAN_FILE_MAX_BYTES, PLAN_FILE_TYPES } from '@/lib/sales/routePlanLimits';

type Result = {
  ok?: boolean;
  persisted?: boolean;
  reason?: string;
  message?: string | null;
  stops?: number;
  leftOff?: number;
  order?: { accountId: string; name: string; terms: string | null; totalK: number | null }[];
  unmatched?: string[];
  ambiguous?: string[];
};

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      resolve(text.slice(text.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Drop a drafted plan to build a day route. Stores named in the file become
// stops, best payers first (Prepaid, Net 15, Net 30, not set, COD), then by
// Hoodie total sales. Lines that match no store are listed, never guessed.
export function PlanFileDrop({ endpoint, routeOn, startFrom, returnToStart, stopWord = 'stores', order = 'best payers first (Prepaid, Net 15, Net 30, not set, COD), then highest sales first', showSales = true, showTerms = true, onDone }: { endpoint: string; routeOn: string; startFrom?: string; returnToStart?: boolean; stopWord?: string; order?: string; showSales?: boolean; showTerms?: boolean; onDone: () => void | Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function pick(list: FileList | null) {
    const next = list?.[0] ?? null;
    setResult(null);
    if (!next) return;
    if (next.size > PLAN_FILE_MAX_BYTES) {
      setNotice(`${next.name} is over 3 MB.`);
      setFile(null);
      return;
    }
    setNotice(null);
    setFile(next);
  }

  async function build() {
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-cedargrowth-portal': '1' },
        body: JSON.stringify({ name: file.name, type: file.type, data: await toBase64(file), routeOn, startFrom, returnToStart }),
      });
      const body = (await res.json().catch(() => ({}))) as Result;
      setResult(body);
      if (!res.ok || body.ok === false) setNotice(body.reason ?? "Couldn't build the route, try again.");
      else if (body.persisted) {
        setFile(null);
        await onDone();
      } else setNotice(body.message ?? 'No route was built.');
    } catch {
      setNotice("Couldn't build the route, try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2 rounded-card border border-hairline bg-clinical p-4" aria-label="Route from a drafted plan">
      <h2 className={TYPE.title}>Route from a drafted plan</h2>
      <p className={TYPE.meta}>Drop your plan ({PLAN_FILE_TYPES}). The {stopWord} it names become the stops for the date above, {order}.</p>
      <label
        htmlFor="plan-file-input"
        data-testid="plan-file-drop"
        className={`flex min-h-[64px] cursor-pointer flex-col items-center justify-center gap-1 border border-dashed px-3 py-3 text-center text-body-s ${over ? 'border-ink bg-bone' : 'border-hairline'}`}
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); pick(event.dataTransfer.files); }}
      >
        <FileUp aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
        <span>{file ? file.name : 'Drop the plan here or click to choose'}</span>
        <span className={TYPE.meta}>One file, up to 3 MB</span>
      </label>
      <input id="plan-file-input" type="file" accept={PLAN_FILE_ACCEPT} className="sr-only" onChange={(event) => { pick(event.target.files); event.target.value = ''; }} />
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="plan-file-build" className={`${BTN_BASE} ${BTN_PRIMARY}`} disabled={!file || busy} onClick={() => void build()}>{busy ? 'Reading the plan' : 'Build route from plan'}</button>
        {file ? (
          <button type="button" className={`${BTN_BASE} ${BTN_QUIET}`} onClick={() => setFile(null)} aria-label={`Remove ${file.name}`}>
            <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </button>
        ) : null}
      </div>
      {notice ? <p role="status" className={TYPE.body}>{notice}</p> : null}
      {result?.persisted && result.order ? (
        <div className="flex flex-col gap-1" role="status">
          <p className={TYPE.bodyStrong}>Route saved with {result.stops} stop{result.stops === 1 ? '' : 's'}.{result.leftOff ? ` ${result.leftOff} more were left off (40 stops at most).` : ''}</p>
          <ol className="flex flex-col gap-1">
            {result.order.map((stop, index) => (
              <li key={stop.accountId} className={TYPE.meta}>{[`${index + 1}. ${stop.name}`, showTerms ? stop.terms ?? 'terms not set' : null, showSales ? (stop.totalK === null ? 'no sales figure' : `$${stop.totalK}K sales`) : null].filter(Boolean).join(', ')}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {result?.ambiguous?.length ? (
        <div className="flex flex-col gap-1">
          <p className={TYPE.bodyStrong}>More than one store has this name. Add the city or license number:</p>
          <ul className="flex flex-col gap-1">{result.ambiguous.map((line, i) => <li key={i} className={TYPE.meta}>{line}</li>)}</ul>
        </div>
      ) : null}
      {result?.unmatched?.length ? (
        <details>
          <summary className={TYPE.meta}>{result.unmatched.length} line{result.unmatched.length === 1 ? '' : 's'} matched no {stopWord}</summary>
          <ul className="flex flex-col gap-1">{result.unmatched.map((line, i) => <li key={i} className={TYPE.meta}>{line}</li>)}</ul>
        </details>
      ) : null}
    </section>
  );
}
