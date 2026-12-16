"use client";

import { useActionState } from "react";
import { type CreateState, createNewProduct } from "@/app/admin/products/create-actions";
import { SelectField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: CreateState = {};

/**
 * Creates a hidden, "coming soon" product and opens it for editing. The server
 * checks everything again. Ids are prefixed: Next.js keeps visited pages
 * mounted (hidden), and the edit page's fields use the plain names.
 */
export function NewProductForm({ products }: { products: readonly { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(createNewProduct, initialState);
  const v = state.values;
  const e = state.errors ?? {};
  return (
    // The key re-applies the submitted values after React resets the form.
    <form key={JSON.stringify(v ?? null)} action={action} className="max-w-2xl space-y-6" noValidate>
      {state.message && (
        <div role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft">
          {state.message}
        </div>
      )}
      <TextField id="new-name" name="name" label="Name" required defaultValue={v?.name ?? ""} error={e.name} maxLength={80} />
      <TextField
        id="new-slug" name="slug"
        label="Web address"
        defaultValue={v?.slug ?? ""}
        error={e.slug}
        maxLength={60}
        autoCapitalize="none"
        spellCheck={false}
        hint="The end of the product’s link, e.g. honey-cinnamon for /products/honey-cinnamon. Leave blank to make it from the name. It can’t be changed later."
      />
      <TextField id="new-category" name="category" label="Category" required defaultValue={v?.category ?? "Mixed Nut Butter"} error={e.category} maxLength={60} />
      <TextField
        id="new-sku" name="sku"
        label="SKU"
        defaultValue={v?.sku ?? ""}
        error={e.sku}
        maxLength={40}
        autoCapitalize="characters"
        spellCheck={false}
        hint="Leave blank to make one, e.g. BOS-HONEY-CINNAMON-4OZ. It can’t be changed later."
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <TextField id="new-sizeLabel" name="sizeLabel" label="Size" required defaultValue={v?.sizeLabel ?? "4 oz (113 g)"} error={e.sizeLabel} maxLength={40} hint="As printed on the jar." />
        <TextField
          id="new-netWeightGrams" name="netWeightGrams"
          label="Net weight in grams"
          required
          inputMode="decimal"
          defaultValue={v?.netWeightGrams ?? "113"}
          error={e.netWeightGrams}
        />
      </div>
      <SelectField
        id="new-copyFrom" name="copyFrom"
        label="Start from"
        defaultValue={v?.copyFrom ?? ""}
        error={e.copyFrom}
        options={[{ value: "", label: "A blank product" }, ...products.map((p) => ({ value: p.value, label: `A copy of ${p.label}` }))]}
        hint="A copy brings over the descriptions, ingredients, allergens, label facts and price, all marked unconfirmed so each is checked for the new product. Sign-offs and photos aren’t copied."
      />
      <p className="text-sm text-cream/75">
        The new product starts hidden and “coming soon”. Nothing appears on the site until you fill it in and publish it.
      </p>
      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Creating…" : "Create product"}
      </button>
    </form>
  );
}
