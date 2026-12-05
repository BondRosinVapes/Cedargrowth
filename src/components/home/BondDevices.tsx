import Link from 'next/link';
import { Rise } from '@/components/motion/Rise';
import { home } from '@/content/home';

const DEVICE_WIDTH = 207;
const DEVICE_HEIGHT = 800;

type Product = (typeof home.bond.products)[number];

export function BondDevices({ products }: { products: readonly Product[] }) {
  return (
    <div className="min-w-0 lg:col-span-7">
      <ul
        id="bond-devices"
        aria-label="The Bond collection"
        className="grid grid-cols-3 items-end gap-6 md:gap-4"
      >
        {products.map((product, index) => (
          <li key={product.name} className="min-w-0">
            <Rise className="bond-rise h-full" delay={0.12 + index * 0.06}>
              <figure className="bond-card flex h-full min-w-0 flex-col items-center gap-4">
                <div className="bond-stage w-full min-w-0 md:w-auto">
                  <Link
                    href="/products#bond-vapes"
                    aria-label={`See ${product.name} on the products page`}
                    className="block w-full min-w-0 border-0 bg-transparent p-0 text-inherit no-underline shadow-none hover:border-0 hover:bg-transparent hover:text-inherit hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cedar md:inline-block md:w-auto"
                  >
                    <picture className="block w-full min-w-0 md:w-auto">
                      <source srcSet={product.avif} type="image/avif" />
                      <img
                        src={product.webp}
                        alt={product.alt}
                        width={DEVICE_WIDTH}
                        height={DEVICE_HEIGHT}
                        sizes="(max-width: 767px) 18vw, 207px"
                        loading="lazy"
                        decoding="async"
                        className="bond-device mx-auto block h-auto w-[72%] min-w-0 max-w-[72%] object-contain md:h-64 md:w-auto md:max-w-none lg:h-96"
                      />
                    </picture>
                  </Link>
                </div>
                <figcaption className="w-full max-w-full text-center font-mono text-[10px] leading-[1.4] tracking-[0.04em] text-secondary md:text-specimen">
                  {product.name}
                </figcaption>
              </figure>
            </Rise>
          </li>
        ))}
      </ul>
    </div>
  );
}
