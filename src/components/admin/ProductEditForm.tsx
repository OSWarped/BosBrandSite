"use client";

import { type ReactNode, useActionState } from "react";
import { type EditState, saveProductDraft } from "@/app/admin/products/actions";
import { SelectField, TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import type { FormValues } from "@/lib/admin/product-form";

const AVAILABILITY = [
  { value: "farmers-markets", label: "At markets and in person" },
  { value: "online", label: "Online (needs complete, approved label information)" },
  { value: "sold-out", label: "Sold out" },
  { value: "coming-soon", label: "Coming soon (must be hidden)" },
  { value: "discontinued", label: "Discontinued" },
] as const;

type Option = { value: string; label: string };

const initialState: EditState = { status: "idle", version: 0 };

export function ProductEditForm({
  slug,
  dataKey,
  initial,
  ingredients,
  recipes,
}: {
  slug: string;
  /** Changes whenever the form's own values do (saved, discarded, restored), so it remounts with them. */
  dataKey: string;
  initial: FormValues;
  ingredients: Option[];
  recipes: Option[];
}) {
  const [state, action, pending] = useActionState(saveProductDraft.bind(null, slug), initialState);
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  const text = (key: string) => (typeof values[key] === "string" ? (values[key] as string) : "");
  const chosen = (key: string) => (Array.isArray(values[key]) ? (values[key] as string[]) : []);
  const field = (id: string) => ({ id, defaultValue: text(id), error: errors[id] });
  const existing = Number(initial.variantCount);

  return (
    // Remounting re-applies the values: uncontrolled fields ignore new defaults otherwise.
    <form action={action} key={`${dataKey}:${state.version}`} className="space-y-10" noValidate>
      {state.status !== "idle" && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={`border-l-2 px-5 py-4 font-semibold ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"} bg-navy-soft`}
        >
          {state.message}
          {errors.form && <span className="mt-2 block font-normal whitespace-pre-wrap">{errors.form}</span>}
          {errors.variantCount && <span className="mt-2 block font-normal">{errors.variantCount}</span>}
        </p>
      )}

      <fieldset className="space-y-6">
        <legend className="font-serif text-title">Basics</legend>
        <TextField {...field("name")} label="Name" required maxLength={80} />
        <TextField {...field("category")} label="Category" required maxLength={80} hint="For example, Mixed Nut Butter." />
        <TextAreaField {...field("shortDescription")} label="Short description" required rows={3} hint="Shown on product cards and in search results." />
        <TextAreaField {...field("description")} label="Description" required rows={8} hint="Leave a blank line between paragraphs." />
        <TextAreaField {...field("suggestedUses")} label="Suggested uses" rows={4} hint="One per line." />
      </fieldset>

      <fieldset className="space-y-6">
        <legend className="font-serif text-title">On the site</legend>
        <fieldset>
          <legend className="label-caps text-[0.75rem]">Shown on the site</legend>
          <div className="mt-3 flex flex-wrap gap-6">
            {[
              { value: "published", label: "Shown" },
              { value: "draft", label: "Hidden" },
            ].map((o) => (
              <label key={o.value} className="flex items-center gap-2">
                <input type="radio" name="status" value={o.value} defaultChecked={text("status") === o.value} />
                {o.label}
              </label>
            ))}
          </div>
          {errors.status && <p className="mt-2 text-sm font-semibold text-red-soft">{errors.status}</p>}
        </fieldset>
        <SelectField {...field("availability")} label="Availability" required options={AVAILABILITY} />
        <Checkboxes name="featuredIngredients" legend="Featured ingredients" options={ingredients} chosen={chosen("featuredIngredients")} />
        <Checkboxes name="relatedRecipes" legend="Related recipes" options={recipes} chosen={chosen("relatedRecipes")} />
      </fieldset>

      <fieldset className="space-y-8">
        <legend className="font-serif text-title">Sizes and prices</legend>
        <input type="hidden" name="variantCount" value={text("variantCount") || String(existing)} />
        {Array.from({ length: existing + 1 }, (_, i) => {
          const key = (f: string) => `variant.${i}.${f}`;
          const isNew = i === existing;
          const priceStatus = text(key("priceStatus")) || "pending";
          return (
            <fieldset key={i} className="space-y-5 border border-cream/15 bg-navy-soft p-6">
              <legend className="px-2 font-semibold text-cream">
                {isNew ? "Add a size (optional)" : `${text(key("sizeLabel")) || "Size"}, SKU ${text(key("sku"))}`}
              </legend>
              {isNew ? (
                <TextField {...field(key("sku"))} label="SKU" hint="Letters, digits and dashes, e.g. BOS-ORIG-8OZ. Can’t be changed later." />
              ) : (
                <input type="hidden" name={key("sku")} value={text(key("sku"))} />
              )}
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField {...field(key("sizeLabel"))} label="Size label" required={!isNew} hint="As printed on the jar." />
                <TextField {...field(key("netWeightGrams"))} label="Net weight (grams)" required={!isNew} inputMode="decimal" />
              </div>
              <fieldset>
                <legend className="label-caps text-[0.75rem]">Price</legend>
                <div className="mt-3 flex flex-wrap gap-6">
                  <label className="flex items-center gap-2">
                    <input type="radio" name={key("priceStatus")} value="verified" defaultChecked={priceStatus === "verified"} />
                    Confirmed
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name={key("priceStatus")} value="pending" defaultChecked={priceStatus === "pending"} />
                    Not confirmed yet
                  </label>
                </div>
              </fieldset>
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField
                  {...field(key("price"))}
                  label="Price (USD)"
                  inputMode="decimal"
                  hint="Shown only once confirmed. While not confirmed, it’s kept as a working figure."
                />
                <TextField
                  {...field(key("priceNote"))}
                  label="What’s needed to confirm it"
                  hint="Required while the price isn’t confirmed."
                />
              </div>
            </fieldset>
          );
        })}
      </fieldset>

      <fieldset className="space-y-8">
        <legend className="font-serif text-title">Label and safety information</legend>
        <p className="text-sm text-cream/75">
          Copy these exactly from the approved label. Only confirmed facts appear on the site. Changing a fact clears the label
          approval or safety review that depends on it; give those again from the panel beside the form.
        </p>

        <Fact name="ingredients" legend="Ingredients" text={text} errors={errors} ownField>
          <TextAreaField {...field("ingredients")} label="Ingredients" rows={5} hint="One per line, in label order." />
        </Fact>

        <Fact name="allergens" legend="Allergens" text={text} errors={errors}>
          <TextAreaField {...field("allergensContains")} label="Contains" rows={4} hint="One allergen per line, e.g. Almonds." />
          <TextField {...field("allergensStatement")} label="Allergen statement" hint="As printed, if the label has one." />
          <TextField
            {...field("allergensCrossContact")}
            label="Cross-contact advisory"
            hint="For example, Made in a kitchen that also handles peanuts."
          />
        </Fact>

        <Fact name="nutrition" legend="Nutrition Facts" text={text} errors={errors}>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField {...field("nutritionServingSize")} label="Serving size" hint="For example, 2 Tbsp (32g)." />
            <TextField {...field("nutritionServings")} label="Servings per container" />
          </div>
          <TextAreaField
            {...field("nutritionRows")}
            label="Rows"
            rows={6}
            hint="One per line: Label | amount | % daily value, e.g. Total Fat | 17g | 22%. The daily value is optional."
          />
        </Fact>

        <Fact name="storage" legend="Storage instructions" text={text} errors={errors} ownField>
          <TextAreaField {...field("storage")} label="Storage instructions" rows={2} hint="As printed on the label." />
        </Fact>

        <Fact name="tcs" legend="TCS classification" text={text} errors={errors} ownField>
          <SelectField
            {...field("tcs")}
            label="Time/temperature control for safety"
            placeholder="Not decided"
            options={[
              { value: "non-tcs", label: "Not TCS (shelf stable)" },
              { value: "tcs", label: "TCS (needs time/temperature control)" },
            ]}
            hint="Only non-TCS foods can be sold online for now."
          />
        </Fact>

        <TextField {...field("recipeVersion")} label="Recipe version" hint="As on the current label, e.g. 2027-01. Recorded with each online order." />
      </fieldset>

      <fieldset className="space-y-6">
        <legend className="font-serif text-title">Search engines</legend>
        <TextField {...field("seoTitle")} label="Search title" maxLength={70} hint="Leave blank to use the name and category." />
        <TextAreaField {...field("seoDescription")} label="Search description" rows={3} maxLength={200} hint="Leave blank to use the short description." />
      </fieldset>

      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? "Saving…" : "Save draft"}
      </button>
    </form>
  );
}

