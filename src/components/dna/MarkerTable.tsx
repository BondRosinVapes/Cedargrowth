import type { Domain } from '@/content/dna';
import { Resolve } from '@/components/motion/Resolve';
import { EvidenceChip } from '@/components/dna/EvidenceChip';
import { SOFT_TILE, SOFT_VALUE_MUTED } from '@/components/shell/soft';

// A real table. Columns: MARKER, GOVERNS, INFORMS, EVIDENCE, SOURCES. Every
// unsupplied cell renders honestly: governs/informs/evidence as UNKNOWN,
// citations as CITATION PENDING. Nothing is authored here. Resolve runs on the
// first marker symbol only (at most once per domain); a gene symbol is a
// legitimate readout. It never runs on a result or a tier.
//
// P18: the same table content in the portal look. Each marker is a rounded
// bento card (marker symbol, what it governs and informs, its evidence chip and
// its sources) in a responsive grid, instead of a grid of ruled rows. The table
// elements stay in the DOM with explicit ARIA table roles so the semantics and
// the text are exactly the table's; the column names show above each cell
// through a CSS label (data-label), and the original header row is kept in the
// DOM but not displayed. This page shows panel markers only, never an
// individual's result.

function Pending({ text }: { text: string }) {
  return <span className={SOFT_VALUE_MUTED}>{text}</span>;
}

function Sources({ citations }: { citations: number[] | null }) {
  if (!citations || citations.length === 0) return <Pending text="CITATION PENDING" />;
  return (
    <span className="font-sans text-specimen-m md:text-specimen font-medium text-secondary">
      {citations.map((n, i) => (
        <span key={n}>
          {i > 0 ? ' ' : ''}
          <a href={`#ref-${n}`} aria-label={`Reference ${n}`} className="cedar-underline">
            <sup>{n}</sup>
          </a>
        </span>
      ))}
    </span>
  );
}

// Column name above each cell, drawn by CSS so the DOM text is not duplicated.
const CELL_LABEL =
  'before:mb-1 before:block before:font-sans before:text-eyebrow-m md:before:text-eyebrow before:font-medium before:uppercase before:text-tertiary before:content-[attr(data-label)]';
const CELL = `block ${CELL_LABEL}`;
const CELL_SOFT = `${CELL} rounded-tile bg-parchment/70 px-4 py-3`;

export function MarkerTable({ domain }: { domain: Domain }) {
  return (
    <table role="table" className="block w-full text-left">
      <caption className="sr-only">{domain.title} markers</caption>
      <thead role="rowgroup" className="hidden">
        <tr role="row">
          {['Marker', 'Governs', 'Informs', 'Evidence', 'Sources'].map((h) => (
            <th key={h} role="columnheader" scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {domain.markers.map((m, i) => (
          <tr
            key={m.symbol}
            role="row"
            className={`grid grid-cols-2 content-start gap-2 p-5 md:p-6 ${SOFT_TILE} motion-safe:transition motion-safe:duration-hover motion-safe:hover:-translate-y-0.5 hover:border-cedar/40 hover:shadow-lift`}
          >
            <th
              role="rowheader"
              scope="row"
              data-label="Marker"
              className={`${CELL} col-span-2 px-4 pb-1 text-left font-display text-heading-s-m md:text-heading-s font-medium uppercase text-primary`}
            >
              {i === 0 ? <Resolve text={m.symbol} /> : m.symbol}
            </th>
            <td
              role="cell"
              data-label="Governs"
              className={`${CELL_SOFT} col-span-2 text-body-m-m md:text-body-m text-secondary`}
            >
              {m.governs ?? <Pending text="UNKNOWN" />}
            </td>
            <td
              role="cell"
              data-label="Informs"
              className={`${CELL_SOFT} col-span-2 text-body-m-m md:text-body-m text-secondary`}
            >
              {m.informs ?? <Pending text="UNKNOWN" />}
            </td>
            <td role="cell" data-label="Evidence" className={`${CELL_SOFT} col-span-1`}>
              {m.tier ? <EvidenceChip tier={m.tier} /> : <Pending text="UNKNOWN" />}
            </td>
            <td role="cell" data-label="Sources" className={`${CELL_SOFT} col-span-1`}>
              <Sources citations={m.citations} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
