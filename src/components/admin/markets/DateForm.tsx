"use client";

import { useActionState } from "react";
import { type FormState, addDatesAction, saveDateAction } from "@/app/admin/markets/actions";
import { SelectField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";

const initialState: FormState = { status: "idle", version: 0 };

const STATUS = [
  { value: "scheduled", label: "Scheduled" },
  { value: "tentative", label: "Tentative (shown as tentative)" },
  { value: "cancelled", label: "Cancelled (shown as cancelled)" },
];
const WEEKS = [1, 2, 3, 4, 6, 8, 12, 26].map((n) => ({ value: String(n), label: n === 1 ? "Just this date" : `Every week for ${n} weeks` }));

/**
 * Adds dates to a market (`marketId`), or edits one date (`eventId`). Ids
 * are prefixed by mode, since both forms can be mounted at once.
 */
export function DateForm(props: { marketId: string; initial: Record<string, string> } | { eventId: string; initial: Record<string, string> }) {
  const adding = "marketId" in props;
  const [state, action, pending] = useActionState(
    adding ? addDatesAction.bind(null, props.marketId) : saveDateAction.bind(null, props.eventId),
    initialState,
  );
  const values = state.status === "error" && state.values ? state.values : props.initial;
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const prefix = adding ? "add-date" : "edit-date";
  const field = (name: string) => ({ id: `${prefix}-${name}`, name, defaultValue: values[name] ?? "", error: e[name] });
  return (
    <form key={`${JSON.stringify(props.initial)}-${state.version}`} action={action} className="space-y-6" noValidate>
      {state.status !== "idle" && state.message && (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`border-l-2 bg-navy-soft px-5 py-4 font-semibold ${state.status === "error" ? "border-red text-red-soft" : "border-gold text-cream"}`}
        >
          {state.message}
        </div>
      )}
      <div className="grid gap-6 sm:grid-cols-3">
        <TextField {...field("date")} type="date" label="Date" required />
        <TextField {...field("startTime")} type="time" label="Starts" required />
        <TextField {...field("endTime")} type="time" label="Ends" required />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <SelectField {...field("status")} label="Status" required options={STATUS} />
        {adding && <SelectField {...field("repeatWeeks")} label="Repeat" required options={WEEKS} hint="Same day and time each week." />}
      </div>
      <TextField {...field("note")} label="Note" maxLength={200} hint="Shown with the date, e.g. Weather permitting, or why it’s cancelled." />
      <button type="submit" className={buttonClass(adding ? "secondary" : "primary")} disabled={pending}>
        {pending ? "Saving…" : adding ? "Add dates" : "Save date"}
      </button>
    </form>
  );
}
