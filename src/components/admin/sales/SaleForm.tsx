"use client";

import { useActionState, useState } from "react";
import { type DeleteState, type FormState, addSaleAction, deleteSaleAction, saveSaleAction } from "@/app/admin/sales/actions";
import { SelectField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: FormState = { status: "idle", version: 0 };
const OTHER = "other";

type Props = {
  markets: { value: string; label: string }[];
  initial: Record<string, string>;
  today: string;
  /** Set when editing an entry; adding otherwise. */
  entryId?: string;
};

/** Adds a sale to the log, or edits one. Ids are prefixed by mode, since both can be mounted at once. */
export function SaleForm({ markets, initial, today, entryId }: Props) {
  const adding = !entryId;
  const [state, action, pending] = useActionState(adding ? addSaleAction : saveSaleAction.bind(null, entryId), initialState);
  const values = state.values ?? initial;
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const prefix = adding ? "sale" : "edit-sale";
  const field = (name: string) => ({ id: `${prefix}-${name}`, name, defaultValue: values[name] ?? "", error: e[name] });
  return (
    <form key={state.version} action={action} className="space-y-6" noValidate>
      {state.status !== "idle" && state.message && (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`border-l-2 bg-navy-soft px-5 py-4 font-semibold ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"}`}
        >
          {state.message}
        </div>
      )}
      <div className="grid gap-6 sm:grid-cols-2">
        <TextField {...field("date")} type="date" label="Date" required max={today} />
        <TextField
          {...field("amount")}
          label="Total sales (dollars)"
          required
          inputMode="decimal"
          autoComplete="off"
          hint="Everything taken that day or for that order, e.g. 245.50. Leave out sales tax."
        />
      </div>
      <Where field={field("where")} other={field("otherPlace")} markets={markets} />
      <TextField {...field("note")} label="Note" maxLength={300} hint="Optional, e.g. Rained out at noon." />
      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Saving…" : adding ? "Add to the log" : "Save"}
      </button>
    </form>
  );
}

type Field = { id: string; name: string; defaultValue: string; error?: string };

function Where({ field, other, markets }: { field: Field; other: Field; markets: Props["markets"] }) {
  const [where, setWhere] = useState(field.defaultValue);
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <SelectField
        {...field}
        label="Where"
        required
        placeholder="Choose…"
        options={[...markets, { value: OTHER, label: "Somewhere else" }]}
        onChange={(event) => setWhere(event.target.value)}
      />
      {where === OTHER && (
        <TextField {...other} label="Where, in a few words" required maxLength={120} hint="e.g. Private order, or a one-off event." />
      )}
    </div>
  );
}

const deleteInitial: DeleteState = {};

/** Removes an entry, after a tick. */
export function RemoveSale({ entryId }: { entryId: string }) {
  const [state, action, pending] = useActionState(deleteSaleAction.bind(null, entryId), deleteInitial);
  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-red-soft">
          {state.error}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" value="yes" className="mt-1 size-4 accent-gold" />
        <span>Remove this sale from the log. It no longer counts toward the year’s total; its history is kept.</span>
      </label>
      <button type="submit" className={buttonClass("secondary")} disabled={pending}>
        {pending ? "Removing…" : "Remove sale"}
      </button>
    </form>
  );
}
