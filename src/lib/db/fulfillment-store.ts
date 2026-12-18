import { z } from "zod";
import {
  type FulfillmentSettings,
  type PickupDate,
  type PickupPlace,
  fulfillmentSettings as settingsSchema,
  pickupDate as dateSchema,
  pickupPlace as placeSchema,
} from "../../content/schema";
import type { Outline } from "../geo/distance";
import type { DB } from "./database";

/**
 * Delivery and pickup in the database (migration 8): the settings (one
 * row), pickup places and pickup dates. Every document is validated with the
 * same Zod schemas as src/content/fulfillment.ts, on the way in and out.
 * Every change is recorded in the append-only fulfillment_revisions table.
 */

export type Change = { changedBy: string; reason: string; at: string };

const parse = <T>(schema: z.ZodType<T>, what: string, id: string, document: string): T => {
  const parsed = schema.safeParse(JSON.parse(document));
  if (!parsed.success) throw new Error(`${what} "${id}" in the database is invalid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

const revise = (db: DB, kind: "settings" | "place" | "date", id: string, placeId: string | null, document: string | null, change: Change) =>
  db
    .prepare(
      "INSERT INTO fulfillment_revisions (kind, record_id, place_id, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(kind, id, placeId, document, change.at, change.changedBy, change.reason);

// --- Settings ----------------------------------------------------------------------

/** The settings, or null before they were first copied in. */
export function readSettings(db: DB): FulfillmentSettings | null {
  const document = db.prepare("SELECT document FROM fulfillment_settings WHERE id = 1").pluck().get() as string | undefined;
  return document === undefined ? null : parse(settingsSchema, "Delivery settings", "1", document);
}

export function writeSettings(db: DB, input: FulfillmentSettings, change: Change): void {
  const document = JSON.stringify(settingsSchema.parse(input));
  db.prepare(
    `INSERT INTO fulfillment_settings (id, document, updated_at) VALUES (1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET document = excluded.document, updated_at = excluded.updated_at`,
  ).run(document, change.at);
  revise(db, "settings", "settings", null, document, change);
}

// --- Delivery area outlines (migration 9) ------------------------------------------

export type ZipArea = { zip: string; geometry: Outline | null; fetchedAt: string };

const outlineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(z.array(z.number()))) }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(z.array(z.array(z.number())))) }),
]);

/** Stored outlines for these ZIP codes (all stored ones if none given). */
export function readZipAreas(db: DB, zips?: readonly string[]): ZipArea[] {
  const rows = db.prepare("SELECT zip, geometry, fetched_at FROM delivery_zip_areas ORDER BY zip").all() as {
    zip: string;
    geometry: string | null;
    fetched_at: string;
  }[];
  return rows
    .filter((r) => !zips || zips.includes(r.zip))
    .map((r) => ({
      zip: r.zip,
      geometry: r.geometry === null ? null : (parse(outlineSchema, "ZIP outline", r.zip, r.geometry) as Outline),
      fetchedAt: r.fetched_at,
    }));
}

export function writeZipArea(db: DB, zip: string, geometry: Outline | null, at: string): void {
  db.prepare(
    `INSERT INTO delivery_zip_areas (zip, geometry, fetched_at) VALUES (?, ?, ?)
     ON CONFLICT (zip) DO UPDATE SET geometry = excluded.geometry, fetched_at = excluded.fetched_at`,
  ).run(zip, geometry === null ? null : JSON.stringify(outlineSchema.parse(geometry)), at);
}

// --- Places ------------------------------------------------------------------------

/** All pickup places, hidden ones included, by name. */
export function readPlaces(db: DB): PickupPlace[] {
  const rows = db.prepare("SELECT id, document FROM pickup_places").all() as { id: string; document: string }[];
  return rows.map((r) => parse(placeSchema, "Pickup place", r.id, r.document)).sort((a, b) => a.name.localeCompare(b.name));
}

export function readPlace(db: DB, id: string): PickupPlace | null {
  const document = db.prepare("SELECT document FROM pickup_places WHERE id = ?").pluck().get(id) as string | undefined;
  return document === undefined ? null : parse(placeSchema, "Pickup place", id, document);
}

export function writePlace(db: DB, input: PickupPlace, change: Change): void {
  const p = placeSchema.parse(input);
  const document = JSON.stringify(p);
  db.prepare(
    `INSERT INTO pickup_places (id, status, document, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, document = excluded.document, updated_at = excluded.updated_at`,
  ).run(p.id, p.status, document, change.at);
  revise(db, "place", p.id, p.id, document, change);
}

/** True if the place has, or ever had, a pickup date. */
export const placeEverHadDates = (db: DB, placeId: string) =>
  Boolean(db.prepare("SELECT 1 FROM fulfillment_revisions WHERE place_id = ? AND kind = 'date' LIMIT 1").get(placeId));

/** Deletes a place that never had dates. Its history is kept, so its id stays taken. */
export function removePlace(db: DB, id: string, change: Change): void {
  if (!readPlace(db, id)) throw new Error("There is no such pickup place.");
  if (placeEverHadDates(db, id)) throw new Error("This place has had pickup dates, so it can’t be deleted. Hide it instead.");
  revise(db, "place", id, id, null, change);
  db.prepare("DELETE FROM pickup_places WHERE id = ?").run(id);
}

// --- Dates -------------------------------------------------------------------------

/** All pickup dates (or one place's), soonest first. */
export function readPickupDates(db: DB, placeId?: string): PickupDate[] {
  const rows = (
    placeId
      ? db.prepare("SELECT id, document FROM pickup_dates WHERE place_id = ?").all(placeId)
      : db.prepare("SELECT id, document FROM pickup_dates").all()
  ) as { id: string; document: string }[];
  return rows
    .map((r) => parse(dateSchema, "Pickup date", r.id, r.document))
    .sort((a, b) => (a.date + a.startTime + a.id).localeCompare(b.date + b.startTime + b.id));
}

export function readPickupDate(db: DB, id: string): PickupDate | null {
  const document = db.prepare("SELECT document FROM pickup_dates WHERE id = ?").pluck().get(id) as string | undefined;
  return document === undefined ? null : parse(dateSchema, "Pickup date", id, document);
}

export function writePickupDate(db: DB, input: PickupDate, change: Change): void {
  const d = dateSchema.parse(input);
  const document = JSON.stringify(d);
  db.prepare(
    `INSERT INTO pickup_dates (id, place_id, date, document, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET place_id = excluded.place_id, date = excluded.date,
       document = excluded.document, updated_at = excluded.updated_at`,
  ).run(d.id, d.placeId, d.date, document, change.at);
  revise(db, "date", d.id, d.placeId, document, change);
}

export function removePickupDate(db: DB, id: string, change: Change): string {
  const placeId = db.prepare("SELECT place_id FROM pickup_dates WHERE id = ?").pluck().get(id) as string | undefined;
  if (!placeId) throw new Error("There is no such pickup date.");
  revise(db, "date", id, placeId, null, change);
  db.prepare("DELETE FROM pickup_dates WHERE id = ?").run(id);
  return placeId;
}

/** True if the id is or was used by a place or date. */
export const fulfillmentIdTaken = (db: DB, id: string) =>
  Boolean(db.prepare("SELECT 1 FROM fulfillment_revisions WHERE record_id = ? AND kind != 'settings' LIMIT 1").get(id));

// --- History -----------------------------------------------------------------------

export type FulfillmentRevision = { id: number; kind: "settings" | "place" | "date"; recordId: string; changedAt: string; changedBy: string; reason: string };

/** History, newest first: the settings' (no placeId), or a place's and its dates'. */
export function fulfillmentHistory(db: DB, placeId: string | null, limit = 50): FulfillmentRevision[] {
  const select = "SELECT id, kind, record_id AS recordId, changed_at AS changedAt, changed_by AS changedBy, reason FROM fulfillment_revisions";
  return (
    placeId === null
      ? db.prepare(`${select} WHERE kind = 'settings' ORDER BY id DESC LIMIT ?`).all(limit)
      : db.prepare(`${select} WHERE place_id = ? ORDER BY id DESC LIMIT ?`).all(placeId, limit)
  ) as FulfillmentRevision[];
}

// --- Import ------------------------------------------------------------------------

/**
 * Copies the settings, places and dates from src/content/fulfillment.ts into
 * a database that has no settings yet (the database is the master copy
 * after that). Does nothing otherwise.
 */
export function importFulfillment(
  db: DB,
  input: { settings: unknown; places: unknown[]; dates: unknown[] },
  change: Change,
): { imported: boolean; places: number; dates: number } {
  const settings = settingsSchema.parse(input.settings);
  const places = z.array(placeSchema).parse(input.places);
  const dates = z.array(dateSchema).parse(input.dates);
  return db.transaction(() => {
    if (readSettings(db)) return { imported: false, places: 0, dates: 0 };
    writeSettings(db, settings, change);
    for (const p of places) writePlace(db, p, change);
    for (const d of dates) writePickupDate(db, d, change);
    return { imported: true, places: places.length, dates: dates.length };
  })();
}
