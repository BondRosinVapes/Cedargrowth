'use client';

import { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Compound } from '@/content/research';
import type { Structure } from '@/content/research-structures';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { StructureFigure } from '@/components/research/StructureFigure';

// One index for both compound pillars (terpenes and cannabinoids). Each entry
// is a real disclosure: a button with aria-expanded controlling a region with
// aria-controls, keyboard operable, focus visible, and in the tab order. The
// collapsed row is useful on its own. Multiple drawers may be open at once, and
// every entry is addressable by URL fragment so a compound can be cited.

type Filter = { key: string; label: string };
type Cited = { text: string; cite?: string };
type Group = {
  key: string;
  label: string;
  band?: string;
  note?: string;
  notes?: Cited[];
};

function CitedText({ text, cite }: Cited) {
  return (
    <>
      {text}
      {cite ? (
        <sup className="ml-0.5">
          <a href={`#ref-${cite}`} className="cedar-underline font-mono text-specimen text-cedar">
            {cite}
          </a>
        </sup>
      ) : null}
    </>
  );
}

function UnknownTier() {
  return (
    <span className="inline-block shrink-0 rounded-pill border border-dashed border-hairline px-3 py-1 font-sans text-specimen-m font-medium uppercase text-tertiary group-hover:border-bone group-hover:text-bone group-focus-visible:border-bone group-focus-visible:text-bone md:text-specimen">
      UNKNOWN
    </span>
  );
}

function Pending({ text }: { text: string }) {
  return (
    <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary">{text}</span>
  );
}

