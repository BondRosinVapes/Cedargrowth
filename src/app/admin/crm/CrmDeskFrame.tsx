'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

// The desk fills the page below the site header. The header and the shell
// skip link stay active. Everything else outside the desk is inert so keyboard
// focus stays on the desk, and a cedar outline marks the focused control.
export function CrmDeskFrame({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    const siteHeader = document.body.querySelector(':scope > header')
      || [...document.querySelectorAll('header')].find((el) => !frame.contains(el))
      || null;
    const place = () => {
      const bottom = siteHeader?.getBoundingClientRect().bottom ?? 0;
      frame.style.top = `${Math.max(0, bottom)}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    if (siteHeader) observer.observe(siteHeader);
    window.addEventListener('resize', place);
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
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      for (const el of marked) el.removeAttribute('inert');
    };
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="crm-desk fixed inset-x-0 bottom-0 z-[80] flex flex-col overflow-hidden bg-parchment text-primary outline-none [&_:focus-visible]:outline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-cedar"
    >
      <div className="min-h-0 flex-1 overflow-auto">
        {children}
      </div>
    </div>
  );
}
