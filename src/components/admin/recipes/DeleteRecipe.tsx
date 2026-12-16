"use client";

import { useActionState } from "react";
import { type DeleteState, deleteRecipeAction } from "@/app/admin/recipes/actions";
import { buttonClass } from "@/components/ui/primitives";

const initialState: DeleteState = {};

/** Shown only for a recipe that has never been on the site. */
export function DeleteRecipe({ slug, title }: { slug: string; title: string }) {
  const [state, action, pending] = useActionState(deleteRecipeAction.bind(null, slug), initialState);
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" value="yes" className="mt-1 size-4 accent-gold" />
        <span>Delete {title}. Its history is kept, and its web address can’t be reused.</span>
      </label>
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Deleting…" : "Delete recipe"}
      </button>
    </form>
  );
}
