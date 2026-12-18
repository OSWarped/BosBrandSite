import {
  type FulfillmentSettings,
  type PickupDate,
  type PickupPlace,
  type Verifiable,
  WEEKDAYS,
  type Weekday,
  fulfillmentSettings as settingsSchema,
  pickupDate as dateSchema,
  pickupPlace as placeSchema,
} from "@/content/schema";
import { addDays } from "@/lib/commerce/fulfillment";
import type { DB } from "@/lib/db/database";
import {
  type Change,
  fulfillmentIdTaken,
  readPickupDate,
  readPickupDates,
  readPlace,
  readSettings,
  removePickupDate,
  removePlace,
  writePickupDate,
  writePlace,
  writeSettings,
} from "@/lib/db/fulfillment-store";
import { readMarket } from "@/lib/db/market-store";
import { ADMIN_CHANGED_BY_PREFIX } from "@/lib/db/product-store";
import { slugFromName } from "./product-create";
import { parseDollars, plainDollars } from "./sales-editor";

/**
 * Editing delivery and pickup in /admin/delivery. Like markets there are no
 * drafts: a save goes straight to the site (and to checkout, once selling
 * online is on). Blank values stay "not confirmed", and nothing that depends
 * on them is offered. Every change is recorded in fulfillment_revisions.
 */

export type Values = Record<string, string>;
export type Errors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Errors };

