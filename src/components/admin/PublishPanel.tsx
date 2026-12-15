"use client";

import { useActionState } from "react";
import {
  type PublishState,
  publishProduct,
} from "@/app/admin/products/actions";
import { TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: PublishState = { status: "idle" };

/** Publishes the draft. The server re-checks every rule; the list on the page is only a preview of them. */
export function PublishPanel({
  slug,
  hasDraft,
}: {
  slug: string;
  hasDraft: boolean;
}) {
  const [state, action, pending] = useActionState(
    publishProduct.bind(null, slug),
    initialState,
  );
  // "Published" belongs to the state with no draft; a refusal to the draft it refused.
  const show =
    state.status === "published"
      ? !hasDraft
      : state.status === "error" && hasDraft;
  const message = show && (
    <div
      role={state.status === "error" ? "alert" : "status"}
      className={`border-l-2 bg-navy-soft px-5 py-4 ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"}`}
    >
      <p className="font-semibold">{state.message}</p>
      {state.problems && (
        <ul className="mt-2 list-disc pl-5">
          {state.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
  if (!hasDraft) return message || null;
  return (
    <form action={action} className="space-y-5">
      {message}
      <TextField
        id="reason"
        label="Note for the history"
        maxLength={500}
        hint="What changed and why, e.g. “New price from the market”."
      />
      <button
        type="submit"
        disabled={pending}
        className={buttonClass("primary")}
      >
        {pending ? "Publishing…" : "Publish"}
      </button>
    </form>
  );
}
