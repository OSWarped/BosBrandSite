import { type Market, type MarketEvent, market as marketSchema, marketEvent as eventSchema } from "@/content/schema";
import type { DB } from "@/lib/db/database";
import {
  type Change,
  idTaken,
  readEvent,
  readEvents,
  readMarket,
  removeEvent,
  removeMarket,
  writeEvent,
  writeMarket,
} from "@/lib/db/market-store";
import { ADMIN_CHANGED_BY_PREFIX } from "@/lib/db/product-store";
import { slugFromName } from "./product-create";

/**
 * Editing farmers markets and their dates in /admin. Unlike products there
 * are no drafts: a save goes straight to the Find Us page. Every change is
 * recorded in market_revisions.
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

const MAX_REPEAT_WEEKS = 26;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Same content, whatever the key order. */
const sameMarket = (a: Market, b: Market) => JSON.stringify(marketSchema.parse(a)) === JSON.stringify(marketSchema.parse(b));
const sameEvent = (a: MarketEvent, b: MarketEvent) => JSON.stringify(eventSchema.parse(a)) === JSON.stringify(eventSchema.parse(b));

const text = (values: Values, key: string) => (values[key] ?? "").trim();

/** An http(s) address, or an error. Blank is allowed (optional). */
function webAddress(value: string): { url?: string; error?: string } {
  if (!value) return {};
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".")) throw new Error();
    return { url: url.toString() };
  } catch {
    return { error: "Enter a web address, e.g. https://example.com." };
  }
}

// --- Markets -----------------------------------------------------------------------

export const marketToValues = (m: Market): Values => ({
  name: m.name,
  description: m.description ?? "",
  street: m.address.street,
  city: m.address.city,
  state: m.address.state,
  postalCode: m.address.postalCode,
  regularSchedule: m.regularSchedule ?? "",
  websiteUrl: m.websiteUrl ?? "",
  directionsUrl: m.directionsUrl ?? "",
  status: m.status,
});

/** Checks the market form. `id` is the existing market's, or "" for a new one (filled in on create). */
export function marketFromValues(values: Values, id: string, base?: Market): Result<Market> {
  const errors: Errors = {};
  const required = (key: string, label: string, max: number) => {
    const v = text(values, key);
    if (!v) errors[key] = `${label} is required.`;
    else if (v.length > max) errors[key] = `Keep it to ${max} characters or fewer.`;
    return v;
  };
  const optional = (key: string, max: number) => {
    const v = text(values, key);
    if (v.length > max) errors[key] = `Keep it to ${max} characters or fewer.`;
    return v || undefined;
  };
  const name = required("name", "Name", 80);
  const street = required("street", "Street address", 120);
  const city = required("city", "City", 60);
  const state = text(values, "state").toUpperCase() || "TX";
  if (!/^[A-Z]{2}$/.test(state)) errors.state = "Use the two-letter state code, e.g. TX.";
  const postalCode = text(values, "postalCode");
  if (!/^\d{5}$/.test(postalCode)) errors.postalCode = "Enter the 5-digit ZIP code.";
  const regularSchedule = optional("regularSchedule", 80);
  const description = optional("description", 300);
  const website = webAddress(text(values, "websiteUrl"));
  if (website.error) errors.websiteUrl = website.error;
  const directions = webAddress(text(values, "directionsUrl"));
  if (directions.error) errors.directionsUrl = directions.error;
  const status = text(values, "status") === "draft" ? "draft" : "published";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      ...(base?.image && { image: base.image }),
      id,
      status,
      name,
      address: { street, city, state, postalCode },
      ...(description && { description }),
      ...(regularSchedule && { regularSchedule }),
      ...(website.url && { websiteUrl: website.url }),
      ...(directions.url && { directionsUrl: directions.url }),
    },
  };
}

/** A free id made from `base`: base, base-2, base-3… (never one used before). */
function freeId(db: DB, base: string, taken: (id: string) => boolean = () => false): string {
  const root = base.slice(0, 60).replace(/-+$/, "") || "market";
  for (let n = 1; ; n++) {
    const id = n === 1 ? root : `${root}-${n}`;
    const used =
      taken(id) ||
      idTaken(db, id) ||
      db.prepare("SELECT 1 FROM markets WHERE id = ? UNION ALL SELECT 1 FROM market_events WHERE id = ?").get(id, id);
    if (!used) return id;
  }
}

export function createMarket(db: DB, values: Values, who: Who): Result<string> {
  const checked = marketFromValues(values, "pending");
  if (!checked.ok) return checked;
  return db.transaction((): Result<string> => {
    const id = freeId(db, slugFromName(checked.value.name));
    writeMarket(db, { ...checked.value, id }, change(who, "Added in the admin area."));
    return { ok: true, value: id };
  })();
}

export function updateMarket(db: DB, id: string, values: Values, who: Who): Result<{ changed: boolean }> {
  return db.transaction((): Result<{ changed: boolean }> => {
    const existing = readMarket(db, id);
    if (!existing) return { ok: false, errors: { form: "There is no such market." } };
    const checked = marketFromValues(values, id, existing);
    if (!checked.ok) return checked;
    if (sameMarket(checked.value, existing)) return { ok: true, value: { changed: false } };
    const reason =
      checked.value.status !== existing.status
        ? checked.value.status === "draft"
          ? "Hidden from the site."
          : "Shown on the site."
        : "Edited in the admin area.";
    writeMarket(db, checked.value, change(who, reason));
    return { ok: true, value: { changed: true } };
  })();
}