type Who = { username: string; now?: Date };
const change = (who: Who, reason: string): Change => ({
  changedBy: `${ADMIN_CHANGED_BY_PREFIX}${who.username}`,
  reason,
  at: (who.now ?? new Date()).toISOString(),
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ZIP = /^\d{5}$/;
const text = (values: Values, key: string) => (values[key] ?? "").trim();
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const stillPending = <T>(before: Verifiable<T> | undefined, fallback: string): Verifiable<T> =>
  before?.status === "pending" ? { status: "pending", note: before.note } : { status: "pending", note: fallback };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const BOOK_AHEAD_CHOICES = [1, 2, 3, 4, 6, 8, 12];

// --- Settings ----------------------------------------------------------------------

/** The settings, or the starting (nothing confirmed) settings if none are saved yet. */
export function currentSettings(db: DB, start: unknown): FulfillmentSettings {
  return readSettings(db) ?? settingsSchema.parse(start);
}

const value = <T>(v: Verifiable<T>) => (v.status === "verified" ? v.value : undefined);

export const settingsToValues = (s: FulfillmentSettings): Values => {
  const d = s.localDelivery;
  const fee = value(d.feeCents);
  const minimum = value(d.minimumOrderCents);
  return {
    deliveryEnabled: d.enabled ? "yes" : "",
    weekdays: (value(d.weekdays) ?? []).join(","),
    zipCodes: (value(d.zipCodes) ?? []).join(", "),
    areaDescription: value(d.areaDescription) ?? "",
    fee: fee === undefined ? "" : plainDollars(fee),
    minimum: minimum === undefined ? "" : plainDollars(minimum),
    skipDates: d.skipDates.join("\n"),
    rangeBase: d.range.status === "verified" ? `${d.range.value.base.lat}, ${d.range.value.base.lng}` : "",
    rangeMiles: d.range.status === "verified" ? String(d.range.value.miles) : "",
    cutoff: value(s.orderCutoff) ?? "",
    bookAheadWeeks: String(s.bookAheadWeeks),
    pickupEnabled: s.pickupEnabled ? "yes" : "",
    missedPickupNote: s.missedPickupNote ?? "",
  };
};

/** What isn't confirmed yet, in words, for the admin page. */
export function missingSettings(s: FulfillmentSettings): { delivery: string[]; both: string[] } {
  const d = s.localDelivery;
  const delivery = [
    d.weekdays.status === "pending" && "delivery days",
    d.zipCodes.status === "pending" && "ZIP codes",
    d.areaDescription.status === "pending" && "area description",
    d.feeCents.status === "pending" && "delivery fee",
    d.minimumOrderCents.status === "pending" && "minimum order",
    d.range.status === "pending" && "delivery range",
  ].filter((x): x is string => Boolean(x));
  return { delivery, both: s.orderCutoff.status === "pending" ? ["order deadline"] : [] };
}

/** Checks the settings form. Blank means "not confirmed yet"; anything filled in is confirmed. */
export function settingsFromValues(values: Values, base: FulfillmentSettings, today: string): Result<FulfillmentSettings> {
  const errors: Errors = {};
  const d = base.localDelivery;

  const weekdayText = text(values, "weekdays");
  const weekdays = weekdayText ? [...new Set(weekdayText.split(",").map((w) => w.trim()))] : [];
  if (weekdays.some((w) => !(WEEKDAYS as readonly string[]).includes(w))) errors.weekdays = "Choose days of the week.";
  const orderedDays = WEEKDAYS.filter((w) => weekdays.includes(w));

  const zipText = text(values, "zipCodes");
  const zips = [...new Set(zipText.split(/[\s,;]+/).filter(Boolean))];
  const badZip = zips.find((z) => !ZIP.test(z));
  if (badZip) errors.zipCodes = `“${badZip.slice(0, 12)}” isn’t a 5-digit ZIP code.`;
  else if (zips.length > 200) errors.zipCodes = "That’s more than 200 ZIP codes.";

  const area = text(values, "areaDescription");
  if (area.length > 200) errors.areaDescription = "Keep it to 200 characters or fewer.";

  const money = (key: string) => {
    const t = text(values, key);
    if (!t) return undefined;
    const cents = parseDollars(t);
    if (cents === null) errors[key] = "Enter dollars and cents, e.g. 5.00 (0 for free).";
    else if (cents > 100_000) errors[key] = "That’s more than $1,000. Check the amount.";
    return cents ?? undefined;
  };
  const fee = money("fee");
  const minimum = money("minimum");

  const skipDates: string[] = [];
  for (const line of text(values, "skipDates").split(/[\s,;]+/).filter(Boolean)) {
    if (!validDate(line)) errors.skipDates = `“${line.slice(0, 12)}” isn’t a date like 2027-12-25.`;
    // Past dates no longer matter, so they're dropped.
    else if (line > today && !skipDates.includes(line)) skipDates.push(line);
  }
  skipDates.sort();
  if (skipDates.length > 100) errors.skipDates = "Keep it to 100 dates or fewer.";

  // The range: both the base pin and the miles, or neither (not confirmed yet).
  const baseText = text(values, "rangeBase");
  const milesText = text(values, "rangeMiles");
  const rangeBase = parsePin(baseText);
  if (typeof rangeBase === "string") errors.rangeBase = rangeBase.replace("the pin", "the base");
  const miles = milesText ? Number(milesText) : null;
  if (miles !== null && (!Number.isFinite(miles) || miles < 0.5 || miles > 50)) errors.rangeMiles = "Enter miles between 0.5 and 50, e.g. 12.";
  if (baseText && !milesText) errors.rangeMiles = "Enter how many miles you deliver, or clear the base too.";
  if (milesText && !baseText) errors.rangeBase = "Click the map to set your base, or clear the miles too.";

  const cutoff = text(values, "cutoff");
  if (cutoff && !TIME.test(cutoff)) errors.cutoff = "Enter a time, e.g. 12:00.";

  const weeks = Number(text(values, "bookAheadWeeks") || String(base.bookAheadWeeks));
  if (!BOOK_AHEAD_CHOICES.includes(weeks)) errors.bookAheadWeeks = "Choose how many weeks.";

  const note = text(values, "missedPickupNote");
  if (note.length > 500) errors.missedPickupNote = "Keep it to 500 characters or fewer.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: settingsSchema.parse({
      bookAheadWeeks: weeks,
      orderCutoff: cutoff ? { status: "verified", value: cutoff } : stillPending(base.orderCutoff, "Order deadline to be set"),
      ...(note && { missedPickupNote: note }),
      localDelivery: {
        enabled: text(values, "deliveryEnabled") === "yes",
        zipCodes: zips.length > 0 ? { status: "verified", value: zips } : stillPending(d.zipCodes, "Delivery ZIP codes to be chosen"),
        areaDescription: area ? { status: "verified", value: area } : stillPending(d.areaDescription, "Delivery area description to be written"),
        feeCents: fee !== undefined ? { status: "verified", value: fee } : stillPending(d.feeCents, "Delivery fee to be set"),
        minimumOrderCents:
          minimum !== undefined ? { status: "verified", value: minimum } : stillPending(d.minimumOrderCents, "Minimum order to be set"),
        weekdays: orderedDays.length > 0 ? { status: "verified", value: orderedDays } : stillPending(d.weekdays, "Delivery days to be set"),
        skipDates,
        range:
          rangeBase && typeof rangeBase === "object" && miles !== null
            ? { status: "verified", value: { base: rangeBase, miles: Math.round(miles * 10) / 10 } }
            : stillPending(d.range, "Delivery range to be set"),
      },
      pickupEnabled: text(values, "pickupEnabled") === "yes",
    }),
  };
}

