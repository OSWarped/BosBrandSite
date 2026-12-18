"use client";

import { useActionState, useState } from "react";
import { type ConfirmState, type FormState, recordStockAction, removeStockAction } from "@/app/admin/stock/actions";
import { JarSteppers } from "@/components/admin/orders/JarSteppers";
import { SelectField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import { type Item, OTHER_WHERE } from "@/lib/admin/order-labels";

const initialState: FormState = { status: "idle", version: 0 };

export type StockFormKind = "batch" | "market" | "write-off" | "count";

const BUTTONS: Record<StockFormKind, string> = {
  batch: "Record the batch",
  market: "Record the sale",
  "write-off": "Record",
  count: "Record the count",
};

type Props = {
  form: StockFormKind;
  items: Item[];
  markets: { value: string; label: string }[];
  /** Jars recorded per size, shown while counting. */
  recorded: Record<string, number>;
  today: string;
};

/** One of the four stock forms. Built for a phone, like the order form. */
export function StockForm({ form, items, markets, recorded, today }: Props) {
  const [state, action, pending] = useActionState(recordStockAction.bind(null, form), initialState);
  const values = state.values ?? { date: today };
  const errors = state.status === "error" ? (state.errors ?? {}) : {};
  const prefix = `stock-${form}`;
  const field = (name: string) => ({ id: `${prefix}-${name}`, name, defaultValue: values[name] ?? "", error: errors[name] });
  const counting = form === "count";

  return (
    <form key={state.version} action={action} className="space-y-10" noValidate>
      {state.status === "error" && state.message && (
        <div role="alert" className="border-l-2 border-red bg-navy-soft px-5 py-4 font-semibold text-red-soft">
          {state.message}
        </div>
      )}

      <fieldset className="space-y-4" aria-describedby={errors.lines ? `${prefix}-lines-error` : undefined}>
        <legend className="mb-2 font-serif text-title">{counting ? "Jars on the shelf" : "Jars"}</legend>
        {counting && (
          <p className="text-sm text-cream/75">
            Count every jar, including those made for orders not handed over yet. Leave a size empty to skip it.
          </p>
        )}
        {items.length === 0 && <p className="text-cream/75">No products are on sale. Set a product’s availability first.</p>}
        <JarSteppers
          items={items}
          values={values}
          errors={errors}
          prefix={prefix}
          allowBlank={counting}
          detail={(i) => `${recorded[i.sku] ?? 0} recorded`}
        />
        {errors.lines && (
          <p id={`${prefix}-lines-error`} className="text-sm font-semibold text-red-soft">
            {errors.lines}
          </p>
        )}
      </fieldset>

      <TextField {...field("date")} type="date" label={form === "batch" ? "Day made" : "Date"} required max={today} />

      {form === "batch" && <TextField {...field("recipeVersion")} label="Recipe version" maxLength={60} hint="Optional, as on the label." />}
      {form === "market" && <MarketFields where={field("where")} other={field("otherPlace")} amount={field("amount")} markets={markets} />}

      <TextField
        {...field("note")}
        label={form === "write-off" ? "What happened" : "Note"}
        required={form === "write-off"}
        maxLength={300}
        hint={form === "write-off" ? "e.g. Samples at the market, or Broken jar." : "Optional."}
      />

      <button type="submit" className={buttonClass("primary", "w-full sm:w-auto")} disabled={pending}>
        {pending ? "Saving…" : BUTTONS[form]}
      </button>
    </form>
  );
}

type Field = { id: string; name: string; defaultValue: string; error?: string };

function MarketFields({ where, other, amount, markets }: { where: Field; other: Field; amount: Field; markets: Props["markets"] }) {
  const [choice, setChoice] = useState(where.defaultValue);
  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <SelectField
          {...where}
          label="Where"
          required
          placeholder="Choose…"
          options={[...markets, { value: OTHER_WHERE, label: "Somewhere else" }]}
          onChange={(e) => setChoice(e.target.value)}
        />
        {choice === OTHER_WHERE && <TextField {...other} label="Where, in a few words" required maxLength={120} hint="e.g. A one-off event." />}
      </div>
      <TextField
        {...amount}
        label="Total sold (dollars)"
        inputMode="decimal"
        autoComplete="off"
        hint="Fill this in to add it to the sales log too. Leave it empty if you log the day’s total on the Sales page."
      />
    </div>
  );
}

const confirmInitial: ConfirmState = {};

/** Removes a mistake, after a tick. */
export function RemoveStock({ entryId, logged }: { entryId: string; logged: boolean }) {
  const [state, action, pending] = useActionState(removeStockAction.bind(null, entryId), confirmInitial);
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" value="yes" className="mt-1 size-4 accent-gold" />
        <span>
          Remove this entry: its jars stop counting{logged ? ", and the sale recorded with it is removed from the sales log" : ""}. Its history
          is kept.
        </span>
      </label>
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Removing…" : "Remove entry"}
      </button>
    </form>
  );
}
