"use client";

import { useState, useTransition } from "react";
import { suggestZipsAction } from "@/app/admin/delivery/actions";
import { TextField } from "@/components/forms/fields";
import { FULSHEAR, TileMap, zoomToFit } from "@/components/map/TileMap";
import { buttonClass } from "@/components/ui/primitives";
import type { Outline } from "@/lib/geo/distance";

const parsePoint = (text: string) => {
  const m = text.match(/^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
};

/** The box around a circle, for fitting the map to it. */
const circleBounds = (c: { lat: number; lng: number }, miles: number) => {
  const dLat = miles / 69;
  const dLng = miles / (69 * Math.cos((c.lat * Math.PI) / 180));
  return { south: c.lat - dLat, north: c.lat + dLat, west: c.lng - dLng, east: c.lng + dLng };
};

/**
 * The delivery range (a base point and miles) and the ZIP codes, with a map
 * showing the range as a circle and the saved ZIP codes' outlines. Fields
 * are prefixed "settings-" like the rest of the settings form.
 */
export function RangeFields({
  values,
  errors,
  outlines,
}: {
  values: Record<string, string>;
  errors: Record<string, string | undefined>;
  outlines: Outline[];
}) {
  const [base, setBase] = useState(values.rangeBase ?? "");
  const [miles, setMiles] = useState(values.rangeMiles ?? "");
  const [zips, setZips] = useState(values.zipCodes ?? "");
  const [suggested, setSuggested] = useState<{ zips?: string[]; error?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const point = parsePoint(base);
  const radius = Number(miles);
  const circle = point && Number.isFinite(radius) && radius > 0 ? { center: point, miles: Math.min(radius, 50) } : null;
  const start = circle ? { center: circle.center, zoom: zoomToFit(circleBounds(circle.center, circle.miles), 640, 360) } : { center: point ?? FULSHEAR, zoom: point ? 13 : 11 };

  const suggest = () =>
    startTransition(async () => {
      setSuggested(await suggestZipsAction(base, miles));
    });

  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-[2fr_1fr]">
        <TextField
          id="settings-rangeBase"
          name="rangeBase"
          label="Your base (latitude, longitude)"
          value={base}
          onChange={(e) => setBase(e.target.value)}
          error={errors.rangeBase}
          inputMode="decimal"
          autoComplete="off"
          hint="Where you deliver from. Click the map, or paste coordinates. Never shown to customers."
        />
        <TextField
          id="settings-rangeMiles"
          name="rangeMiles"
          label="Delivery range (miles)"
          value={miles}
          onChange={(e) => setMiles(e.target.value)}
          error={errors.rangeMiles}
          inputMode="decimal"
          autoComplete="off"
          hint="Straight line, e.g. 12."
        />
      </div>
      <TileMap
        name="range"
        height={360}
        key={`${start.center.lat},${start.center.lng},${start.zoom}`}
        start={start}
        pin={point}
        circle={circle}
        outlines={outlines}
        onPick={(p) => setBase(`${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`)}
        home={point && { point, label: "Back to the base" }}
        hint="Click to set your base. The gold circle is your range; shaded areas are your saved ZIP codes."
      />
      <p className="text-sm text-cream/75">
        Checkout checks both: the ZIP code must be on your list, and the address must be within your range. If the address
        lookup can’t find it, the order still goes through and its email says “distance not checked”.
      </p>

      <div className="space-y-3">
        <TextField
          id="settings-zipCodes"
          name="zipCodes"
          label="ZIP codes"
          value={zips}
          onChange={(e) => setZips(e.target.value)}
          error={errors.zipCodes}
          inputMode="numeric"
          hint="Separated by commas, e.g. 77441, 77494. Checkout refuses any other ZIP. Saving draws them on the map."
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass("secondary")} onClick={suggest} disabled={pending || !circle}>
            {pending ? "Looking…" : "Suggest ZIP codes in range"}
          </button>
          {!circle && <span className="text-sm text-cream/75">Set your base and miles first.</span>}
        </div>
        <div aria-live="polite" className="text-sm">
          {suggested?.error && <p className="font-semibold text-red-soft">{suggested.error}</p>}
          {suggested?.zips &&
            (suggested.zips.length === 0 ? (
              <p>No ZIP code areas reach into that range.</p>
            ) : (
              <div className="space-y-2 border-l-2 border-gold pl-4">
                <p>
                  {suggested.zips.length} ZIP code area(s) reach into the range: {suggested.zips.join(", ")}. Some may only
                  touch its edge; the distance check still applies.
                </p>
                <button
                  type="button"
                  className="underline decoration-gold underline-offset-4 hover:text-gold"
                  onClick={() => setZips(suggested.zips!.join(", "))}
                >
                  Use these ZIP codes
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