export function updateSettings(db: DB, values: Values, start: unknown, who: Who & { today: string }): Result<{ changed: boolean }> {
  return db.transaction((): Result<{ changed: boolean }> => {
    const existing = currentSettings(db, start);
    const checked = settingsFromValues(values, existing, who.today);
    if (!checked.ok) return checked;
    if (readSettings(db) && same(checked.value, existing)) return { ok: true, value: { changed: false } };
    writeSettings(db, checked.value, change(who, "Settings edited."));
    return { ok: true, value: { changed: true } };
  })();
}

// --- Places ------------------------------------------------------------------------

/** A rough box around Texas, to catch a pin with latitude and longitude swapped or mistyped. */
const IN_TEXAS = (lat: number, lng: number) => lat >= 25.5 && lat <= 36.6 && lng >= -106.7 && lng <= -93.4;

/** "29.6931, -95.8987" → a pin, null for blank, or an error message. */
export function parsePin(value: string): { lat: number; lng: number } | null | string {
  const t = value.trim();
  if (!t) return null;
  const m = t.match(/^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/);
  if (!m) return "Enter the pin as latitude, longitude, e.g. 29.6931, -95.8987.";
  const [lat, lng] = [Number(m[1]), Number(m[2])];
  if (!IN_TEXAS(lat, lng)) return "That pin isn’t in Texas. Latitude comes first (about 29.7), then longitude (about −95.9).";
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

export const placeToValues = (p: PickupPlace): Values => ({
  name: p.name,
  details: p.details,
  street: p.address.street,
  city: p.address.city,
  state: p.address.state,
  postalCode: p.address.postalCode,
  pin: p.pin ? `${p.pin.lat}, ${p.pin.lng}` : "",
  marketId: p.marketId ?? "",
  status: p.status,
  publicAddress: "",
});

/**
 * Checks the place form. Picking a market fills in its name and address
 * where those are left blank. The address is shown on the site, so a new
 * address needs the "public place" box ticked.
 */
export function placeFromValues(db: DB, values: Values, id: string, base?: PickupPlace): Result<PickupPlace> {
  const errors: Errors = {};
  const marketId = text(values, "marketId");
  const market = marketId ? readMarket(db, marketId) : null;
  if (marketId && !market) errors.marketId = "Choose one of your markets, or none.";

  const pick = (key: string, fromMarket: string | undefined) => text(values, key) || (market ? (fromMarket ?? "") : "");
  const name = pick("name", market?.name);
  const street = pick("street", market?.address.street);
  const city = pick("city", market?.address.city);
  const state = (pick("state", market?.address.state) || "TX").toUpperCase();
  const postalCode = pick("postalCode", market?.address.postalCode);
  const details = text(values, "details");

  if (!name) errors.name = "Name is required.";
  else if (name.length > 80) errors.name = "Keep it to 80 characters or fewer.";
  if (!details) errors.details = "Say where to find you, e.g. North end of the market, look for the navy tent.";
  else if (details.length > 300) errors.details = "Keep it to 300 characters or fewer.";
  if (!street) errors.street = "Street address is required.";
  else if (street.length > 120) errors.street = "Keep it to 120 characters or fewer.";
  if (!city) errors.city = "City is required.";
  else if (city.length > 60) errors.city = "Keep it to 60 characters or fewer.";
  if (state !== "TX") errors.state = "Pickup is in Texas: TX.";
  if (!ZIP.test(postalCode)) errors.postalCode = "Enter the 5-digit ZIP code.";

  const pin = parsePin(text(values, "pin"));
  if (typeof pin === "string") errors.pin = pin;

  const status = text(values, "status") || "published";
  if (status !== "published" && status !== "draft") errors.status = "Choose shown or hidden.";

  const address = { street, city, state, postalCode };
  const addressChanged = !base || !same(base.address, address);
  if (addressChanged && text(values, "publicAddress") !== "yes") {
    errors.publicAddress = "Tick the box to confirm this is a public place: its address is shown on the website.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: placeSchema.parse({
      id,
      status,
      name,
      details,
      address,
      ...(pin && typeof pin === "object" && { pin }),
      ...(market && { marketId: market.id }),
    }),
  };
}

