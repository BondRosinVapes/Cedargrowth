'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

// The desk sits in normal flow under the site header. The shell main scrolls.
// The header and the skip link stay active. Everything else outside the desk
// is inert, and a cedar outline marks the focused control.
export function CrmDeskFrame({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    const siteHeader = document.body.querySelector(':scope > header')
      || [...document.querySelectorAll('header')].find((el) => !frame.contains(el))
      || null;
    const marked: HTMLElement[] = [];
    const keep = (el: HTMLElement) => el.matches('a[href="#content"]') || (el.tagName === 'HEADER' && el === siteHeader);
    const walk = (el: Element) => {
      for (const child of Array.from(el.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (child === frame || keep(child) || child.matches('[data-shell-control]')) continue;
        if (child.contains(frame) || child.querySelector('[data-shell-control]')) walk(child);
        else if (!child.hasAttribute('inert')) {
          child.setAttribute('inert', '');
          marked.push(child);
        }
      }
    };
    walk(document.body);
    const onKey = (event: KeyboardEvent) => {
      if (document.activeElement?.id !== 'content') return;
      if (event.key !== 'PageDown' && event.key !== 'PageUp' && event.key !== ' ' && event.key !== 'Spacebar') return;
      const el = document.activeElement;
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) return;
      event.preventDefault();
      const distance = Math.max(el.clientHeight - 40, 40);
      const down = event.key === 'PageDown' || ((event.key === ' ' || event.key === 'Spacebar') && !event.shiftKey);
      el.scrollBy({ top: down ? distance : -distance });
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      for (const el of marked) el.removeAttribute('inert');
    };
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="crm-desk relative z-[80] flex min-h-full w-full flex-col bg-parchment text-primary outline-none [&_:focus-visible]:outline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-cedar"
    >
      <div className="flex flex-col">
        {children}
      </div>
    </div>
  );
}
