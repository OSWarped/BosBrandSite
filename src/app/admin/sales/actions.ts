"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { type Errors, type Values, addSale, deleteSale, updateSale } from "@/lib/admin/sales-editor";
import { todayInTexas } from "@/lib/content";

/**
 * Sales log actions. Each checks the session itself. Nothing public changes:
 * checkout reads the log from the database on every attempt.
 */

export type FormState = { status: "idle" | "saved" | "error"; message?: string; errors?: Errors; values?: Values; version: number };
export type DeleteState = { error?: string };

const FIELDS = ["date", "where", "otherPlace", "amount", "note"];
const read = (data: FormData): Values => Object.fromEntries(FIELDS.map((f) => [f, String(data.get(f) ?? "").slice(0, 500)]));

const failed = (previous: FormState, errors: Errors, values: Values): FormState => ({
  status: "error",
  message: errors.form ?? "Some fields need attention.",
  errors,
  values,
  version: previous.version + 1,
});

export async function addSaleAction(previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data);
  const result = addSale(getAdminDatabase(), values, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  refresh();
  const year = result.value.date.slice(0, 4);
  // Keep the date and place for the next entry: market days often come in runs.
  return {
    status: "saved",
    message: `Added ${result.value.place}, ${result.value.date}. It counts toward ${year}’s total.`,
    values: { ...values, amount: "", note: "" },
    version: previous.version + 1,
  };
}

export async function saveSaleAction(id: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data);
  const result = updateSale(getAdminDatabase(), id, values, { username: admin.username, today: todayInTexas() });
  if (!result.ok) return failed(previous, result.errors, values);
  if (!result.value.changed) return { status: "saved", message: "No changes to save.", version: previous.version + 1 };
  redirect(`/admin/sales?year=${result.value.entry.date.slice(0, 4)}&updated=1`);
}

export async function deleteSaleAction(id: string, _previous: DeleteState, data: FormData): Promise<DeleteState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  let year: string;
  try {
    year = deleteSale(getAdminDatabase(), id, { username: admin.username }).date.slice(0, 4);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The sale couldn’t be removed." };
  }
  redirect(`/admin/sales?year=${year}&removed=1`);
}
