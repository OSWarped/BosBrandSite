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
  updateSettings,
} from "@/lib/admin/fulfillment-editor";
import { rebuildPages } from "@/lib/admin/rebuild-pages";
import { todayInTexas } from "@/lib/content";
import { readPickupDate, readPlace } from "@/lib/db/fulfillment-store";
import { FULFILLMENT_CACHE_TAG } from "@/lib/delivery-settings";

/**
 * Delivery and pickup actions. Each checks the session itself. Saves go
 * straight to the site: the settings cache is refreshed, so the Delivery &
 * pickup page and checkout use them at once.
 */

export type FormState = { status: "idle" | "saved" | "error"; message?: string; errors?: Errors; values?: Values; version: number };
export type DeleteState = { error?: string };

const SETTINGS_FIELDS = ["deliveryEnabled", "zipCodes", "areaDescription", "fee", "minimum", "skipDates", "cutoff", "bookAheadWeeks", "pickupEnabled", "missedPickupNote"];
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
  const result = updateSettings(getAdminDatabase(), values, startingSettings, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  if (!result.value.changed) return { status: "saved", message: "No changes to save.", version: previous.version + 1 };
  await publish();
  return { status: "saved", message: "Saved. The site uses the new settings straight away.", version: previous.version + 1 };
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