export function deleteMarket(db: DB, id: string, who: Who): void {
  db.transaction(() => removeMarket(db, id, change(who, "Deleted in the admin area (it never had dates).")))();
}

// --- Dates -------------------------------------------------------------------------

export const eventToValues = (e: MarketEvent): Values => ({
  date: e.date,
  startTime: e.startTime,
  endTime: e.endTime,
  status: e.status,
  note: e.note ?? "",
});

const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/** Adds `weeks` days to an ISO date. */
export const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

type DateFields = Omit<MarketEvent, "id" | "marketId" | "products">;

function dateFromValues(values: Values, today: string, allowPast: boolean): Result<DateFields> {
  const errors: Errors = {};
  const date = text(values, "date");
  if (!validDate(date)) errors.date = "Enter a date.";
  else if (!allowPast && date < today) errors.date = "Choose today or a later date.";
  const startTime = text(values, "startTime");
  const endTime = text(values, "endTime");
  if (!TIME.test(startTime)) errors.startTime = "Enter a start time.";
  if (!TIME.test(endTime)) errors.endTime = "Enter an end time.";
  else if (TIME.test(startTime) && endTime <= startTime) errors.endTime = "The end time must be after the start time.";
  const status = text(values, "status") || "scheduled";
  if (!["scheduled", "tentative", "cancelled"].includes(status)) errors.status = "Choose a status.";
  const note = text(values, "note");
  if (note.length > 200) errors.note = "Keep the note to 200 characters or fewer.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { date, startTime, endTime, status: status as MarketEvent["status"], ...(note && { note }) },
  };
}

/**
 * Adds a date, or the same day and time for several weeks running. Refused
 * if the market already has a date on any of those days.
 */
export function addDates(db: DB, marketId: string, values: Values, who: Who & { today: string }): Result<string[]> {
  const checked = dateFromValues(values, who.today, false);
  const repeat = Number(text(values, "repeatWeeks") || "1");
  const errors: Errors = checked.ok ? {} : { ...checked.errors };
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > MAX_REPEAT_WEEKS) {
    errors.repeatWeeks = `Choose 1 to ${MAX_REPEAT_WEEKS} weeks.`;
  }
  if (!checked.ok || Object.keys(errors).length > 0) return { ok: false, errors };
  return db.transaction((): Result<string[]> => {
    const market = readMarket(db, marketId);
    if (!market) return { ok: false, errors: { form: "There is no such market." } };
    const dates = Array.from({ length: repeat }, (_, i) => addDays(checked.value.date, 7 * i));
    const existing = new Set(readEvents(db, marketId).map((e) => e.date));
    const clashes = dates.filter((d) => existing.has(d));
    if (clashes.length > 0) {
      return {
        ok: false,
        errors: { date: `${market.name} already has a date on ${clashes.join(", ")}. Edit that date instead.` },
      };
    }
    const reason = repeat > 1 ? `Added in the admin area (weekly, ${repeat} dates).` : "Added in the admin area.";
    const made: string[] = [];
    // One timestamp for the batch, so the history shows it as one change.
    const batch = change(who, reason);
    for (const date of dates) {
      const id = freeId(db, `${marketId}-${date}`, (candidate) => made.includes(candidate));
      writeEvent(db, { ...checked.value, date, id, marketId, products: [] }, batch);
      made.push(id);
    }
    return { ok: true, value: made };
  })();
}

export function updateDate(db: DB, id: string, values: Values, who: Who & { today: string }): Result<{ changed: boolean }> {
  return db.transaction((): Result<{ changed: boolean }> => {
    const existing = readEvent(db, id);
    if (!existing) return { ok: false, errors: { form: "There is no such date." } };
    // A past date can still be corrected, but a date can't be moved into the past.
    const checked = dateFromValues(values, who.today, text(values, "date") === existing.date);
    if (!checked.ok) return checked;
    if (checked.value.date !== existing.date && readEvents(db, existing.marketId).some((e) => e.id !== id && e.date === checked.value.date)) {
      return { ok: false, errors: { date: "This market already has a date on that day. Edit that one instead." } };
    }
    const updated: MarketEvent = { id, marketId: existing.marketId, products: existing.products, ...checked.value };
    if (sameEvent(updated, existing)) return { ok: true, value: { changed: false } };
    const reason =
      updated.status !== existing.status && updated.status === "cancelled"
        ? `Cancelled ${updated.date}.`
        : `Edited ${updated.date}.`;
    writeEvent(db, updated, change(who, reason));
    return { ok: true, value: { changed: true } };
  })();
}

/** Removes a date entered by mistake. Its history is kept. (To announce a cancellation, cancel it instead.) */
export function deleteDate(db: DB, id: string, who: Who): string {
  return db.transaction(() => {
    const existing = readEvent(db, id);
    if (!existing) throw new Error("There is no such date.");
    removeEvent(db, id, change(who, `Deleted ${existing.date}.`));
    return existing.marketId;
  })();
}
