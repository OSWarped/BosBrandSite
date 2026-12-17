"use client";

import { useActionState, useState } from "react";
import { type FormState, createPlaceAction, savePlaceAction } from "@/app/admin/delivery/actions";
import { SelectField, TextAreaField, TextField } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/primitives";
import { FormMessage } from "./FormMessage";
import { PinMap } from "./PinMap";

const initialState: FormState = { status: "idle", version: 0 };

const parsePin = (text: string) => {
  const m = text.match(/^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
};

/**
 * Adds or edits a pickup place. Ids are prefixed ("place-"): Next.js keeps
 * visited admin pages mounted (hidden), so plain ids could clash.
 */
export function PlaceForm({ id, initial, markets }: { id?: string; initial: Record<string, string>; markets: { value: string; label: string }[] }) {
  const [state, action, pending] = useActionState(id ? savePlaceAction.bind(null, id) : createPlaceAction, initialState);
  const values = state.status === "error" && state.values ? state.values : initial;
  const e = state.status === "error" ? (state.errors ?? {}) : {};
  const field = (name: string) => ({ id: `place-${name}`, name, defaultValue: values[name] ?? "", error: e[name] });
  // With a market chosen, blank name and address fields are filled in from it.
  const [fromMarket, setFromMarket] = useState(Boolean(values.marketId));
  return (
    <form key={`${JSON.stringify(initial)}-${state.version}`} action={action} className="max-w-2xl space-y-6" noValidate>
      <FormMessage state={state} />
      {markets.length > 0 && (
        <SelectField
          {...field("marketId")}
          onChange={(event) => setFromMarket(event.target.value !== "")}
          label="At one of your markets"
          placeholder="No"
          options={markets}
          hint="Fills in the market’s name and address where you leave them blank."
        />
      )}
      <TextField {...field("name")} label="Name" required={!fromMarket} maxLength={80} hint="E.g. Fulshear Farmers Market." />
      <TextAreaField
        {...field("details")}
        label="Where to find you"
        required
        rows={2}
        maxLength={300}
        className="min-h-20"
        hint="E.g. North end of the market, look for the navy tent."
      />
      <TextField {...field("street")} label="Street address" required={!fromMarket} maxLength={120} autoComplete="off" />
      <div className="grid gap-6 sm:grid-cols-[1fr_6rem_8rem]">
        <TextField {...field("city")} label="City" required={!fromMarket} maxLength={60} autoComplete="off" />
        <TextField {...field("state")} label="State" maxLength={2} autoCapitalize="characters" autoComplete="off" placeholder="TX" />
        <TextField {...field("postalCode")} label="ZIP code" required={!fromMarket} inputMode="numeric" maxLength={5} autoComplete="off" />
      </div>
      <Pin field={field("pin")} />
      <fieldset>
        <legend className="label-caps text-[0.75rem]">Offered at checkout</legend>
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
        <p className="mt-2 text-sm text-cream/75">A hidden place and its pickups aren’t offered or shown.</p>
      </fieldset>
      <div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="publicAddress"
            value="yes"
            className="mt-1 size-4 accent-gold"
            aria-invalid={e.publicAddress ? true : undefined}
            aria-describedby={e.publicAddress ? "place-publicAddress-error" : undefined}
          />
          <span>
            This is a public place, never a home. Its address is shown on the website. (Needed for a new place, or when the
            address changes.)
          </span>
        </label>
        {e.publicAddress && (
          <p id="place-publicAddress-error" className="mt-2 text-sm font-semibold text-red-soft">
            {e.publicAddress}
          </p>
        )}
      </div>
      <button type="submit" className={buttonClass("primary")} disabled={pending}>
        {pending ? "Saving…" : id ? "Save place" : "Add place"}
      </button>
    </form>
  );
}

type Field = { id: string; name: string; defaultValue: string; error?: string };

function Pin({ field }: { field: Field }) {
  const [text, setText] = useState(field.defaultValue);
  const pin = parsePin(text);
  return (
    <div className="space-y-4">
      <TextField
        {...field}
        defaultValue={undefined}
        value={text}
        onChange={(event) => setText(event.target.value)}
        label="Map pin (latitude, longitude)"
        inputMode="decimal"
        spellCheck={false}
        autoComplete="off"
        hint="Click the map below, or paste coordinates (in Google Maps, right-click the spot and click the numbers). Without a pin, Open in Maps searches for the address."
      />
      <PinMap pin={pin} onPin={(p) => setText(`${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`)} />
      {text && (
        <button type="button" className="text-sm underline decoration-gold underline-offset-4 hover:text-gold" onClick={() => setText("")}>
          Remove the pin
        </button>
      )}
    </div>
  );
}
