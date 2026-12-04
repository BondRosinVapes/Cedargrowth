'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ageGate } from '@/content/ageGate';
import { canEnter, readVerified, writeVerified } from '@/lib/ageVerification';
import { Logo } from './Logo';
import { OcmWarning } from './OcmWarning';

// Full screen 21 plus age gate (spec Section C item 6). Only mounted when
// src/lib/flags.ts#isAgeGateEnabled() is true; the guard lives at the mount
// site in the root layout, not in this component, so a flag-off render tree
// never references this module and adds zero DOM.
//
// Entry is one required confirmation: "I am 21 years of age or older."
// On a passing entry the gate records the pass in sessionStorage, which is
// scoped to the tab and cleared the moment that tab is closed. Closing the
// site and reopening it therefore always re-prompts, and a fresh tab always
// re-prompts, which is the intended behavior. (A session cookie was too
// sticky here: cookies are shared across every tab, survive a tab close, and
// Chrome's "continue where you left off" restores them across a full browser
// restart, so the gate rarely came back.) That retention is also stated to
// the visitor in ageGate.retentionNote.
//
// The legal and accessibility links are reachable without ever submitting
// the form, so a visitor can read either page before, or instead of,
// confirming their age. /legal/terms and /legal/accessibility are real
// routes (as are /legal/privacy and /legal/compliance). AgeGate also
// renders null for any pathname starting with /legal (see the early return
// below), so all four legal pages stay reachable even when the gate is
// enabled and no passing entry has been recorded yet.

function hasSessionPass(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return readVerified((key) => window.sessionStorage.getItem(key));
  } catch {
    // sessionStorage can throw in hardened privacy modes; treat that as
    // not-yet-verified so the gate still shows rather than silently passing.
    return false;
  }
}

function setSessionPass(): void {
  // sessionStorage is per-tab and cleared on tab close, so a returning visit
  // re-prompts. Wrapped because it can throw when storage is disabled.
  try {
    writeVerified((key, value) => window.sessionStorage.setItem(key, value));
  } catch {
    // If we cannot persist, the in-memory verified state below still lets the
    // current view through; the next load will simply re-prompt.
  }
}

export function AgeGate() {
  const pathname = usePathname();
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [verified, setVerified] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    setVerified(hasSessionPass());
    setCheckedStorage(true);
  }, []);

  // Nothing renders until the storage check has run once, nothing renders
  // once a passing entry has been recorded for this session, and nothing
  // renders on /legal/* routes: those pages must stay reachable even before
  // a visitor has confirmed their age.
  if (!checkedStorage || verified || pathname?.startsWith('/legal')) return null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEnter(confirmed)) return;
    setSessionPass();
    setVerified(true);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-heading"
      className="fixed inset-0 z-50 flex flex-col bg-parchment"
    >
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-page-margin-mobile py-16 md:px-page-margin">
      <div className="flex w-full max-w-editorial flex-col gap-8 border border-hairline bg-parchment p-8 md:p-12">
        <div className="flex flex-col gap-4">
          <Logo linked={false} heightClass="h-[26px] md:h-[34px]" sizes="(min-width: 768px) 171px, 131px" />
          <p className="font-sans font-medium text-eyebrow-m uppercase text-tertiary md:text-eyebrow">
            {ageGate.eyebrow}
          </p>
          <h1
            id="age-gate-heading"
            className="font-display text-heading-m-m text-primary md:text-heading-m"
          >
            {ageGate.headline}
          </h1>
          <p className="text-body-m-m text-secondary md:text-body-m">{ageGate.body}</p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
          <label
            htmlFor="age-gate-21"
            className="flex min-h-11 cursor-pointer items-center gap-4"
          >
            <span className="relative h-11 w-11 shrink-0">
              <input
                id="age-gate-21"
                name="age-21"
                type="checkbox"
                required
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="peer absolute inset-0 h-11 w-11 appearance-none border border-ink bg-parchment checked:bg-ink"
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="pointer-events-none absolute inset-0 m-auto h-5 w-5 text-bone opacity-0 peer-checked:opacity-100"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M5 12.5 9.5 17 19 7" />
              </svg>
            </span>
            <span className="text-body-m-m text-primary md:text-body-m">{ageGate.confirmLabel}</span>
          </label>

          <button
            type="submit"
            aria-disabled={!confirmed}
            className={
              confirmed
                ? 'cg-btn self-start'
                : 'inline-flex min-h-11 items-center self-start border border-hairline bg-bone px-6 py-4 font-sans text-caption font-medium uppercase tracking-eyebrow text-secondary'
            }
          >
            {ageGate.submitCta}
          </button>

          <p className="text-caption-m text-tertiary md:text-caption">{ageGate.retentionNote}</p>
        </form>

        <div className="flex flex-col gap-3 border-t border-hairline pt-6">
          <p className="text-caption-m text-tertiary md:text-caption">{ageGate.exitNote}</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link
              href="/legal/terms"
              className="cedar-underline text-caption uppercase tracking-eyebrow text-primary"
            >
              {ageGate.legalCta}
            </Link>
            <Link
              href="/legal/accessibility"
              className="cedar-underline text-caption uppercase tracking-eyebrow text-primary"
            >
              {ageGate.accessibilityCta}
            </Link>
          </nav>
        </div>
      </div>
      </div>
      <OcmWarning />
    </div>
  );
}
