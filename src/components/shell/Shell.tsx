import type { ReactNode } from 'react';
import { Header } from './Header';
import { Footer } from './Footer';
import { HomeOcmBar } from './HomeOcmBar';

// The reusable shell every route inherits: skip link, header, the page main,
// and the footer.

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#content"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-[100] focus-visible:bg-ink focus-visible:px-4 focus-visible:py-2 focus-visible:text-inverse focus-visible:text-caption"
      >
        Skip to content
      </a>
      <Header />
      <main id="content" tabIndex={-1} className="min-h-[50vh] outline-none">
        {children}
      </main>
      <Footer />
      <HomeOcmBar />
    </>
  );
}