function freeId(db: DB, base: string, taken: (id: string) => boolean = () => false): string {
  const root = base.slice(0, 60).replace(/-+$/, "") || "pickup";
  for (let n = 1; ; n++) {
    const id = n === 1 ? root : `${root}-${n}`;
    const used =
      taken(id) ||
      fulfillmentIdTaken(db, id) ||
      db.prepare("SELECT 1 FROM pickup_places WHERE id = ? UNION ALL SELECT 1 FROM pickup_dates WHERE id = ?").get(id, id);
    if (!used) return id;
  }
}

export function createPlace(db: DB, values: Values, who: Who): Result<string> {
  return db.transaction((): Result<string> => {
    const checked = placeFromValues(db, values, "pending");
    if (!checked.ok) return checked;
    const id = freeId(db, slugFromName(checked.value.name));
    writePlace(db, { ...checked.value, id }, change(who, "Added."));
    return { ok: true, value: id };
  })();
}

export function updatePlace(db: DB, id: string, values: Values, who: Who): Result<{ changed: boolean }> {
  return db.transaction((): Result<{ changed: boolean }> => {
    const existing = readPlace(db, id);
    if (!existing) return { ok: false, errors: { form: "There is no such pickup place." } };
    const checked = placeFromValues(db, values, id, existing);
    if (!checked.ok) return checked;
    if (same(placeSchema.parse(checked.value), placeSchema.parse(existing))) return { ok: true, value: { changed: false } };
    const reason =
      checked.value.status !== existing.status ? (checked.value.status === "draft" ? "Hidden." : "Shown.") : "Edited.";
    writePlace(db, checked.value, change(who, reason));
    return { ok: true, value: { changed: true } };
  })();
}

export function deletePlace(db: DB, id: string, who: Who): void {
  db.transaction(() => removePlace(db, id, change(who, "Deleted (it never had pickup dates).")))();
}

// --- Pickup dates ------------------------------------------------------------------

const MAX_REPEAT_WEEKS = 26;

export const pickupDateToValues = (d: PickupDate): Values => ({
  date: d.date,
  startTime: d.startTime,
  endTime: d.endTime,
  status: d.status,
  note: d.note ?? "",
});

type DateFields = Pick<PickupDate, "date" | "startTime" | "endTime" | "status" | "note">;

