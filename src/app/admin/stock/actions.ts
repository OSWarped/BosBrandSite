"use server";

import { redirect } from "next/navigation";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import { QTY } from "@/lib/admin/order-labels";
import { type Errors, STOCK_FORMS, type StockForm, type Values, recordStock, removeStock, stockItems } from "@/lib/admin/stock-editor";
import { todayInTexas } from "@/lib/content";
import { readProducts } from "@/lib/db/product-store";

/**
 * Stock actions. Each checks the session itself. Nothing public changes: the
 * site never shows stock.
 */

export type FormState = { status: "idle" | "error"; message?: string; errors?: Errors; values?: Values; version: number };
export type ConfirmState = { error?: string };

const FIELDS = ["date", "note", "recipeVersion", "where", "otherPlace", "amount"];

function read(data: FormData): Values {
  const values: Values = Object.fromEntries(FIELDS.map((f) => [f, String(data.get(f) ?? "").slice(0, 500)]));
  for (const [key, value] of data.entries())
    if (key.startsWith(QTY) && key.length < 100 && Object.keys(values).length < 80) values[key] = String(value).slice(0, 10);
  return values;
}

export async function recordStockAction(form: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data);
  if (!(STOCK_FORMS as readonly string[]).includes(form)) return { status: "error", message: "That form isn’t known.", values, version: previous.version + 1 };
  const db = getAdminDatabase();
  const result = recordStock(db, form as StockForm, values, stockItems(db, readProducts(db)), { username: admin.username, today: todayInTexas() });
  if (!result.ok)
    return { status: "error", message: result.errors.form ?? "Some fields need attention.", errors: result.errors, values, version: previous.version + 1 };
  redirect(`/admin/stock?recorded=${form}${result.value.salesEntryId ? "&logged=1" : ""}`);
}

export async function removeStockAction(id: string, _previous: ConfirmState, data: FormData): Promise<ConfirmState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  try {
    removeStock(getAdminDatabase(), id, { username: admin.username });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "That couldn’t be removed." };
  }
  redirect("/admin/stock?removed=1");
}
