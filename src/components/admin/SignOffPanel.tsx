"use client";

import { useActionState } from "react";
import { type SignOffState, setProductSignOff } from "@/app/admin/products/actions";
import { buttonClass } from "@/components/ui/primitives";

type Kind = "label" | "safety";

const COPY: Record<Kind, { title: string; statement: string; give: string }> = {
  label: {
    title: "Label approval",
    statement: "I’ve checked every label fact on the preview against the printed label, and they match.",
    give: "Give label approval",
  },
  safety: {
    title: "Safety review",
    statement: "This product’s storage and food-safety requirements have been established, and the TCS classification is right.",
    give: "Give safety review",
  },
};

const initialState: SignOffState = { status: "idle" };

/**
 * The two sign-offs, each its own deliberate step (never part of the edit
 * form). Editing a fact they cover clears them; the server enforces that.
 */
export function SignOffPanel({
  slug,
  review,
  blockers,
}: {
  slug: string;
  review: Record<Kind, boolean>;
  blockers: Record<Kind, string[]>;
}) {
  return (
    <div className="space-y-6">
      {(["label", "safety"] as const).map((kind) => (
        <SignOff key={kind} slug={slug} kind={kind} approved={review[kind]} blockers={blockers[kind]} />
      ))}
    </div>
  );
}

function SignOff({ slug, kind, approved, blockers }: { slug: string; kind: Kind; approved: boolean; blockers: string[] }) {
  const [state, action, pending] = useActionState(setProductSignOff.bind(null, slug, kind, !approved), initialState);
  const copy = COPY[kind];
  return (
    <form action={action} className="space-y-3 border-t border-cream/10 pt-4">
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-cream">{copy.title}</span>
        <span className={approved ? "font-semibold text-cream" : "text-cream/75"}>{approved ? "Given" : "Not given"}</span>
      </p>
      {state.status !== "idle" && (
        <div role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-sm text-red-soft" : "text-sm text-cream"}>
          <p className="font-semibold">{state.message}</p>
          {state.problems && (
            <ul className="mt-1 list-disc pl-5">
              {state.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {approved ? (
        <button type="submit" disabled={pending} className={buttonClass("secondary")}>
          Withdraw {copy.title.toLowerCase()}
        </button>
      ) : blockers.length > 0 ? (
        <p className="text-sm text-cream/75">{blockers.join(" ")}</p>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="confirm" value="yes" required className="mt-1" />
            {copy.statement}
          </label>
          <button type="submit" disabled={pending} className={buttonClass("secondary")}>
            {copy.give}
          </button>
        </>
      )}
    </form>
  );
}
