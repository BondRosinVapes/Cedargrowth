import Image from 'next/image';
import Link from 'next/link';
import { BRAND } from '@/lib/site';

// Official horizontal lockup. The master is 2451 by 488 with 20px of
// transparent padding. At the 18px and 34px display heights that padding is
// under 2px, so the header row stays on the same box the type used.
// Display width is height times 2451/488.

const FILES = {
  primary: {
    src: '/brand/cg-logo-text-primary-68.png',
    width: 342,
    height: 68,
  },
  inverse: {
    src: '/brand/cg-logo-text-inverse-68.png',
    width: 342,
    height: 68,
  },
} as const;

export function Logo({
  variant = 'primary',
  priority = false,
  linked = true,
  className = '',
  heightClass = 'h-[18px] md:h-[34px]',
  sizes = '(min-width: 768px) 171px, 90px',
}: {
  variant?: 'primary' | 'inverse';
  priority?: boolean;
  linked?: boolean;
  className?: string;
  heightClass?: string;
  sizes?: string;
}) {
  const file = FILES[variant];
  const image = (
    <Image
      src={file.src}
      alt="CedarGrowth"
      width={file.width}
      height={file.height}
      priority={priority}
      sizes={sizes}
      className={`block w-auto max-w-none ${heightClass}`}
    />
  );
  if (!linked) {
    return <span className={`inline-flex items-center leading-none ${className}`}>{image}</span>;
  }
  return (
    <Link
      href="/"
      aria-label={`${BRAND.full}, home`}
      className={`inline-flex items-center leading-none ${className}`}
    >
      {image}
    </Link>
  );
}
