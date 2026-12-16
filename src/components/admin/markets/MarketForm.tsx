"use client";

import { useActionState } from "react";
import { type FormState, createMarketAction, saveMarketAction } from "@/app/admin/markets/actions";
import { TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: FormState = { status: "idle", version: 0 };

/**
 * Adds or edits a market. Ids are prefixed ("market-"): Next.js keeps
 * visited admin pages mounted (hidden), so plain ids could clash.
 */
export function MarketForm({ id, initial }: { id?: string; initial: Record<string, string> }) {
  const [state, action, pending] = useActionState(id ? saveMarketAction.bind(null, id) : createMarketAction, initialState);
  const values = state.status === "error" && state.values ? state.values : initial;
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const field = (name: string) => ({ id: `market-${name}`, name, defaultValue: values[name] ?? "", error: e[name] });
  return (
    <form key={`${JSON.stringify(initial)}-${state.version}`} action={action} className="max-w-2xl space-y-6" noValidate>
      {state.status !== "idle" && state.message && (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`border-l-2 bg-navy-soft px-5 py-4 font-semibold ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"}`}
        >
          {state.message}
        </div>
      )}
      <TextField {...field("name")} label="Name" required maxLength={80} />
      <TextField {...field("street")} label="Street address" required maxLength={120} autoComplete="off" />
      <div className="grid gap-6 sm:grid-cols-[1fr_6rem_8rem]">
        <TextField {...field("city")} label="City" required maxLength={60} autoComplete="off" />
        <TextField {...field("state")} label="State" required maxLength={2} autoCapitalize="characters" autoComplete="off" />
        <TextField {...field("postalCode")} label="ZIP code" required inputMode="numeric" maxLength={5} autoComplete="off" />
      </div>
      <TextField {...field("regularSchedule")} label="Regular schedule" maxLength={80} hint="For example, Saturdays, 8 am – noon." />
      <TextAreaField {...field("description")} label="Description" rows={3} maxLength={300} className="min-h-24" />
      <TextField {...field("websiteUrl")} label="Market website" inputMode="url" maxLength={300} spellCheck={false} />
      <TextField
        {...field("directionsUrl")}
        label="Directions link"
        inputMode="url"
        maxLength={500}
        spellCheck={false}
        hint="Leave blank to use a map search for the address."
      />
      <fieldset>
        <legend className="label-caps text-[0.75rem]">Shown on Find Us</legend>
        <div className="mt-3 flex flex-wrap gap-6">
          {[
            { value: "published", label: "Shown" },
            { value: "draft", label: "Hidden" },
          ].map((o) => (
            <label key={o.value} className="flex items-center gap-2">
              <input type="radio" name="status" value={o.value} defaultChecked={(values.status || "published") === o.value} />
              {o.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-cream/75">A hidden market and its dates don’t appear on the site.</p>
      </fieldset>
      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Saving…" : id ? "Save market" : "Add market"}
      </button>
    </form>
  );
}
