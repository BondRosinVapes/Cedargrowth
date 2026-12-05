'use client';

import { usePathname } from 'next/navigation';
import { OcmWarning } from './OcmWarning';

// The home page cannot render after the shared footer, so this sits
// immediately after the footer and only paints on /.

export function HomeOcmBar() {
  const pathname = usePathname();
  if (pathname !== '/') return null;
  return <OcmWarning />;
}
