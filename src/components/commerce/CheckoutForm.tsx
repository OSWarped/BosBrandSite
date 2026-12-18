"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { type CheckoutState, startCheckout } from "@/app/actions/checkout";
import { SelectField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import { type BagLine, formatCents } from "@/lib/commerce/catalog";
import { formatMiles } from "@/lib/geo/distance";
import { type Fulfillment, type FulfillmentOptions, availableMethods, fulfillmentLabels } from "@/lib/commerce/fulfillment";
import { trackEvent } from "@/lib/analytics";
import { formatTime } from "@/lib/format";
import { COTTAGE_FOOD_DISCLOSURE } from "@/lib/regulatory";

const initial: CheckoutState = { status: "idle" };

type Props = { lines: BagLine[]; options: FulfillmentOptions; testMode: boolean; cottage: boolean };

const radioCard =
  "flex cursor-pointer gap-3 rounded-xs border border-cream/30 p-4 has-checked:border-cream has-checked:bg-navy-raised";

/**
 * Delivery or pickup details, then off to Stripe. The server re-checks every
 * choice (delivery area, minimum order, dates still open, pickups).
 */
export function CheckoutForm({ lines, options, testMode, cottage }: Props) {
  const [state, action, pending] = useActionState(startCheckout, initial);
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};
  const methods = availableMethods(options);
  const [method, setMethod] = useState<Fulfillment | undefined>(methods[0]);
  const [locationId, setLocationId] = useState(options.pickup[0]?.id);
  const errorRef = useRef<HTMLParagraphElement>(null);

  // After an error, restore the choices the shopper had made (adjusting state
  // while rendering, as React recommends, rather than in an effect).
  const [handled, setHandled] = useState(state);
  if (handled !== state) {
    setHandled(state);
    if (values.fulfillment === "delivery" || values.fulfillment === "pickup") setMethod(values.fulfillment);
    if (values.location) setLocationId(values.location);
  }

  useEffect(() => {
    if (state.status === "error") errorRef.current?.focus();
  }, [state]);

  if (methods.length === 0 || !method) {
    return (
      <>
        <button type="button" disabled className={buttonClass("primary", "mt-6 w-full")}>
          Checkout
        </button>
        <p className="mt-3 text-center text-sm text-cream/75">Online ordering isn’t open yet.</p>
      </>
    );
  }

  const delivery = options.delivery && { ...options.delivery, cutoff: options.cutoff };
  const location = options.pickup.find((l) => l.id === locationId) ?? options.pickup[0];

  return (
    <form
      action={action}
      onSubmit={() => trackEvent({ name: "begin_checkout", props: { method } })}
      noValidate
      className="mt-6"
      key={JSON.stringify(values)}
    >
      <input type="hidden" name="bag" value={JSON.stringify(lines)} />

      {methods.length > 1 ? (
        <fieldset className="mb-6">
          <legend className="label-caps text-[0.75rem]">How would you like your order?</legend>
          <div className="mt-3 space-y-3">
            {methods.map((m) => (
              <label key={m} className={radioCard}>
                <input
                  type="radio"
                  name="fulfillment"
                  value={m}
                  checked={method === m}
                  onChange={() => setMethod(m)}
                  className="mt-1 accent-gold"
                />
                <span className="font-semibold">{fulfillmentLabels[m]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <>
          <input type="hidden" name="fulfillment" value={method} />
          <p className="label-caps mb-4 text-[0.75rem]">{fulfillmentLabels[method]}</p>
        </>
      )}

      {method === "delivery" && delivery && (
        <div className="space-y-5">
          <p className="text-sm text-cream/75">
            We deliver your order ourselves to {delivery.areaDescription}, within {formatMiles(delivery.miles)} of us.{" "}
            {delivery.feeCents > 0 ? `Delivery is ${formatCents(delivery.feeCents)}` : "Delivery is free"}
            {delivery.minimumOrderCents > 0 && `, with a ${formatCents(delivery.minimumOrderCents)} minimum order`}.
          </p>
          <SelectField
            id="day"
            label="Delivery date"
            required
            options={delivery.dates.map((d) => ({ value: d.date, label: d.label }))}
            placeholder="Choose a date"
            defaultValue={values.day ?? ""}
            error={errors.day}
            hint={delivery.cutoff ? `We’ll be in touch about the time. Orders close at ${formatTime(delivery.cutoff)} the day before.` : undefined}
          />
          <TextField id="name" label="Name" required autoComplete="name" maxLength={100} defaultValue={values.name} error={errors.name} />
          <TextField id="line1" label="Street address" required autoComplete="address-line1" maxLength={120} defaultValue={values.line1} error={errors.line1} />
          <TextField id="line2" label="Apartment, suite, gate code" autoComplete="address-line2" maxLength={120} defaultValue={values.line2} error={errors.line2} />
          <div className="grid grid-cols-[1fr_7rem] gap-4">
            <TextField id="city" label="City" required autoComplete="address-level2" maxLength={60} defaultValue={values.city} error={errors.city} />
            <TextField id="zip" label="ZIP" required autoComplete="postal-code" inputMode="numeric" maxLength={10} defaultValue={values.zip} error={errors.zip} />
          </div>
          <TextField id="phone" label="Phone" type="tel" required autoComplete="tel" maxLength={20} defaultValue={values.phone} error={errors.phone} hint="So we can reach you about the delivery." />
        </div>
      )}

      {method === "pickup" && location && (
        <div className="space-y-5">
          <fieldset>
            <legend className="label-caps text-[0.75rem]">Pickup</legend>
            <div className="mt-3 space-y-3">
              {options.pickup.map((l) => (
                <label key={l.id} className={radioCard}>
                  <input
                    type="radio"
                    name="location"
                    value={l.id}
                    checked={location.id === l.id}
                    onChange={() => setLocationId(l.id)}
                    className="mt-1 accent-gold"
                  />
                  <span>
                    <span className="block font-semibold">{l.when}</span>
                    <span className="block">{l.name}</span>
                    <span className="block text-sm text-cream/75">{l.address}</span>
                    <span className="block text-sm text-cream/75">{l.details}</span>
                    {l.note && <span className="block text-sm text-cream/75">{l.note}</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-sm text-cream/75">
            <a href={location.mapUrl} target="_blank" rel="noopener" className="underline decoration-gold underline-offset-4 hover:text-gold">
              Open {location.name} in Maps
            </a>
            {options.cutoff && <> · Orders close at {formatTime(options.cutoff)} the day before.</>}
          </p>
          {options.missedPickupNote && (
            <p className="text-sm text-cream/75">
              <span className="font-semibold text-cream">If you can’t make it:</span> {options.missedPickupNote}
            </p>
          )}
        </div>
      )}

      {state.status === "error" && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="mt-6 border-l-2 border-red bg-navy px-4 py-3 text-sm focus:outline-none">
          {state.message}
        </p>
      )}

      {cottage && (
        <div className="mt-6 border border-cream/30 p-4 text-sm">
          <p className="font-semibold">{COTTAGE_FOOD_DISCLOSURE}</p>
          <p className="mt-2 text-cream/75">
            Full label information, including ingredients and allergens, is on each product’s page.
          </p>
        </div>
      )}

      <button type="submit" disabled={pending} className={buttonClass("primary", "mt-6 w-full")}>
        {pending ? "Opening secure checkout…" : "Checkout"}
      </button>
      <p className="mt-3 text-center text-sm text-cream/75">You’ll pay securely on Stripe.</p>
      {testMode && (
        <p className="mt-3 border border-dashed border-red px-3 py-2 text-center text-sm text-red-soft">
          Test mode: no real payments are taken.
        </p>
      )}
    </form>
  );
}
