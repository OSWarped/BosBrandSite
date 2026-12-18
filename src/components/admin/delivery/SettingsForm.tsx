"use client";

import { useActionState } from "react";
import { type FormState, saveSettingsAction } from "@/app/admin/delivery/actions";
import { SelectField, TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import { WEEKDAYS } from "@/content/schema";
import type { Outline } from "@/lib/geo/distance";
import { FormMessage } from "./FormMessage";
import { RangeFields } from "./RangeFields";

const initialState: FormState = { status: "idle", version: 0 };
const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Delivery days, range, ZIP codes, area, fee and minimum, the order deadline, the book-ahead window and pickup on/off. Ids are prefixed "settings-". */
export function SettingsForm({
  initial,
  weekChoices,
  outlines,
}: {
  initial: Record<string, string>;
  weekChoices: number[];
  outlines: Outline[];
}) {
  const [state, action, pending] = useActionState(saveSettingsAction, initialState);
  const values = state.status === "error" && state.values ? state.values : initial;
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const field = (name: string) => ({ id: `settings-${name}`, name, defaultValue: values[name] ?? "", error: e[name] });
  const days = (values.weekdays ?? "").split(",");
  const box = "flex items-center gap-2";

  return (
    <form key={`${JSON.stringify(initial)}-${state.version}`} action={action} className="space-y-10" noValidate>
      <FormMessage state={state} />
      <p className="text-sm text-cream/75">Anything left blank stays not confirmed, and nothing that needs it is offered.</p>

      <fieldset className="space-y-6">
        <legend className="font-serif text-title">Both</legend>
        <div className="grid gap-6 sm:grid-cols-2">
          <TextField {...field("cutoff")} type="time" label="Order deadline, the day before" hint="E.g. 12:00: orders for Thursday close at noon on Wednesday." />
          <SelectField
            {...field("bookAheadWeeks")}
            label="Book ahead"
            required
            options={weekChoices.map((n) => ({ value: String(n), label: n === 1 ? "1 week" : `${n} weeks` }))}
            hint="How far ahead checkout offers dates."
          />
        </div>
      </fieldset>

      <fieldset className="space-y-6">
        <legend className="font-serif text-title">Local delivery</legend>
        <label className={box}>
          <input type="checkbox" name="deliveryEnabled" value="yes" defaultChecked={values.deliveryEnabled === "yes"} className="size-4 accent-gold" />
          Offer local delivery
        </label>
        <fieldset aria-describedby={e.weekdays ? "settings-weekdays-error" : "settings-weekdays-hint"}>
          <legend className="label-caps text-[0.75rem]">Delivery days</legend>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
            {WEEKDAYS.map((w, i) => (
              <label key={w} className={box}>
                <input type="checkbox" name="weekdays" value={w} defaultChecked={days.includes(w)} className="size-4 accent-gold" />
                {DAY_LABELS[i]}
              </label>
            ))}
          </div>
          {e.weekdays ? (
            <p id="settings-weekdays-error" className="mt-2 text-sm font-semibold text-red-soft">
              {e.weekdays}
            </p>
          ) : (
            <p id="settings-weekdays-hint" className="mt-2 text-sm text-cream/75">
              Customers choose a date on one of these days. No time windows: you arrange the time.
            </p>
          )}
        </fieldset>
        <RangeFields values={values} errors={e} outlines={outlines} />
        <TextField {...field("areaDescription")} label="Area, in words" maxLength={200} hint="E.g. Fulshear and nearby Katy." />
        <div className="grid gap-6 sm:grid-cols-2">
          <TextField {...field("fee")} label="Delivery fee (dollars)" inputMode="decimal" hint="0 for free." />
          <TextField {...field("minimum")} label="Minimum order (dollars)" inputMode="decimal" hint="0 for no minimum." />
        </div>
        <TextAreaField
          {...field("skipDates")}
          label="Skip these dates"
          rows={3}
          className="min-h-24"
          spellCheck={false}
          hint="One per line, like 2027-12-24. No delivery that day. Past dates are removed when you save."
        />
      </fieldset>

      <fieldset className="space-y-6">
        <legend className="font-serif text-title">Pickup</legend>
        <label className={box}>
          <input type="checkbox" name="pickupEnabled" value="yes" defaultChecked={values.pickupEnabled === "yes"} className="size-4 accent-gold" />
          Offer pickup
        </label>
        <TextAreaField
          {...field("missedPickupNote")}
          label="If a customer can’t make their pickup"
          rows={3}
          maxLength={500}
          className="min-h-24"
          hint="Your own wording, shown with pickups and in the order email. Hidden while blank."
        />
      </fieldset>

      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}
