"use client";

import { useActionState } from "react";
import { type DeleteState, deleteDateAction, deleteMarketAction } from "@/app/admin/markets/actions";
import { buttonClass } from "@/components/ui/primitives";

const initialState: DeleteState = {};

/** A delete button that needs a tick first. */
export function ConfirmDelete({ kind, id, statement }: { kind: "market" | "date"; id: string; statement: string }) {
  const [state, action, pending] = useActionState(
    (kind === "market" ? deleteMarketAction : deleteDateAction).bind(null, id),
    initialState,
  );
  const label = kind === "market" ? "Delete market" : "Delete date";
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" value="yes" className="mt-1 size-4 accent-gold" />
        <span>{statement}</span>
      </label>
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Deleting…" : label}
      </button>
    </form>
  );
}
