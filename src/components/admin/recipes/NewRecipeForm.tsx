"use client";

import { useActionState } from "react";
import { type NewRecipeState, createRecipeAction } from "@/app/admin/recipes/actions";
import { TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: NewRecipeState = {};

/** Creates a hidden recipe and opens it for editing. Ids are prefixed ("new-recipe-"). */
export function NewRecipeForm() {
  const [state, action, pending] = useActionState(createRecipeAction, initialState);
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const field = (name: string) => ({ id: `new-recipe-${name}`, name, defaultValue: v[name] ?? "", error: e[name] });
  return (
    <form key={JSON.stringify(v)} action={action} className="max-w-2xl space-y-6" noValidate>
      {state.message && (
        <div role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft">
          {state.message}
        </div>
      )}
      <TextField {...field("title")} label="Title" required maxLength={80} />
      <TextField
        {...field("slug")}
        label="Web address"
        maxLength={60}
        autoCapitalize="none"
        spellCheck={false}
        hint="The end of the recipe’s link, e.g. banana-bites for /recipes/banana-bites. Leave blank to make it from the title. It can’t be changed later."
      />
      <TextField {...field("category")} label="Category" required maxLength={30} hint="For example, Smoothies. You can add more on the next page." />
      <TextAreaField {...field("description")} label="Description" required rows={3} maxLength={300} className="min-h-24" />
      <p className="text-sm text-cream/75">The new recipe starts hidden. Fill it in, then set it to Shown.</p>
      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Creating…" : "Create recipe"}
      </button>
    </form>
  );
}
