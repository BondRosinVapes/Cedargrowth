'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Menu, ShoppingBag } from 'lucide-react';
import { MASTHEAD_MEDIA, PRIMARY_NAV, UTILITY_LEFT, UTILITY_RIGHT } from '@/lib/nav';
import { useReservation } from '@/components/reserve/ReservationProvider';
import { Logo } from './Logo';
import { MobileMenu } from './MobileMenu';

// Header. The mega panel was removed in Prompt 11: every primary item is now a
// plain link to a real page, with no dropdown, disclosure, chevron, or hover
// state beyond the established underline draw. SEARCH and ACCOUNT were removed
// with it (no index to search, no consumer accounts). RESERVE stays: it is a
// real reservation subsystem (ReservationProvider, /reserve, /api/reserve).
export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { count, hydrated } = useReservation();
  const reserveCount = hydrated ? count : 0;

  const menuBtnRef = useRef<HTMLButtonElement>(null);
const reserveName =
  reserveCount === 0
    ? 'Reserve'
    : reserveCount === 1
      ? 'Reserve, 1 item'
      : `Reserve, ${reserveCount} items`;

  // Bottom hairline draws in once the page has scrolled past the header. The
  // header itself never resizes or slides, only the hairline's scaleX moves.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const closeMobile = useCallback(() => {
    setMobileOpen(false);
    menuBtnRef.current?.focus();
  }, []);

  // The phone menu is hidden once the section row is shown. Hiding it in CSS
  // leaves the open state and the body scroll lock in place. Close it when
  // that row takes over, and move focus to the visible Agents link.
  useEffect(() => {
    const desktop = window.matchMedia(MASTHEAD_MEDIA);
    const onChange = () => {
      if (!desktop.matches) return;
      setMobileOpen((open) => {
        if (!open) return open;
        window.requestAnimationFrame(() => {
          const sales = document.querySelector('header a[href="/sales/signin"]');
          if (sales instanceof HTMLElement) sales.focus();
        });
        return false;
      });
    };
    desktop.addEventListener('change', onChange);
    return () => desktop.removeEventListener('change', onChange);
  }, []);

  return (
    <header className="bg-parchment">
      {/* Section row from 880px. The phone bar below that width is unchanged.
          Agents and Team sit left, the wordmark stays centred, Manufacturing
          sits immediately left of Reserve. The section links share the row. */}
      <div className="hidden min-[880px]:block">
        <div className="border-b border-hairline">
          <div className="mx-auto grid max-w-content grid-cols-[1fr_auto_1fr] items-center px-5 py-2 min-[1280px]:px-page-margin min-[1280px]:py-3">
            <ul className="flex items-center gap-3 min-[1280px]:gap-6">
              {UTILITY_LEFT.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="cedar-underline text-body-m leading-none tracking-nav text-primary"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex justify-center px-4">
              <Logo priority heightClass="h-[34px]" sizes="171px" />
            </div>
            <ul className="flex items-center justify-end gap-3 min-[1280px]:gap-6">
              {UTILITY_RIGHT.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="cedar-underline text-body-m leading-none tracking-nav text-primary"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/reserve"
                  aria-label={reserveName}
                  className="flex items-center gap-2 cedar-underline text-body-m leading-none tracking-nav text-primary"
                >
                  <ShoppingBag size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span className="relative">
                    Reserve
                    {reserveCount > 0 ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-full top-1/2 ml-1 -translate-y-1/2 font-mono text-specimen leading-none text-tertiary"
                      >
                        ({reserveCount})
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <nav aria-label="Primary" className="border-b border-hairline">
          <ul className="mx-auto flex w-full max-w-content items-center justify-between px-5 py-3 min-[1280px]:px-page-margin">
            {PRIMARY_NAV.map((item) => (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="cedar-underline text-body-m leading-none tracking-nav text-primary"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      {/* Phone bar below 880px. Equal side columns keep the wordmark centred.
          Section links stay in the menu. Reserve stays tappable. */}
      <div className="border-b border-hairline min-[880px]:hidden">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center px-page-margin-mobile py-4">
          <button
            ref={menuBtnRef}
            type="button"
            data-shell-control=""
            onClick={() => setMobileOpen(true)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            aria-label="Open menu"
            className="relative z-[90] inline-flex h-[44px] w-[44px] -m-[8px] items-center justify-center justify-self-start text-primary"
          >
            <Menu size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <Logo priority />
          <Link
            href="/reserve"
            aria-label={reserveName}
            className="relative inline-flex items-center justify-self-end p-1 text-primary"
          >
            <ShoppingBag size={20} strokeWidth={1.5} aria-hidden="true" />
            {reserveCount > 0 ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-full top-1/2 mr-1 -translate-y-1/2 font-mono text-specimen leading-none text-tertiary"
              >
                ({reserveCount})
              </span>
            ) : null}
          </Link>
        </div>
      </div>

      <MobileMenu open={mobileOpen} onClose={closeMobile} />

      {/*
        Scroll indicator hairline. Always present at 1px height so the header
        never changes height; only its horizontal scale animates, drawn in
        from the left edge over 240ms once the page scrolls past the header.
      */}
      <div
        aria-hidden="true"
        className={`h-px w-full origin-left bg-hairline transition-transform duration-hover ease-cedar motion-reduce:transition-none ${
          scrolled ? 'scale-x-100' : 'scale-x-0'
        }`}
      />
    </header>
  );
}