function dateFromValues(values: Values, today: string, allowPast: boolean): Result<DateFields> {
  const errors: Errors = {};
  const date = text(values, "date");
  if (!validDate(date)) errors.date = "Enter a date.";
  else if (!allowPast && date <= today) errors.date = "Choose a date after today: orders close the day before.";
  const startTime = text(values, "startTime");
  const endTime = text(values, "endTime");
  if (!TIME.test(startTime)) errors.startTime = "Enter a start time.";
  if (!TIME.test(endTime)) errors.endTime = "Enter an end time.";
  else if (TIME.test(startTime) && endTime <= startTime) errors.endTime = "The end time must be after the start time.";
  const status = text(values, "status") || "scheduled";
  if (status !== "scheduled" && status !== "cancelled") errors.status = "Choose a status.";
  const note = text(values, "note");
  if (note.length > 200) errors.note = "Keep the note to 200 characters or fewer.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { date, startTime, endTime, status: status as PickupDate["status"], ...(note && { note }) } };
}

/** Adds a pickup, or the same day and time for several weeks running. Refused if the place already has one on any of those days. */
export function addPickupDates(db: DB, placeId: string, values: Values, who: Who & { today: string }): Result<string[]> {
  const checked = dateFromValues(values, who.today, false);
  const repeat = Number(text(values, "repeatWeeks") || "1");
  const errors: Errors = checked.ok ? {} : { ...checked.errors };
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > MAX_REPEAT_WEEKS) errors.repeatWeeks = "Choose how many weeks.";
  if (!readPlace(db, placeId)) errors.form = "There is no such pickup place.";
  if (Object.keys(errors).length > 0 || !checked.ok) return { ok: false, errors };

  const days = Array.from({ length: repeat }, (_, i) => addDays(checked.value.date, i * 7));
  const existing = new Set(readPickupDates(db, placeId).map((d) => d.date));
  const clash = days.find((d) => existing.has(d));
  if (clash) return { ok: false, errors: { date: `This place already has a pickup on ${clash}. Edit that one instead.` } };

  return db.transaction((): Result<string[]> => {
    const made: string[] = [];
    const batch = change(who, repeat === 1 ? "Pickup added." : `Pickup added (one of ${repeat} weekly).`);
    for (const date of days) {
      const id = freeId(db, `${placeId}-${date}`, (candidate) => made.includes(candidate));
      writePickupDate(db, { ...checked.value, date, id, placeId }, batch);
      made.push(id);
    }
    return { ok: true, value: made };
  })();
}

export function updatePickupDate(db: DB, id: string, values: Values, who: Who & { today: string }): Result<{ changed: boolean }> {
  return db.transaction((): Result<{ changed: boolean }> => {
    const existing = readPickupDate(db, id);
    if (!existing) return { ok: false, errors: { form: "There is no such pickup date." } };
    // An existing date may be in the past (e.g. to add a note); moving one needs a future date.
    const checked = dateFromValues(values, who.today, text(values, "date") === existing.date);
    if (!checked.ok) return checked;
    const updated = dateSchema.parse({ ...checked.value, id, placeId: existing.placeId });
    if (updated.date !== existing.date && readPickupDates(db, existing.placeId).some((d) => d.date === updated.date)) {
      return { ok: false, errors: { date: "This place already has a pickup that day." } };
    }
    if (same(updated, dateSchema.parse(existing))) return { ok: true, value: { changed: false } };
    const reason =
      updated.status !== existing.status ? (updated.status === "cancelled" ? "Pickup cancelled." : "Pickup back on.") : "Pickup edited.";
    writePickupDate(db, updated, change(who, reason));
    return { ok: true, value: { changed: true } };
  })();
}

export function deletePickupDate(db: DB, id: string, who: Who): string {
  return db.transaction(() => removePickupDate(db, id, change(who, "Pickup deleted.")))();
}

/** For the weekday checkboxes. */
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  sunday: "Sunday",
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
};
