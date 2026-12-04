'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Eyebrow } from '@/components/atoms/Eyebrow';
import { ButtonLink } from '@/components/atoms/ButtonLink';
import { useReservation } from './ReservationProvider';
import {
  SOFT_CELL,
  SOFT_CELL_HOVER,
  SOFT_CHIP,
  SOFT_FIELD_LABEL,
  SOFT_INPUT,
  SOFT_NOTICE_FAIL,
  SOFT_TILE,
} from '@/components/shell/soft';

// P18: the reservation page in the portal look. Tiles and soft cells replace the
// ruled list and underline inputs; the stepper buttons are round and change
// colour on hover. Every string, handler, endpoint and payload is unchanged.
const STEP_BTN =
  'flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill border border-hairline bg-clinical font-sans text-body-m font-medium text-primary active:translate-y-px motion-safe:transition motion-safe:duration-hover hover:border-cedar/50 hover:bg-cedar/10 hover:text-cedar focus-visible:outline-cedar';

export function ReserveClient() {
  const { items, count, hydrated, setQty, remove, clear } = useReservation();
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!hydrated) {
    return (
      <p className={`${SOFT_TILE} max-w-editorial p-6 text-body-m-m md:text-body-m text-tertiary`}>
        Loading your reservation.
      </p>
    );
  }

  if (submitted) {
    return (
      <div className={`${SOFT_TILE} flex max-w-editorial flex-col gap-6 p-6 md:p-10`}>
        <h2 className="font-display text-heading-m-m md:text-heading-m text-primary">
          Your reservation request is prepared.
        </h2>
        <p className="text-body-m-m md:text-body-l text-secondary">
          A CedarGrowth coordinator confirms availability and routes it to the
          nearest dispensary that carries CedarGrowth before anything is held. No
          payment is taken on this site, and no sale is completed here.
        </p>
        <p className="text-caption-m md:text-caption text-tertiary">
          Reservations are fulfilled as wholesale to a dispensary, so quantities
          and timing are confirmed with you directly.
        </p>
        <button
          type="button"
          onClick={() => {
            clear();
            setSubmitted(false);
          }}
          className="-ml-4 cursor-pointer self-start rounded-pill px-4 py-2 text-caption uppercase tracking-eyebrow text-primary motion-safe:transition motion-safe:duration-hover hover:bg-cedar/10 hover:text-cedar focus-visible:outline-cedar"
        >
          Start a new reservation
        </button>
      </div>
    );
  }

  if (count === 0) {
    return (
      <div className={`${SOFT_TILE} flex max-w-editorial flex-col items-start gap-6 p-6 md:p-10`}>
        <p className="text-body-m-m md:text-body-l text-secondary">
          No products are reserved yet. Reserve a product to hold it for delivery
          to the nearest dispensary that carries CedarGrowth.
        </p>
        <ButtonLink href="/products" variant="outline">
          Browse products
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {/* The bag */}
      <div className={`${SOFT_TILE} p-6 md:p-8`}>
        <Eyebrow className="mb-6">Reserved products</Eyebrow>
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li
              key={item.slug}
              className={`${SOFT_CELL} ${SOFT_CELL_HOVER} flex items-start justify-between gap-4 !px-5 !py-4`}
            >
              <div className="flex flex-col gap-1">
                <Link
                  href={`/products/${item.slug}`}
                  className="cedar-underline font-display text-heading-s-m md:text-heading-s text-primary"
                >
                  {item.name}
                </Link>
                <span className="font-sans text-specimen-m md:text-specimen font-medium uppercase text-tertiary">
                  {item.spec}
                </span>
                <button
                  type="button"
                  onClick={() => remove(item.slug)}
                  className="-ml-2 mt-1 cursor-pointer self-start rounded-pill px-2 py-1 text-caption-m md:text-caption text-tertiary underline underline-offset-4 motion-safe:transition motion-safe:duration-hover hover:bg-fail/10 hover:text-fail focus-visible:outline-cedar"
                >
                  Remove
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={`Decrease quantity of ${item.name}`}
                  onClick={() => setQty(item.slug, item.qty - 1)}
                  className={STEP_BTN}
                >
                  <span aria-hidden="true">-</span>
                </button>
                <span
                  className="w-6 text-center font-sans text-data-m md:text-data font-medium tabular-nums text-primary"
                  aria-label={`Quantity, ${item.qty}`}
                >
                  {item.qty}
                </span>
                <button
                  type="button"
                  aria-label={`Increase quantity of ${item.name}`}
                  onClick={() => setQty(item.slug, item.qty + 1)}
                  className={STEP_BTN}
                >
                  <span aria-hidden="true">+</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className={`mt-6 ${SOFT_CHIP}`}>
          {count} reserved
        </p>
      </div>

      {/* The request */}
      <div className={`${SOFT_TILE} p-6 md:p-8`}>
        <Eyebrow className="mb-6">Reservation request</Eyebrow>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (pending) return;
            setError(null);
            setPending(true);
            const form = e.currentTarget;
            const value = (id: string) =>
              (form.elements.namedItem(id) as HTMLInputElement | HTMLTextAreaElement | null)
                ?.value ?? '';
            const payload = {
              name: value('res-name'),
              email: value('res-email'),
              location: value('res-postal'),
              note: value('res-note'),
              company: value('company'),
              items: items.map((i) => ({
                slug: i.slug,
                name: i.name,
                spec: i.spec,
                qty: i.qty,
              })),
            };
            try {
              const res = await fetch('/api/reserve', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              });
              if (!res.ok) {
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                setError(data.error || 'Something went wrong. Please try again.');
                setPending(false);
                return;
              }
              setSubmitted(true);
            } catch {
              setError('Could not reach the server. Please try again.');
              setPending(false);
            }
          }}
          className="flex flex-col gap-6"
        >
          <input
            type="text"
            name="company"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />
          <Field id="res-name" label="Name" type="text" autoComplete="name" />
          <Field
            id="res-email"
            label="Email"
            type="email"
            autoComplete="email"
          />
          <Field
            id="res-postal"
            label="Postal code or city"
            type="text"
            autoComplete="postal-code"
          />
          <div className="flex flex-col gap-2">
            <label htmlFor="res-note" className={SOFT_FIELD_LABEL}>
              Note, optional
            </label>
            <textarea
              id="res-note"
              name="note"
              rows={3}
              className={SOFT_INPUT}
            />
          </div>
          {error ? (
            <p className={SOFT_NOTICE_FAIL} role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={pending}
            className="cg-btn self-start disabled:opacity-60"
          >
            {pending ? 'Sending' : 'Prepare reservation request'}
          </button>
          <p className="text-caption-m md:text-caption text-tertiary">
            Your postal code or city is used only to match the nearest dispensary
            that carries CedarGrowth. No payment is taken, and no sale is
            completed on this site.
          </p>
        </form>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  type,
  autoComplete,
}: {
  id: string;
  label: string;
  type: string;
  autoComplete: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={SOFT_FIELD_LABEL}>
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        required
        autoComplete={autoComplete}
        className={SOFT_INPUT}
      />
    </div>
  );
}
