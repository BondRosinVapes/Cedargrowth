import type { Structure } from '@/content/research-structures';

// Specimen plate. The image mounts only after the drawer has opened once.
// Until then the aspect box holds the space so the drawer does not jump.
export function StructureFigure({
  structure,
  open,
  showImage,
}: {
  structure: Structure;
  open: boolean;
  showImage: boolean;
}) {
  return (
    <figure
      className={`m-0 flex w-full flex-col border border-hairline bg-clinical transition-opacity duration-[240ms] delay-100 ease-cedar motion-reduce:transition-none ${
        open ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div className="aspect-[7/4] w-full">
        {showImage ? (
          // SVG plates are static files. next/image adds nothing while the optimizer is off.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={structure.src}
            width={280}
            height={160}
            loading="lazy"
            decoding="async"
            alt={structure.alt}
            className="block h-auto w-full"
          />
        ) : null}
      </div>
      <figcaption className="flex flex-col gap-1 border-t border-hairline px-3 py-3 font-mono text-specimen tracking-specimen">
        <span className="text-primary">{structure.name}</span>
        {structure.formula ? <span className="text-secondary">{structure.formula}</span> : null}
        <a
          href={`https://pubchem.ncbi.nlm.nih.gov/compound/${structure.cid}`}
          target="_blank"
          rel="noopener noreferrer"
          className="cedar-underline inline-flex min-h-6 w-fit items-center text-primary"
        >
          PubChem CID {structure.cid}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </figcaption>
    </figure>
  );
}
