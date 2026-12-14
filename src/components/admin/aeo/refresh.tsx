'use client';

import { useRouter } from 'next/navigation';

const button = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-pill border border-hairline bg-clinical px-4 text-body-m font-medium text-primary hover:border-cedar/50 hover:bg-cedar/10 hover:text-cedar motion-safe:transition motion-safe:duration-hover';

export function RefreshButton() {
  const router = useRouter();
  return (
    <button type="button" className={button} onClick={() => router.refresh()}>
      Refresh
    </button>
  );
}
