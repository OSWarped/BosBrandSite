"use client";

import { useActionState } from "react";
import { type DeleteState, deletePickupDateAction, deletePlaceAction } from "@/app/admin/delivery/actions";
import { buttonClass } from "@/components/ui/primitives";

const initialState: DeleteState = {};

/** A delete button that needs a tick first. */
export function ConfirmDelete({ kind, id, statement }: { kind: "place" | "pickup"; id: string; statement: string }) {
  const [state, action, pending] = useActionState((kind === "place" ? deletePlaceAction : deletePickupDateAction).bind(null, id), initialState);
  const label = kind === "place" ? "Delete place" : "Delete pickup";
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
