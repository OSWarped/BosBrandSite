"use client";

import { useActionState } from "react";
import { type FormState, addPickupDatesAction, savePickupDateAction } from "@/app/admin/delivery/actions";
import { SelectField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import { FormMessage } from "./FormMessage";

const initialState: FormState = { status: "idle", version: 0 };
const STATUS = [
  { value: "scheduled", label: "On" },
  { value: "cancelled", label: "Cancelled (shown as cancelled, not offered)" },
];
const WEEKS = [1, 2, 3, 4, 6, 8, 12, 26].map((n) => ({ value: String(n), label: n === 1 ? "Just this date" : `Every week for ${n} weeks` }));

/** Adds pickups at a place (`placeId`), or edits one (`dateId`). Ids are prefixed by mode, since both forms can be mounted at once. */
export function PickupDateForm(props: { placeId: string; initial: Record<string, string> } | { dateId: string; initial: Record<string, string> }) {
  const adding = "placeId" in props;
  const [state, action, pending] = useActionState(
    adding ? addPickupDatesAction.bind(null, props.placeId) : savePickupDateAction.bind(null, props.dateId),
    initialState,
  );
  const values = state.status === "error" && state.values ? state.values : props.initial;
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const prefix = adding ? "add-pickup" : "edit-pickup";
  const field = (name: string) => ({ id: `${prefix}-${name}`, name, defaultValue: values[name] ?? "", error: e[name] });
  return (
    <form key={`${JSON.stringify(props.initial)}-${state.version}`} action={action} className="space-y-6" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-6 sm:grid-cols-3">
        <TextField {...field("date")} type="date" label="Date" required />
        <TextField {...field("startTime")} type="time" label="From" required />
        <TextField {...field("endTime")} type="time" label="Until" required />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <SelectField {...field("status")} label="Status" required options={STATUS} />
        {adding && <SelectField {...field("repeatWeeks")} label="Repeat" required options={WEEKS} hint="Same day and time each week." />}
      </div>
      <TextField {...field("note")} label="Note" maxLength={200} hint="Shown with the pickup, e.g. Weather permitting." />
      <button type="submit" className={buttonClass(adding ? "secondary" : "primary")} disabled={pending}>
        {pending ? "Saving…" : adding ? "Add pickup" : "Save pickup"}
      </button>
    </form>
  );
}
