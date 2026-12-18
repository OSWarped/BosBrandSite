"use server";

import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { fulfillment as startingSettings } from "@/content/fulfillment";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import {
  type Errors,
  type Values,
  addPickupDates,
  createPlace,
  deletePickupDate,
  deletePlace,
  updatePickupDate,
  updatePlace,
  currentSettings,
  parsePin,
  updateSettings,
} from "@/lib/admin/fulfillment-editor";
import { fetchMissingOutlines, outlineMessage } from "@/lib/admin/zip-areas";
import { rebuildPages } from "@/lib/admin/rebuild-pages";
import { todayInTexas } from "@/lib/content";
import { readPickupDate, readPlace } from "@/lib/db/fulfillment-store";
import { FULFILLMENT_CACHE_TAG } from "@/lib/delivery-settings";
import { zipsWithin } from "@/lib/geo/census";

/**
 * Delivery and pickup actions. Each checks the session itself. Saves go
 * straight to the site: the settings cache is refreshed, so the Delivery &
 * pickup page and checkout use them at once.
 */

export type FormState = { status: "idle" | "saved" | "error"; message?: string; errors?: Errors; values?: Values; version: number };
export type DeleteState = { error?: string };

const SETTINGS_FIELDS = ["deliveryEnabled", "zipCodes", "areaDescription", "fee", "minimum", "skipDates", "rangeBase", "rangeMiles", "cutoff", "bookAheadWeeks", "pickupEnabled", "missedPickupNote"];
const PLACE_FIELDS = ["name", "details", "street", "city", "state", "postalCode", "pin", "marketId", "status", "publicAddress"];
const DATE_FIELDS = ["date", "startTime", "endTime", "status", "note", "repeatWeeks"];

const read = (data: FormData, fields: string[]): Values =>
  Object.fromEntries(fields.map((f) => [f, String(data.get(f) ?? "").slice(0, 2000)]));

async function publish() {
  updateTag(FULFILLMENT_CACHE_TAG);
  refresh();
  const host = (await headers()).get("host");
  after(() => rebuildPages(host, ["/delivery"]));
}

const failed = (previous: FormState, errors: Errors, values: Values): FormState => ({
  status: "error",
  message: errors.form ?? "Some fields need attention.",
  errors,
  values,
  version: previous.version + 1,
});

export async function saveSettingsAction(previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  // Weekday checkboxes arrive as several values.
  const values = { ...read(data, SETTINGS_FIELDS), weekdays: data.getAll("weekdays").map(String).join(",").slice(0, 200) };
  const db = getAdminDatabase();
  const result = updateSettings(db, values, startingSettings, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  // Outlines for the delivery area map (also retries any that failed before).
  const zips = currentSettings(db, startingSettings).localDelivery.zipCodes;
  const outlines = zips.status === "verified" ? await fetchMissingOutlines(db, zips.value) : null;
  const drawn = (outlines?.fetched.length ?? 0) + (outlines?.noArea.length ?? 0) > 0;
  if (result.value.changed || drawn) await publish();
  const note = outlines && outlineMessage(outlines);
  const message = result.value.changed ? "Saved. The site uses the new settings straight away." : "No changes to save.";
  return { status: "saved", message: note ? `${message} ${note}` : message, version: previous.version + 1 };
}

export type SuggestState = { zips?: string[]; error?: string };

/** The ZIP codes whose areas reach into the range, to help choose the delivery ZIP codes. */
export async function suggestZipsAction(base: string, miles: string): Promise<SuggestState> {
  await requireAdmin();
  const point = parsePin(String(base).slice(0, 100));
  const radius = Number(miles);
  if (!point || typeof point === "string") return { error: "Set your base on the map first." };
  if (!Number.isFinite(radius) || radius < 0.5 || radius > 50) return { error: "Enter miles between 0.5 and 50 first." };
  try {
    return { zips: await zipsWithin(point, radius) };
  } catch (error) {
    console.warn(`[delivery map] ZIP suggestions failed: ${error instanceof Error ? error.message : error}`);
    return { error: "Couldn’t reach the Census map service. Try again later, or type the ZIP codes yourself." };
  }
}

export async function createPlaceAction(previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, PLACE_FIELDS);
  const result = createPlace(getAdminDatabase(), values, { username: admin.username });
  if (!result.ok) return failed(previous, result.errors, values);
  await publish();
  redirect(`/admin/delivery/places/${result.value}?created=1`);
}

export async function savePlaceAction(id: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, PLACE_FIELDS);
  const result = updatePlace(getAdminDatabase(), id, values, { username: admin.username });
  if (!result.ok) return failed(previous, result.errors, values);
  if (!result.value.changed) return { status: "saved", message: "No changes to save.", version: previous.version + 1 };
  await publish();
  return { status: "saved", message: "Saved.", version: previous.version + 1 };
}

export async function addPickupDatesAction(placeId: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, DATE_FIELDS);
  const result = addPickupDates(getAdminDatabase(), placeId, values, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  await publish();
  const n = result.value.length;
  return { status: "saved", message: n === 1 ? "Pickup added." : `${n} pickups added.`, version: previous.version + 1 };
}

export async function savePickupDateAction(id: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, DATE_FIELDS);
  const db = getAdminDatabase();
  const result = updatePickupDate(db, id, values, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  if (result.value.changed) await publish();
  const d = readPickupDate(db, id)!;
  redirect(`/admin/delivery/places/${d.placeId}?updated=${d.date}`);
}

export async function deletePlaceAction(id: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const db = getAdminDatabase();
  const name = readPlace(db, id)?.name ?? id;
  try {
    deletePlace(db, id, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The place couldn’t be deleted." };
  }
  await publish();
  redirect(`/admin/delivery?deleted=${encodeURIComponent(name)}`);
}

export async function deletePickupDateAction(id: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const db = getAdminDatabase();
  const date = readPickupDate(db, id)?.date;
  let placeId: string;
  try {
    placeId = deletePickupDate(db, id, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The pickup couldn’t be deleted." };
  }
  await publish();
  redirect(`/admin/delivery/places/${placeId}?deletedDate=${date ?? ""}`);
}