/** One pending-or-confirmed label fact: its fields, then whether it's confirmed and, if not, what's needed. */
function Fact({
  name,
  legend,
  text,
  errors,
  ownField,
  children,
}: {
  name: string;
  legend: string;
  text: (key: string) => string;
  errors: Record<string, string>;
  /** The fact's value error shows on a field of the same name. */
  ownField?: boolean;
  children: ReactNode;
}) {
  const status = text(`${name}Status`) || "pending";
  return (
    <fieldset className="space-y-5 border border-cream/15 bg-navy-soft p-6">
      <legend className="px-2 font-semibold text-cream">{legend}</legend>
      {children}
      <fieldset>
        <legend className="label-caps text-[0.75rem]">{legend}: status</legend>
        <div className="mt-3 flex flex-wrap gap-6">
          <label className="flex items-center gap-2">
            <input type="radio" name={`${name}Status`} value="verified" defaultChecked={status === "verified"} />
            Confirmed
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name={`${name}Status`} value="pending" defaultChecked={status === "pending"} />
            Not confirmed yet
          </label>
        </div>
        {!ownField && errors[name] && <p className="mt-2 text-sm font-semibold text-red-soft">{errors[name]}</p>}
      </fieldset>
      <TextField
        id={`${name}Note`}
        defaultValue={text(`${name}Note`)}
        error={errors[`${name}Note`]}
        label={`${legend}: what’s needed to confirm it`}
        hint="Required while not confirmed. Anything entered above is kept as a working copy and never shown."
      />
    </fieldset>
  );
}

function Checkboxes({ name, legend, options, chosen }: { name: string; legend: string; options: Option[]; chosen: string[] }) {
  return (
    <fieldset>
      <legend className="label-caps text-[0.75rem]">{legend}</legend>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-2">
            <input type="checkbox" name={name} value={o.value} defaultChecked={chosen.includes(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
