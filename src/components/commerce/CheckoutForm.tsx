"use client";

import { useActionState, useEffect, useRef } from "react";
import { type CheckoutState, startCheckout } from "@/app/actions/checkout";
import { buttonClass, cx } from "@/components/ui/primitives";
import { type BagLine } from "@/lib/commerce/catalog";
import { type Fulfillment, fulfillmentLabels } from "@/lib/commerce/fulfillment";

const initial: CheckoutState = { status: "idle" };

/** Sends the bag to the server, which redirects to Stripe Checkout. */
export function CheckoutForm({ lines, methods, testMode }: { lines: BagLine[]; methods: Fulfillment[]; testMode: boolean }) {
  const [state, action, pending] = useActionState(startCheckout, initial);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state.status === "error") errorRef.current?.focus();
  }, [state]);

  if (methods.length === 0) {
    return (
      <>
        <button type="button" disabled className={buttonClass("primary", "mt-6 w-full")}>
          Checkout
        </button>
        <p className="mt-3 text-center text-sm text-ink-muted">Online ordering isn’t open yet.</p>
      </>
    );
  }

  return (
    <form action={action} className="mt-6">
      <input type="hidden" name="bag" value={JSON.stringify(lines)} />

      {methods.length > 1 ? (
        <fieldset className="mb-6">
          <legend className="label-caps text-[0.75rem]">How would you like your order?</legend>
          <div className="mt-3 space-y-3">
            {methods.map((method, i) => (
              <label
                key={method}
                className="flex cursor-pointer gap-3 rounded-xs border border-navy/30 p-4 has-checked:border-navy has-checked:bg-cream"
              >
                <input type="radio" name="fulfillment" value={method} defaultChecked={i === 0} className="mt-1 accent-navy" />
                <span>
                  <span className="block font-semibold">{fulfillmentLabels[method].title}</span>
                  <span className="block text-sm text-ink-muted">{fulfillmentLabels[method].detail}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <>
          <input type="hidden" name="fulfillment" value={methods[0]} />
          <p className="mb-6 text-sm">
            <span className="font-semibold">{fulfillmentLabels[methods[0]].title}.</span>{" "}
            <span className="text-ink-muted">{fulfillmentLabels[methods[0]].detail}</span>
          </p>
        </>
      )}

      {state.status === "error" && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="mb-4 border-l-2 border-red bg-cream px-4 py-3 text-sm focus:outline-none">
          {state.message}
        </p>
      )}

      <button type="submit" disabled={pending} className={cx(buttonClass("primary", "w-full"))}>
        {pending ? "Opening secure checkout…" : "Checkout"}
      </button>
      <p className="mt-3 text-center text-sm text-ink-muted">You’ll pay securely on Stripe.</p>
      {testMode && (
        <p className="mt-3 border border-dashed border-red px-3 py-2 text-center text-sm text-red-deep">
          Test mode: no real payments are taken.
        </p>
      )}
    </form>
  );
}
