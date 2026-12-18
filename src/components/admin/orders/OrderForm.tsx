"use client";

import { useActionState, useState } from "react";
import { type FormState, createOrderAction, saveOrderAction } from "@/app/admin/orders/actions";
import { SelectField, TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass, cx } from "@/components/ui/primitives";
import { formatCents } from "@/lib/commerce/catalog";
import { type Item, NOT_PAID, OTHER_WHERE, PAYMENT_LABELS, PAYMENT_METHODS, QTY, type WhereOption, linesTotal } from "@/lib/admin/order-labels";

const initialState: FormState = { status: "idle", version: 0 };

type Props = {
  items: Item[];
  places: WhereOption[];
  initial: Record<string, string>;
  /** Set when editing an order; taking a new one otherwise. */
  orderId?: string;
  /** True once the contact details were removed (90 days after closing). */
  contactRemoved?: boolean;
};

/**
 * Takes an order, or edits one. Built for a phone: big + and − buttons for
 * each jar, and one tap for pickup or delivery and for how it was paid.
 * Ids are prefixed by mode, since both can be mounted at once.
 */
export function OrderForm({ items, places, initial, orderId, contactRemoved }: Props) {
  const adding = !orderId;
  const [state, action, pending] = useActionState(adding ? createOrderAction : saveOrderAction.bind(null, orderId), initialState);
  const values = state.values ?? initial;
  const errors = state.status === "error" ? (state.errors ?? {}) : {};
  const prefix = adding ? "order" : "edit-order";
  const field = (name: string) => ({ id: `${prefix}-${name}`, name, defaultValue: values[name] ?? "", error: errors[name] });

  return (
    <form key={state.version} action={action} className="space-y-10" noValidate>
      {state.status === "error" && state.message && (
        <div role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft">
          {state.message}
        </div>
      )}

      <fieldset className="space-y-6">
        <legend className="mb-4 font-serif text-title">Customer</legend>
        <TextField {...field("name")} label="Name" required autoComplete="off" maxLength={120} />
        {contactRemoved ? (
          <p className="text-sm text-cream/75">Contact details were removed 90 days after the order was closed.</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            <TextField {...field("phone")} label="Phone" type="tel" inputMode="tel" autoComplete="off" maxLength={40} />
            <TextField {...field("email")} label="Email" type="email" inputMode="email" autoComplete="off" maxLength={200} />
          </div>
        )}
      </fieldset>

      <Jars items={items} values={values} errors={errors} prefix={prefix} amount={field("amount")} />

      <Handover
        prefix={prefix}
        values={values}
        errors={errors}
        places={places}
        where={field("where")}
        other={field("otherPlace")}
        address={field("address")}
        contactRemoved={contactRemoved}
      />

      <TextField {...field("dueDate")} type="date" label="Day" required hint="The day it’s picked up or delivered." />

      <Choice
        prefix={prefix}
        name="paid"
        legend="Paid?"
        value={values.paid || NOT_PAID}
        error={errors.paid}
        options={[{ value: NOT_PAID, label: "Not yet" }, ...PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_LABELS[m] }))]}
      />

      {adding && (
        <Choice
          prefix={prefix}
          name="stage"
          legend="Where is it at?"
          value={values.stage || "to-make"}
          error={errors.stage}
          options={[
            { value: "to-make", label: "Still to make" },
            { value: "ready", label: "Made, ready" },
            { value: "done", label: "Already handed over" },
          ]}
          hint="Already handed over is for recording an order after the event."
        />
      )}

      <TextField {...field("note")} label="Note" maxLength={300} hint="Optional, e.g. Gift wrap, or Leave at the side door." />

      <button type="submit" className={buttonClass("primary", "w-full sm:w-auto")} disabled={pending}>
        {pending ? "Saving…" : adding ? "Add order" : "Save"}
      </button>
    </form>
  );
}

type Field = { id: string; name: string; defaultValue: string; error?: string };

