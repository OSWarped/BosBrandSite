"use client";

import { useActionState, useState } from "react";
import { type RecipeState, saveRecipeAction } from "@/app/admin/recipes/actions";
import { TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import type { RecipeValues } from "@/lib/admin/recipe-editor";

const initialState: RecipeState = { status: "idle", version: 0 };
const link = "underline decoration-gold underline-offset-4 hover:text-gold disabled:opacity-40 disabled:no-underline";
const control = "block w-full rounded-xs border border-cream/40 bg-navy-soft px-3 py-2 text-cream focus:border-cream";

type Row = { key: number; name: string; quantity: string; product: string };
let nextKey = 1;
const toRows = (v: RecipeValues): Row[] => v.ingredients.map((r) => ({ ...r, key: nextKey++ }));

/**
 * The recipe edit form. Saving goes straight to the site. A blank quantity,
 * step list, prep time or serving size stays "not confirmed" (shown as
 * coming soon). Ids are prefixed ("recipe-"): Next.js keeps visited pages
 * mounted (hidden), so plain ids could clash.
 */
export function RecipeForm({ slug, initial, products }: { slug: string; initial: RecipeValues; products: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveRecipeAction.bind(null, slug), initialState);
  const values = state.status === "error" && state.values ? state.values : initial;
  return (
    <Fields
      key={`${JSON.stringify(initial)}-${state.version}`}
      action={action}
      state={state}
      values={values}
      pending={pending}
      products={products}
    />
  );
}

function Fields({
  action,
  state,
  values,
  pending,
  products,
}: {
  action: (data: FormData) => void;
  state: RecipeState;
  values: RecipeValues;
  pending: boolean;
  products: { value: string; label: string }[];
}) {
  const [rows, setRows] = useState<Row[]>(() => (values.ingredients.length ? toRows(values) : [{ key: nextKey++, name: "", quantity: "", product: "" }]));
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const field = (name: keyof RecipeValues) => ({ id: `recipe-${name}`, name, defaultValue: String(values[name] ?? ""), error: e[name] });
  const rowErrors = Object.entries(e).filter(([k]) => k.startsWith("ingredient.")).map(([, v]) => v);
  const update = (key: number, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const move = (i: number, by: number) =>
    setRows((rs) => {
      const next = [...rs];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });

  return (
    <form action={action} className="space-y-8" noValidate>
      {state.status !== "idle" && state.message && (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`border-l-2 bg-navy-soft px-5 py-4 font-semibold ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"}`}
        >
          {state.message}
        </div>
      )}
      <TextField {...field("title")} label="Title" required maxLength={80} />
      <TextAreaField {...field("description")} label="Description" required rows={3} maxLength={300} className="min-h-24" hint="Shown on the recipe card and in search results." />
      <TextField {...field("categories")} label="Categories" required maxLength={160} hint="Separated by commas, e.g. Smoothies, Breakfast." />

      <fieldset className="space-y-4">
        <legend className="font-serif text-title">Ingredients</legend>
        <p className="text-sm text-cream/75">
          One per line, in order. Leave a quantity blank until it’s been tested: the site shows it as coming soon.
        </p>
        {(e.ingredients || rowErrors.length > 0) && (
          <ul role="alert" className="list-disc pl-5 text-sm font-semibold text-red-soft">
            {e.ingredients && <li>{e.ingredients}</li>}
            {rowErrors.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        <input type="hidden" name="ingredientCount" value={rows.length} />
        <ol className="space-y-3">
          {rows.map((row, i) => (
            <li key={row.key} className="grid gap-3 border border-cream/15 bg-navy-soft p-4 sm:grid-cols-[8rem_1fr_11rem]">
              <div>
                <label htmlFor={`recipe-qty-${row.key}`} className="label-caps text-[0.7rem]">
                  Quantity {i + 1}
                </label>
                <input
                  id={`recipe-qty-${row.key}`}
                  name={`ingredient.${i}.quantity`}
                  value={row.quantity}
                  onChange={(ev) => update(row.key, { quantity: ev.target.value })}
                  maxLength={40}
                  className={`mt-1 ${control}`}
                />
              </div>
              <div>
                <label htmlFor={`recipe-name-${row.key}`} className="label-caps text-[0.7rem]">
                  Ingredient {i + 1}
                </label>
                <input
                  id={`recipe-name-${row.key}`}
                  name={`ingredient.${i}.name`}
                  value={row.name}
                  onChange={(ev) => update(row.key, { name: ev.target.value })}
                  maxLength={80}
                  className={`mt-1 ${control}`}
                />
              </div>
              <div>
                <label htmlFor={`recipe-product-${row.key}`} className="label-caps text-[0.7rem]">
                  Links to {i + 1}
                </label>
                <select
                  id={`recipe-product-${row.key}`}
                  name={`ingredient.${i}.product`}
                  value={row.product}
                  onChange={(ev) => update(row.key, { product: ev.target.value })}
                  className={`mt-1 select-arrow ${control}`}
                >
                  <option value="">No product</option>
                  {products.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-4 text-sm sm:col-span-3">
                <button type="button" className={link} disabled={i === 0} onClick={() => move(i, -1)}>
                  Move up<span className="sr-only"> ingredient {i + 1}</span>
                </button>
                <button type="button" className={link} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                  Move down<span className="sr-only"> ingredient {i + 1}</span>
                </button>
                <button type="button" className={link} onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}>
                  Remove<span className="sr-only"> ingredient {i + 1}</span>
                </button>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className={buttonClass("secondary")}
          onClick={() => setRows((rs) => [...rs, { key: nextKey++, name: "", quantity: "", product: "" }])}
        >
          Add an ingredient
        </button>
      </fieldset>

      <TextAreaField
        {...field("instructions")}
        label="Steps"
        rows={8}
        hint="One step per line. Leave blank until the steps are final: the site shows them as coming soon."
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <TextField {...field("prepTimeMinutes")} label="Prep time (minutes)" inputMode="numeric" maxLength={4} />
        <TextField {...field("servings")} label="Serves" maxLength={40} hint="For example, 1 smoothie, or 2." />
      </div>

      <fieldset>
        <legend className="label-caps text-[0.75rem]">Made with</legend>
        <div className="mt-3 flex flex-wrap gap-6">
          {products.map((p) => (
            <label key={p.value} className="flex items-center gap-2">
              <input type="checkbox" name="relatedProducts" value={p.value} defaultChecked={values.relatedProducts.includes(p.value)} />
              {p.label}
            </label>
          ))}
        </div>
        {e.relatedProducts && <p className="mt-2 text-sm font-semibold text-red-soft">{e.relatedProducts}</p>}
      </fieldset>

      <fieldset>
        <legend className="label-caps text-[0.75rem]">Shown on the site</legend>
        <div className="mt-3 flex flex-wrap gap-6">
          {[
            { value: "published", label: "Shown" },
            { value: "draft", label: "Hidden" },
          ].map((o) => (
            <label key={o.value} className="flex items-center gap-2">
              <input type="radio" name="status" value={o.value} defaultChecked={values.status === o.value} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>

      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Saving…" : "Save recipe"}
      </button>
    </form>
  );
}
