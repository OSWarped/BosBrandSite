"use client";

import { useActionState } from "react";
import { type ConfirmState, cancelOrderAction, reopenOrderAction } from "@/app/admin/orders/actions";
import { buttonClass } from "@/components/ui/primitives";

const initial: ConfirmState = {};

/** Cancels an order, after a tick. */
export function CancelOrder({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(cancelOrderAction.bind(null, orderId), initial);
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" value="yes" className="mt-1 size-4 accent-gold" />
        <span>Cancel this order. It no longer counts toward sales; it can be reopened, and its history is kept.</span>
      </label>
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Cancelling…" : "Cancel order"}
      </button>
    </form>
  );
}

/** Puts a cancelled order back where it was. */
export function ReopenOrder({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(reopenOrderAction.bind(null, orderId), initial);
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Reopening…" : "Reopen order"}
      </button>
    </form>
  );
}
