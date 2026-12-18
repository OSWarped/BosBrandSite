import { z } from "zod";
import type { Features } from "@/config/features";
import { type FulfillmentSettings, type PickupDate, type PickupPlace, WEEKDAYS, type Weekday } from "@/content/schema";
import { formatEventDate, formatTimeRange } from "@/lib/format";
import { type Geocoded, type Point, formatMiles, milesBetween } from "@/lib/geo/distance";

/**
 * Local delivery and pickup: the only ways online orders are fulfilled under
 * the Texas Cottage Food Law (personal delivery by Bo’s, or an in-person
 * handover). Plain functions with no server or browser dependencies, so the
 * checkout form and the server apply the same rules; the server always
 * re-checks everything.
 */

export type Fulfillment = "delivery" | "pickup";

/** A date a shopper can choose: ISO value and its label (“Thursday, January 14”). */
export type DateChoice = { date: string; label: string };

export type DeliveryOption = {
  zipCodes: string[];
  areaDescription: string;
  feeCents: number;
  minimumOrderCents: number;
  weekdays: Weekday[];
  /** How far Bo’s delivers, in miles. (The base point is never sent to the browser.) */
  miles: number;
  /** The dates on offer now (may be empty, e.g. all skipped). */
  dates: DateChoice[];
};

/** One pickup a shopper can choose: a date and time at a place. */
export type PickupOption = {
  /** The pickup date's id. */
  id: string;
  name: string;
  /** Where exactly to find Bo’s. */
  details: string;
  address: string;
  /** “Open in Maps”: the pin, or a search for the address. */
  mapUrl: string;
  date: string;
  /** “Saturday, January 16, 9 – 11 am” */
  when: string;
  note?: string;
};

export type FulfillmentOptions = {
  delivery: DeliveryOption | null;
  pickup: PickupOption[];
  /** Cancelled pickups still to come, so the page can say so. */
  cancelledPickups: PickupOption[];
  /** Orders close at this time (HH:mm, Texas) the day before; null while not confirmed. */
  cutoff: string | null;
  missedPickupNote: string | null;
  bookAheadWeeks: number;
};

export type FulfillmentData = { settings: FulfillmentSettings; places: PickupPlace[]; dates: PickupDate[] };

// ---------------------------------------------------------------------------
// Dates, in Texas
// ---------------------------------------------------------------------------

/** The date and time now in Texas: { date: "2027-01-12", time: "14:05" }. */
export function texasClock(now: Date): { date: string; time: string } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  return { date, time };
}

/** Adds days to an ISO date. */
export const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const weekdayOf = (date: string): Weekday => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** Orders for `date` close at `cutoff` the day before. */
export const orderDeadline = (date: string, cutoff: string) => `${addDays(date, -1)} ${cutoff}`;

const isOpen = (date: string, cutoff: string, clock: { date: string; time: string }, lastDate: string) =>
  date <= lastDate && `${clock.date} ${clock.time}` < orderDeadline(date, cutoff);

export const placeAddress = (p: PickupPlace) => `${p.address.street}, ${p.address.city}, ${p.address.state} ${p.address.postalCode}`;

