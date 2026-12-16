"use client";

import { useActionState } from "react";
import { type DeleteState, deleteUnpublishedProduct } from "@/app/admin/products/create-actions";
import { buttonClass } from "@/components/ui/primitives";

const initialState: DeleteState = {};

/** Shown only for a product that has never been on the site. */
export function DeleteProductPanel({ slug, name }: { slug: string; name: string }) {
  const [state, action, pending] = useActionState(deleteUnpublishedProduct.bind(null, slug), initialState);
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" value="yes" className="mt-1 size-4 accent-gold" />
        <span>Delete {name} and its draft. Its history is kept, and its web address can’t be reused.</span>
      </label>
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Deleting…" : "Delete product"}
      </button>
    </form>
  );
}