function Drawer({
  compound,
  open,
  regionId,
  structures,
  showImage,
}: {
  compound: Compound;
  open: boolean;
  regionId: string;
  structures: Structure[] | undefined;
  showImage: boolean;
}) {
  const plates = structures && structures.length > 0 ? structures : null;
  const fields = (
    <>
          {compound.body?.map((paragraph, i) => (
            <p key={i} className="text-body-m-m md:text-body-m text-secondary">
              <CitedText text={paragraph.text} cite={paragraph.cite} />
            </p>
          ))}
          {compound.fields.map((f) => (
            <div key={f.label} className="grid grid-cols-1 gap-1 border-t border-hairline pt-3 md:grid-cols-[10rem_1fr] md:gap-6">
              <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
                {f.label}
              </dt>
              <dd className="text-body-m-m md:text-body-m text-secondary">
                {f.value ?? <Pending text="UNKNOWN" />}
              </dd>
            </div>
          ))}
          <div className="grid grid-cols-1 gap-1 border-t border-hairline pt-3 md:grid-cols-[10rem_1fr] md:gap-6">
            <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
              Evidence
            </dt>
            <dd>{compound.tier ? <EvidenceChip tier={compound.tier} /> : <Pending text="UNKNOWN" />}</dd>
          </div>
          <div className="grid grid-cols-1 gap-1 border-t border-hairline pt-3 md:grid-cols-[10rem_1fr] md:gap-6">
            <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
              Sources
            </dt>
            <dd className="text-body-m-m md:text-body-m text-secondary">
              {compound.sources && compound.sources.length > 0 ? (
                <ol className="flex flex-col gap-2">
                  {compound.sources.map((s, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="font-mono text-specimen text-tertiary">{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <Pending text="CITATION PENDING" />
              )}
            </dd>
          </div>
          {compound.clinical ? (
            <div className="grid grid-cols-1 gap-1 border-t border-hairline pt-3 md:grid-cols-[10rem_1fr] md:gap-6">
              <dt className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
                Clinical
              </dt>
              <dd className="text-body-m-m md:text-body-m text-secondary">
                {compound.clinical.references} references across {compound.clinical.indications}{' '}
                indications. Available to registered practitioners.
              </dd>
            </div>
          ) : null}
    </>
  );
  return (
    <div
      id={regionId}
      role="region"
      hidden={!open}
      className={`grid transition-[grid-template-rows,visibility] duration-[480ms] ease-cedar motion-reduce:transition-none ${
        open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
      }`}
    >
      <div className="overflow-hidden">
        {plates ? (
          <div className="grid grid-cols-1 gap-6 pb-8 pt-2">
            {plates.length > 1 ? (
              <div className="flex w-full flex-col gap-4">
                {plates.map((structure) => (
                  <StructureFigure
                    key={structure.key}
                    structure={structure}
                    open={open}
                    showImage={showImage}
                  />
                ))}
              </div>
            ) : (
              <StructureFigure structure={plates[0]} open={open} showImage={showImage} />
            )}
            <dl
              className={`flex flex-col gap-4 transition-opacity duration-[240ms] ease-cedar motion-reduce:transition-none ${
                open ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {fields}
            </dl>
          </div>
        ) : (
          <dl
            className={`flex flex-col gap-4 pb-8 pt-2 transition-opacity duration-[240ms] ease-cedar motion-reduce:transition-none ${
              open ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {fields}
          </dl>
        )}
      </div>
    </div>
  );
}

function Entry({
  compound,
  open,
  onToggle,
  baseId,
  showPendingTier,
  structures,
}: {
  compound: Compound;
  open: boolean;
  onToggle: () => void;
  baseId: string;
  showPendingTier: boolean;
  structures: Structure[] | undefined;
}) {
  const regionId = `${baseId}-${compound.key}`;
  const [everOpened, setEverOpened] = useState(open);
  useEffect(() => {
    if (open) setEverOpened(true);
  }, [open]);
  return (
    <div id={compound.key} className="scroll-mt-28 border-b border-hairline">
      <h3 className="m-0">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={regionId}
          className="group flex w-full items-center gap-4 py-5 text-left transition-colors duration-hover ease-cedar hover:bg-ink focus-visible:bg-ink focus-visible:outline-cedar"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-1 md:flex-row md:items-baseline md:gap-4">
            <span className="flex items-baseline gap-2">
              <span className="font-display text-heading-s-m md:text-heading-s text-primary transition-colors duration-hover ease-cedar group-hover:text-bone group-focus-visible:text-bone">
                {compound.name}
              </span>
              {compound.abbr ? (
                <span className="font-mono text-specimen uppercase tracking-specimen text-tertiary transition-colors duration-hover ease-cedar group-hover:text-bone group-focus-visible:text-bone">
                  {compound.abbr}
                </span>
              ) : null}
            </span>
            <span className="text-body-m-m md:text-body-m text-secondary md:flex-1 transition-colors duration-hover ease-cedar group-hover:text-bone group-focus-visible:text-bone">
              {compound.summary}
            </span>
          </span>
          {compound.tier ? (
            <EvidenceChip tier={compound.tier} />
          ) : showPendingTier ? (
            <UnknownTier />
          ) : null}
          <ChevronDown
            size={18}
            strokeWidth={1.5}
            aria-hidden="true"
            className={`shrink-0 text-primary transition-[transform,color] duration-[240ms] ease-cedar group-hover:text-bone group-focus-visible:text-bone motion-reduce:transition-none ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </h3>
      <Drawer
        compound={compound}
        open={open}
        regionId={regionId}
        structures={structures}
        showImage={everOpened}
      />
    </div>
  );
}

export function CompoundIndex({
  compounds,
  filters,
  groups,
  showPendingTier = false,
  structures,
}: {
  compounds: Compound[];
  filters: Filter[];
  groups?: Group[];
  // Cannabinoid rows have no tier yet. Terpenes always carry one, so the
  // default leaves that index unchanged.
  showPendingTier?: boolean;
  // Optional specimen plates, keyed by compound. Rows without an entry
  // keep the original drawer.
  structures?: Record<string, Structure[]>;
}) {
  const baseId = useId();
  const [active, setActive] = useState<string[]>([]);
  const [openKeys, setOpenKeys] = useState<string[]>([]);

  // Landing on a fragment, or following Dig Deeper, opens that drawer and
  // scrolls to it. Filters clear so a hidden row can still be reached.
  useEffect(() => {
    const openFromHash = () => {
      const hash = window.location.hash.replace('#', '');
      if (!hash || !compounds.some((c) => c.key === hash)) return;
      setActive([]);
      setOpenKeys((k) => (k.includes(hash) ? k : [...k, hash]));
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          document.getElementById(hash)?.scrollIntoView({ block: 'start' });
        });
      });
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [compounds]);

  const toggleFilter = (key: string) =>
    setActive((a) => (a.includes(key) ? a.filter((x) => x !== key) : [...a, key]));
  const toggleOpen = (key: string) =>
    setOpenKeys((k) => (k.includes(key) ? k.filter((x) => x !== key) : [...k, key]));

  // Filters compose: a compound must carry every active tag.
  const shown = compounds.filter((c) => active.every((t) => c.tags.includes(t)));

  const renderEntry = (c: Compound) => (
    <Entry
      key={c.key}
      compound={c}
      open={openKeys.includes(c.key)}
      onToggle={() => toggleOpen(c.key)}
      baseId={baseId}
      showPendingTier={showPendingTier}
      structures={structures?.[c.key]}
    />
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter compounds">
        {filters.map((f) => {
          const on = active.includes(f.key);
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => toggleFilter(f.key)}
              aria-pressed={on}
              className={`rounded-[2px] border px-3 py-1 font-mono text-specimen uppercase tracking-specimen transition-colors duration-hover ease-cedar focus-visible:outline-cedar ${
                on
                  ? 'border-ink bg-ink text-bone'
                  : 'border-secondary text-tertiary hover:border-ink hover:bg-ink hover:text-bone'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {groups && groups.length > 0 ? (
        <div className="flex flex-col gap-12">
          {groups.map((g) => {
            const rows = shown.filter((c) => c.tags.includes(g.key));
            if (rows.length === 0) return null;
            return (
              <section key={g.key} aria-labelledby={`${baseId}-grp-${g.key}`}>
                <div className="mb-2 border-t border-primary pt-3">
                  <h2
                    id={`${baseId}-grp-${g.key}`}
                    className="font-mono text-data uppercase tracking-specimen text-primary"
                  >
                    {g.label}
                  </h2>
                  {g.band ? (
                    <p className="font-mono text-specimen uppercase tracking-specimen text-tertiary">
                      {g.band}
                    </p>
                  ) : null}
                  {g.note ? (
                    <p className="mt-3 max-w-editorial text-body-m-m md:text-body-m text-secondary">
                      {g.note}
                    </p>
                  ) : null}
                  {g.notes?.map((paragraph, i) => (
                    <p
                      key={i}
                      className="mt-3 max-w-editorial text-body-m-m md:text-body-m text-secondary"
                    >
                      <CitedText text={paragraph.text} cite={paragraph.cite} />
                    </p>
                  ))}
                </div>
                <div>{rows.map(renderEntry)}</div>
              </section>
            );
          })}
        </div>
      ) : (
        <div>{shown.map(renderEntry)}</div>
      )}
    </div>
  );
}
