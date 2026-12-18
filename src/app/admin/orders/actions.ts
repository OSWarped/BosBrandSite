"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getAdminDatabase, requireAdmin } from "@/lib/admin/auth";
import {
  type Errors,
  QTY,
  type StepResult,
  type Values,
  advanceOrder,
  cancelOrder,
  createOrder,
  itemsFor,
  markPaid,
  orderableItems,
  reopenOrder,
  undoChange,
  updateOrder,
} from "@/lib/admin/order-editor";
import { todayInTexas } from "@/lib/content";
import { ORDER_STAGES, type OrderStage, readOrder } from "@/lib/db/order-store";
import { readProducts } from "@/lib/db/product-store";

/**
 * Order board actions. Each checks the session itself. Nothing public
 * changes: checkout reads order totals from the database on every attempt.
 */

export type FormState = { status: "idle" | "error"; message?: string; errors?: Errors; values?: Values; version: number };
export type ConfirmState = { error?: string };

const FIELDS = ["name", "phone", "email", "method", "where", "otherPlace", "address", "dueDate", "amount", "paid", "note", "stage"];

function read(data: FormData): Values {
  const values: Values = Object.fromEntries(FIELDS.map((f) => [f, String(data.get(f) ?? "").slice(0, 500)]));
  for (const [key, value] of data.entries())
    if (key.startsWith(QTY) && key.length < 100 && Object.keys(values).length < 80) values[key] = String(value).slice(0, 10);
  return values;
}

const failed = (previous: FormState, errors: Errors, values: Values): FormState => ({
  status: "error",
  message: errors.form ?? "Some fields need attention.",
  errors,
  values,
  version: previous.version + 1,
});

const who = (username: string) => ({ username, today: todayInTexas() });
const items = () => orderableItems(readProducts(getAdminDatabase()));

export async function createOrderAction(previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data);
  const result = createOrder(getAdminDatabase(), values, items(), who(admin.username));
  if (!result.ok) return failed(previous, result.errors, values);
  redirect(`/admin/orders?added=${result.value.number}`);
}

export async function saveOrderAction(id: string, previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = read(data);
  const db = getAdminDatabase();
  const existing = readOrder(db, id);
  const result = updateOrder(db, id, values, itemsFor(items(), existing ?? undefined), who(admin.username));
  if (!result.ok) return failed(previous, result.errors, values);
  redirect(`/admin/orders/${result.value.order.number}?${result.value.changed ? "saved" : "unchanged"}=1`);
}

/** The big button: moves an order on one step. Called from the board, not a form. */
export async function stepAction(id: string, from: string): Promise<StepResult> {
  const admin = await requireAdmin();
  if (!(ORDER_STAGES as readonly string[]).includes(from)) return { ok: false, error: "That step isn’t known." };
  const result = advanceOrder(getAdminDatabase(), id, from as OrderStage, who(admin.username));
  refresh();
  return result;
}

export async function payAction(id: string, method: string): Promise<StepResult> {
  const admin = await requireAdmin();
  const result = markPaid(getAdminDatabase(), id, method, who(admin.username));
  refresh();
  return result;
}

export async function undoAction(id: string, revisionId: number): Promise<StepResult> {
  const admin = await requireAdmin();
  const result = undoChange(getAdminDatabase(), id, Number(revisionId), who(admin.username));
  refresh();
  return result;
}

export async function cancelOrderAction(id: string, _previous: ConfirmState, data: FormData): Promise<ConfirmState> {
  const admin = await requireAdmin();
  if (data.get("confirm") !== "yes") return { error: "Tick the box to confirm." };
  const result = cancelOrder(getAdminDatabase(), id, who(admin.username));
  if (!result.ok) return { error: result.error };
  redirect(`/admin/orders?cancelled=${result.order.number}`);
}

export async function reopenOrderAction(id: string): Promise<ConfirmState> {
  const admin = await requireAdmin();
  const result = reopenOrder(getAdminDatabase(), id, who(admin.username));
  if (!result.ok) return { error: result.error };
  redirect(`/admin/orders/${result.order.number}?reopened=1`);
}
