"use server";

import { refresh, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import {
  type Errors,
  type Values,
  addDates,
  createMarket,
  deleteDate,
  deleteMarket,
  updateDate,
  updateMarket,
} from "@/lib/admin/market-editor";
import { rebuildPages } from "@/lib/admin/rebuild-pages";
import { todayInTexas } from "@/lib/content";
import { readEvent, readMarket } from "@/lib/db/market-store";
import { MARKETS_CACHE_TAG } from "@/lib/markets";

/**
 * Market and market-date actions. Each checks the session itself. Saves go
 * straight to the site: the markets cache is refreshed and Find Us rebuilt.
 */

export type FormState = { status: "idle" | "saved" | "error"; message?: string; errors?: Errors; values?: Values; version: number };

const MARKET_FIELDS = ["name", "description", "street", "city", "state", "postalCode", "regularSchedule", "websiteUrl", "directionsUrl", "status"];
const DATE_FIELDS = ["date", "startTime", "endTime", "status", "note", "repeatWeeks"];

const read = (data: FormData, fields: string[]): Values =>
  Object.fromEntries(fields.map((f) => [f, String(data.get(f) ?? "").slice(0, 500)]));

async function publish() {
  updateTag(MARKETS_CACHE_TAG);
  refresh();
  const host = (await headers()).get("host");
  after(() => rebuildPages(host, ["/find-us"]));
}

const failed = (previous: FormState, errors: Errors, values: Values): FormState => ({
  status: "error",
  message: errors.form ?? "Some fields need attention.",
  errors,
  values,
  version: previous.version + 1,
});

export async function createMarketAction(previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, MARKET_FIELDS);
  const result = createMarket(getAdminDatabase(), values, { username: admin.username });
  if (!result.ok) return failed(previous, result.errors, values);
  await publish();
  redirect(`/admin/markets/${result.value}?created=1`);
}

export async function saveMarketAction(id: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, MARKET_FIELDS);
  const result = updateMarket(getAdminDatabase(), id, values, { username: admin.username });
  if (!result.ok) return failed(previous, result.errors, values);
  if (!result.value.changed) return { status: "saved", message: "No changes to save.", version: previous.version + 1 };
  await publish();
  return { status: "saved", message: "Saved. Find Us shows the change within a few seconds.", version: previous.version + 1 };
}

export async function addDatesAction(marketId: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, DATE_FIELDS);
  const result = addDates(getAdminDatabase(), marketId, values, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  await publish();
  const n = result.value.length;
  return { status: "saved", message: n === 1 ? "Date added." : `${n} dates added.`, version: previous.version + 1 };
}

export async function saveDateAction(eventId: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data, DATE_FIELDS);
  const db = getAdminDatabase();
  const result = updateDate(db, eventId, values, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  if (result.value.changed) await publish();
  const event = readEvent(db, eventId)!;
  redirect(`/admin/markets/${event.marketId}?updated=${event.date}`);
}

export type DeleteState = { error?: string };

export async function deleteMarketAction(id: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const db = getAdminDatabase();
  const name = readMarket(db, id)?.name ?? id;
  try {
    deleteMarket(db, id, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The market couldn’t be deleted." };
  }
  await publish();
  redirect(`/admin/markets?deleted=${encodeURIComponent(name)}`);
}

export async function deleteDateAction(eventId: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const db = getAdminDatabase();
  const date = readEvent(db, eventId)?.date;
  let marketId: string;
  try {
    marketId = deleteDate(db, eventId, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The date couldn’t be deleted." };
  }
  await publish();
  redirect(`/admin/markets/${marketId}?deletedDate=${date ?? ""}`);
}