function Jars({
  items,
  values,
  errors,
  prefix,
  amount,
}: {
  items: Item[];
  values: Record<string, string>;
  errors: Record<string, string>;
  prefix: string;
  amount: Field;
}) {
  const [counts, setCounts] = useState(() => Object.fromEntries(items.map((i) => [i.sku, Number(values[`${QTY}${i.sku}`]) || 0])));
  const set = (sku: string, n: number) => setCounts((c) => ({ ...c, [sku]: Math.max(0, Math.min(999, n)) }));
  const chosen = items.filter((i) => counts[i.sku] > 0).map((i) => ({ quantity: counts[i.sku], unitCents: i.unitCents }));
  const total = chosen.length ? linesTotal(chosen) : null;

  return (
    <fieldset className="space-y-6" aria-describedby={errors.lines ? `${prefix}-lines-error` : undefined}>
      <legend className="mb-4 font-serif text-title">Jars</legend>
      {items.length === 0 && <p className="text-cream/75">No products are on sale. Set a product’s availability first.</p>}
      <ul className="divide-y divide-cream/10 border-y border-cream/10">
        {items.map((i) => {
          const id = `${prefix}-qty-${i.sku}`;
          const error = errors[`${QTY}${i.sku}`];
          return (
            <li key={i.sku} className="flex flex-wrap items-center justify-between gap-4 py-4">
              <label htmlFor={id} className="min-w-0 flex-1">
                <span className="block font-semibold text-cream">{i.name}</span>
                <span className="block text-sm text-cream/75">{i.unitCents === null ? "Price not confirmed" : `${formatCents(i.unitCents)} each`}</span>
                {error && <span className="block text-sm font-semibold text-red-soft">{error}</span>}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={buttonClass("secondary", "size-12 px-0 text-xl")}
                  aria-label={`One fewer ${i.name}`}
                  onClick={() => set(i.sku, counts[i.sku] - 1)}
                  disabled={counts[i.sku] === 0}
                >
                  −
                </button>
                <input
                  id={id}
                  name={`${QTY}${i.sku}`}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={String(counts[i.sku])}
                  onChange={(e) => set(i.sku, Number(e.target.value.replace(/\D/g, "")) || 0)}
                  aria-invalid={error ? true : undefined}
                  className="h-12 w-16 rounded-xs border border-cream/40 bg-navy-soft text-center text-lg font-semibold text-cream tabular-nums focus:border-cream"
                />
                <button
                  type="button"
                  className={buttonClass("secondary", "size-12 px-0 text-xl")}
                  aria-label={`One more ${i.name}`}
                  onClick={() => set(i.sku, counts[i.sku] + 1)}
                >
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {errors.lines && (
        <p id={`${prefix}-lines-error`} className="text-sm font-semibold text-red-soft">
          {errors.lines}
        </p>
      )}
      <TextField
        {...amount}
        label="Total (dollars)"
        required={total === null}
        inputMode="decimal"
        autoComplete="off"
        hint={
          total !== null
            ? `Leave empty to charge ${formatCents(total)} from the prices, or enter the amount after a discount.`
            : "What the customer pays, e.g. 24.00. Leave out sales tax."
        }
      />
    </fieldset>
  );
}

function Handover({
  prefix,
  values,
  errors,
  places,
  where,
  other,
  address,
  contactRemoved,
}: {
  prefix: string;
  values: Record<string, string>;
  errors: Record<string, string>;
  places: WhereOption[];
  where: Field;
  other: Field;
  address: Field;
  contactRemoved?: boolean;
}) {
  const [method, setMethod] = useState(values.method ?? "");
  const [place, setPlace] = useState(where.defaultValue);
  return (
    <div className="space-y-6">
      <Choice
        prefix={prefix}
        name="method"
        legend="Pickup or delivery"
        value={method}
        error={errors.method}
        onChange={setMethod}
        options={[
          { value: "pickup", label: "Pickup" },
          { value: "delivery", label: "Delivery" },
        ]}
      />
      {method === "pickup" && (
        <div className="grid gap-6 sm:grid-cols-2">
          <SelectField
            {...where}
            label="Where"
            required
            placeholder="Choose…"
            options={[...places, { value: OTHER_WHERE, label: "Somewhere else" }]}
            onChange={(e) => setPlace(e.target.value)}
          />
          {place === OTHER_WHERE && <TextField {...other} label="Where, in a few words" required maxLength={120} hint="e.g. At the house." />}
        </div>
      )}
      {method === "delivery" &&
        (contactRemoved ? (
          <p className="text-sm text-cream/75">The delivery address was removed with the contact details.</p>
        ) : (
          <TextAreaField {...address} label="Delivery address" required maxLength={300} className="min-h-24" autoComplete="off" />
        ))}
    </div>
  );
}

/** A row of big one-tap choices (radio buttons). */
function Choice({
  prefix,
  name,
  legend,
  value,
  options,
  error,
  hint,
  onChange,
}: {
  prefix: string;
  name: string;
  legend: string;
  value: string;
  options: { value: string; label: string }[];
  error?: string;
  hint?: string;
  onChange?: (value: string) => void;
}) {
  const describedBy = error ? `${prefix}-${name}-error` : hint ? `${prefix}-${name}-hint` : undefined;
  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="label-caps text-[0.75rem]">{legend}</legend>
      <div className="mt-3 flex flex-wrap gap-3">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input
              type="radio"
              name={name}
              value={o.value}
              defaultChecked={value === o.value}
              onChange={() => onChange?.(o.value)}
              className="peer sr-only"
            />
            <span
              className={cx(
                "inline-flex min-h-12 items-center rounded-xs border border-cream/40 px-5 font-semibold text-cream",
                "peer-checked:border-gold peer-checked:bg-gold peer-checked:text-navy peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cream",
              )}
            >
              {o.label}
            </span>
          </label>
        ))}
      </div>
      {hint && !error && (
        <p id={`${prefix}-${name}-hint`} className="mt-2 text-sm text-cream/75">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${prefix}-${name}-error`} className="mt-2 text-sm font-semibold text-red-soft">
          {error}
        </p>
      )}
    </fieldset>
  );
}