export const placeMapUrl = (p: PickupPlace) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    p.pin ? `${p.pin.lat.toFixed(6)},${p.pin.lng.toFixed(6)}` : `${p.name}, ${placeAddress(p)}`,
  )}`;

/** The delivery dates on offer: chosen weekdays, not skipped, before their deadline and within the window. */
export function deliveryDates(
  weekdays: readonly Weekday[],
  skipDates: readonly string[],
  cutoff: string,
  bookAheadWeeks: number,
  now: Date,
): DateChoice[] {
  const clock = texasClock(now);
  const lastDate = addDays(clock.date, bookAheadWeeks * 7);
  const dates: DateChoice[] = [];
  for (let date = addDays(clock.date, 1); date <= lastDate; date = addDays(date, 1)) {
    if (weekdays.includes(weekdayOf(date)) && !skipDates.includes(date) && isOpen(date, cutoff, clock, lastDate)) {
      dates.push({ date, label: formatEventDate(date) });
    }
  }
  return dates;
}

const pickupOption = (d: PickupDate, place: PickupPlace): PickupOption => ({
  id: d.id,
  name: place.name,
  details: place.details,
  address: placeAddress(place),
  mapUrl: placeMapUrl(place),
  date: d.date,
  when: `${formatEventDate(d.date)}, ${formatTimeRange(d.startTime, d.endTime)}`,
  ...(d.note && { note: d.note }),
});

/**
 * What can be offered right now: a method needs its feature flag, must be
 * switched on in the settings, and every value it depends on (and the order
 * deadline) must be verified; delivery also needs its range. Pickups need a shown place, and dates still
 * before their deadline and within the book-ahead window.
 */
export function fulfillmentOptions(
  features: Pick<Features, "commerce" | "localDelivery" | "localPickup">,
  { settings, places, dates }: FulfillmentData,
  now: Date = new Date(),
): FulfillmentOptions {
  const cutoff = settings.orderCutoff.status === "verified" ? settings.orderCutoff.value : null;
  const d = settings.localDelivery;
  const delivery =
    features.commerce &&
    features.localDelivery &&
    cutoff &&
    d.enabled &&
    d.zipCodes.status === "verified" &&
    d.areaDescription.status === "verified" &&
    d.feeCents.status === "verified" &&
    d.minimumOrderCents.status === "verified" &&
    d.weekdays.status === "verified" &&
    d.range.status === "verified"
      ? {
          zipCodes: d.zipCodes.value,
          areaDescription: d.areaDescription.value,
          feeCents: d.feeCents.value,
          minimumOrderCents: d.minimumOrderCents.value,
          weekdays: d.weekdays.value,
          miles: d.range.value.miles,
          dates: deliveryDates(d.weekdays.value, d.skipDates, cutoff, settings.bookAheadWeeks, now),
        }
      : null;

  const pickup: PickupOption[] = [];
  const cancelledPickups: PickupOption[] = [];
  if (features.commerce && features.localPickup && settings.pickupEnabled && cutoff) {
    const clock = texasClock(now);
    const lastDate = addDays(clock.date, settings.bookAheadWeeks * 7);
    const shown = new Map(places.filter((p) => p.status === "published").map((p) => [p.id, p]));
    for (const date of [...dates].sort((a, b) => (a.date + a.startTime + a.id).localeCompare(b.date + b.startTime + b.id))) {
      const place = shown.get(date.placeId);
      if (!place) continue;
      if (date.status === "cancelled") {
        if (date.date >= clock.date && date.date <= lastDate) cancelledPickups.push(pickupOption(date, place));
      } else if (date.date > clock.date && isOpen(date.date, cutoff, clock, lastDate)) {
        pickup.push(pickupOption(date, place));
      }
    }
  }

  return {
    delivery,
    pickup,
    cancelledPickups,
    cutoff,
    missedPickupNote: settings.missedPickupNote?.trim() || null,
    bookAheadWeeks: settings.bookAheadWeeks,
  };
}

export function availableMethods(options: FulfillmentOptions): Fulfillment[] {
  return [...(options.delivery && options.delivery.dates.length > 0 ? (["delivery"] as const) : []), ...(options.pickup.length > 0 ? (["pickup"] as const) : [])];
}

export const fulfillmentLabels: Record<Fulfillment, string> = {
  delivery: "Local delivery",
  pickup: "Pickup",
};

// ---------------------------------------------------------------------------
// The shopper's choice, validated on the server
// ---------------------------------------------------------------------------

const line = (max: number, required: string | null) => {
  const base = z
    .string()
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim())
    .pipe(z.string().max(max, `Please keep this under ${max} characters.`));
  return required ? base.pipe(z.string().min(1, required)) : base;
};

export const deliveryAddressSchema = z.object({
  name: line(100, "Please enter the name for the delivery."),
  line1: line(120, "Please enter the street address."),
  line2: line(120, null),
  city: line(60, "Please enter the city."),
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, "Please enter a 5-digit ZIP code.")
    .transform((zip) => zip.slice(0, 5)),
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^\d{10}$/, "Please enter a 10-digit phone number, so we can reach you about the delivery.")),
});
export type DeliveryAddress = z.infer<typeof deliveryAddressSchema>;
export type DeliveryField = keyof DeliveryAddress | "day";

export type FulfillmentChoice =
  | {
      method: "delivery";
      date: string;
      day: string;
      address: DeliveryAddress;
      feeCents: number;
      /** Set by checkDeliveryDistance: "3.2 miles", or "not checked" when the address lookup failed. */
      distance?: string;
    }
  | { method: "pickup"; location: PickupOption; window: string };

export type ChoiceResult =
  | { ok: true; choice: FulfillmentChoice }
  | { ok: false; message: string; fieldErrors?: Partial<Record<DeliveryField, string>> };

const cents = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);

/**
 * Checks the shopper's delivery or pickup choice against what is offered:
 * the delivery area (ZIP code), the minimum order, the delivery dates on
 * offer, and the pickups on offer. Anything else is refused.
 */
export function parseFulfillmentChoice(
  get: (key: string) => string,
  options: FulfillmentOptions,
  subtotalCents: number,
): ChoiceResult {
  const methods = availableMethods(options);
  const method = get("fulfillment") || methods[0];

  if (method === "delivery" && options.delivery && options.delivery.dates.length > 0) {
    const delivery = options.delivery;
    const parsed = deliveryAddressSchema.safeParse({
      name: get("name"),
      line1: get("line1"),
      line2: get("line2"),
      city: get("city"),
      zip: get("zip"),
      phone: get("phone"),
    });
    const day = delivery.dates.find((d) => d.date === get("day"));
    const fieldErrors: Partial<Record<DeliveryField, string>> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) fieldErrors[issue.path[0] as DeliveryField] ??= issue.message;
    }
    if (!day) fieldErrors.day = "Please choose a delivery date.";
    if (!parsed.success || !day) {
      return { ok: false, message: "Please check your delivery details.", fieldErrors };
    }
    if (!delivery.zipCodes.includes(parsed.data.zip)) {
      return {
        ok: false,
        message: `Sorry, we don’t deliver to ${parsed.data.zip}. Local delivery covers ${delivery.areaDescription}.`,
        fieldErrors: { zip: "Outside our delivery area." },
      };
    }
    if (subtotalCents < delivery.minimumOrderCents) {
      return { ok: false, message: `Local delivery needs an order of at least ${cents(delivery.minimumOrderCents)}.` };
    }
    return { ok: true, choice: { method: "delivery", date: day.date, day: day.label, address: parsed.data, feeCents: delivery.feeCents } };
  }

  if (method === "pickup" && options.pickup.length > 0) {
    const location = options.pickup.find((l) => l.id === get("location"));
    if (!location) return { ok: false, message: "Please choose a pickup date." };
    return { ok: true, choice: { method: "pickup", location, window: location.when } };
  }

  return { ok: false, message: "Please choose delivery or pickup." };
}

// ---------------------------------------------------------------------------
// The delivery range, checked with the address lookup
// ---------------------------------------------------------------------------

export const DISTANCE_NOT_CHECKED = "not checked";

export type DistanceResult = { ok: true; distance: string } | { ok: false; message: string };

/**
 * Applies the delivery range to an address lookup. An address found further
 * than the range is refused. If the lookup didn't find it or failed, the ZIP
 * code (already checked) has to do: the order goes through marked "not
 * checked", so Bo’s checks it before delivering.
 */
export function checkDeliveryDistance(geocoded: Geocoded, range: { base: Point; miles: number }): DistanceResult {
  if (geocoded.status !== "found") return { ok: true, distance: DISTANCE_NOT_CHECKED };
  const miles = milesBetween(range.base, geocoded.point);
  if (miles > range.miles) {
    return {
      ok: false,
      message: `Sorry, that address is about ${formatMiles(miles)} from us. Local delivery reaches ${formatMiles(range.miles)}.`,
    };
  }
  return { ok: true, distance: formatMiles(miles) };
}
