import type { Product } from "@/content/schema";
import type { DB } from "@/lib/db/database";
import { readPlaces } from "@/lib/db/fulfillment-store";
import { readMarkets } from "@/lib/db/market-store";
import {
  type Change,
  type Contact,
  type Order,
  type OrderLine,
  type OrderStage,
  PAYMENT_METHODS,
  type PaymentMethod,
  newOrderId,
  nextOrderNumber,
  orderHistory,
  readContact,
  readOrder,
  writeOrder,
} from "@/lib/db/order-store";
import { ADMIN_CHANGED_BY_PREFIX } from "@/lib/db/product-store";
import { ANNUAL_SALES_LIMIT_CENTS } from "@/lib/regulatory";
import {
  type Item,
  NOT_PAID,
  OTHER_WHERE,
  PAYMENT_LABELS,
  QTY,
  type WhereOption,
  linesTotal,
  nextStep,
  orderTitle,
  stageLabel,
} from "./order-labels";
import { parseDollars, plainDollars } from "./sales-editor";

export * from "./order-labels";

/**
 * Orders in /admin/orders: taking an order, moving it along one step at a
 * time (made, out for delivery, delivered or picked up), undoing a step,
 * payment and cancelling. Every change is recorded in order_revisions.
 */

export type Values = Record<string, string>;
export type Errors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Errors };

export type Who = { username: string; today: string; now?: Date };
const change = (who: Who, reason: string): Change => ({
  changedBy: `${ADMIN_CHANGED_BY_PREFIX}${who.username}`,
  reason,
  at: (who.now ?? new Date()).toISOString(),
});

// --- What can be ordered ----------------------------------------------------------

/** Every size of every product that's on sale or sold out (not coming soon or discontinued). */
export function orderableItems(products: readonly Product[]): Item[] {
  return products
    .filter((p) => p.availability !== "coming-soon" && p.availability !== "discontinued")
    .flatMap((p) =>
      p.variants.map((v) => ({
        sku: v.sku,
        productSlug: p.slug,
        name: v.sizeLabel ? `${p.name}, ${v.sizeLabel}` : p.name,
        unitCents: v.price.status === "verified" ? v.price.value.amountCents : null,
      })),
    );
}

/** The items for an order's form: what can be ordered now, plus anything already on the order. */
export function itemsFor(items: readonly Item[], o?: Order): Item[] {
  const extra = (o?.lines ?? []).filter((l) => !items.some((i) => i.sku === l.sku));
  return [...items, ...extra.map((l) => ({ sku: l.sku, productSlug: l.productSlug, name: l.name, unitCents: l.unitCents }))];
}

// --- Where it's handed over --------------------------------------------------------

/** Pickup places and markets, for the "Where" list. */
export function whereOptions(db: DB): WhereOption[] {
  return [
    ...readPlaces(db).map((p) => ({ value: `place:${p.id}`, label: p.name })),
    ...readMarkets(db).map((m) => ({ value: `market:${m.id}`, label: m.name })),
  ];
}

// --- The form ----------------------------------------------------------------------

export const START_STAGES = ["to-make", "ready", "done"] as const;
const EARLIEST = "2020-01-01";
const text = (values: Values, key: string) => (values[key] ?? "").trim();
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function orderToValues(o: Order, contact: Contact, items: readonly Item[]): Values {
  const values: Values = {
    name: o.customer.name,
    phone: contact.phone,
    email: contact.email,
    method: o.handover.method,
    where: o.handover.method === "pickup" ? (o.handover.where.id ? `${o.handover.where.kind}:${o.handover.where.id}` : OTHER_WHERE) : "",
    otherPlace: o.handover.method === "pickup" && !o.handover.where.id ? o.handover.where.label : "",
    address: contact.address,
    dueDate: o.dueDate,
    amount: plainDollars(o.amountCents),
    paid: o.payment.paidOn ? (o.payment.method ?? "other") : NOT_PAID,
    note: o.note,
  };
  for (const i of items) values[`${QTY}${i.sku}`] = String(o.lines.find((l) => l.sku === i.sku)?.quantity ?? 0);
  return values;
}

type Checked = {
  name: string;
  contact: Contact;
  lines: OrderLine[];
  amountCents: number;
  handover: Order["handover"];
  dueDate: string;
  paid: PaymentMethod | null;
  note: string;
};

/** Checks the form. `base` is the order being edited, so a place's old name stays if it was renamed or deleted. */
export function checkOrderForm(db: DB, values: Values, items: readonly Item[], today: string, base?: Order): Result<Checked> {
  const errors: Errors = {};

  const name = text(values, "name");
  if (!name) errors.name = "Enter the customer’s name.";
  else if (name.length > 120) errors.name = "Keep the name to 120 characters or fewer.";
  const phone = text(values, "phone");
  if (phone.length > 40) errors.phone = "Keep the phone number to 40 characters or fewer.";
  const email = text(values, "email");
  if (email && (email.length > 200 || !EMAIL.test(email))) errors.email = "Enter an email address like name@example.com, or leave it empty.";

  const lines: OrderLine[] = [];
  for (const i of items) {
    const raw = text(values, `${QTY}${i.sku}`) || "0";
    const quantity = /^\d{1,3}$/.test(raw) ? Number(raw) : null;
    if (quantity === null) errors[`${QTY}${i.sku}`] = "Enter a number of jars from 0 to 999.";
    else if (quantity > 0) {
      // Keep the price the order was taken at, unless the line is new.
      const before = base?.lines.find((l) => l.sku === i.sku);
      lines.push({ sku: i.sku, productSlug: i.productSlug, name: before?.name ?? i.name, quantity, unitCents: before ? before.unitCents : i.unitCents });
    }
  }
  if (lines.length === 0 && !Object.keys(errors).some((k) => k.startsWith(QTY))) errors.lines = "Add at least one jar.";

  const method = text(values, "method");
  let handover: Order["handover"] | null = null;
  let address = "";
  if (method === "pickup") {
    const where = text(values, "where");
    if (where === OTHER_WHERE) {
      const label = text(values, "otherPlace");
      if (!label) errors.otherPlace = "Say where, e.g. At the house.";
      else if (label.length > 120) errors.otherPlace = "Keep it to 120 characters or fewer.";
      else handover = { method: "pickup", where: { kind: "other", id: null, label } };
    } else if (where) {
      const colon = where.indexOf(":");
      const [kind, id] = [where.slice(0, colon), where.slice(colon + 1)];
      const baseWhere = base?.handover.method === "pickup" ? base.handover.where : null;
      const current =
        kind === "place" ? readPlaces(db).find((p) => p.id === id)?.name : kind === "market" ? readMarkets(db).find((m) => m.id === id)?.name : undefined;
      const label = current ?? (baseWhere?.kind === kind && baseWhere.id === id ? baseWhere.label : undefined);
      if ((kind !== "place" && kind !== "market") || !label) errors.where = "Choose where it’s picked up.";
      else handover = { method: "pickup", where: { kind, id, label } };
    } else errors.where = "Choose where it’s picked up.";
  } else if (method === "delivery") {
    // Once the contact details are removed, there's no address to give.
    address = base?.contactRemoved ? "" : text(values, "address");
    if (!address && !base?.contactRemoved) errors.address = "Enter the delivery address.";
    else if (address.length > 300) errors.address = "Keep the address to 300 characters or fewer.";
    else handover = { method: "delivery" };
  } else errors.method = "Choose pickup or delivery.";

  const dueDate = text(values, "dueDate");
  if (!validDate(dueDate)) errors.dueDate = "Enter the day it’s picked up or delivered.";
  else if (dueDate < EARLIEST) errors.dueDate = `Enter a date from ${EARLIEST.slice(0, 4)} on.`;
  else if (dueDate > addDays(today, 366)) errors.dueDate = "Enter a date within the next year.";

  const amountText = text(values, "amount");
  let amountCents: number | null = null;
  if (amountText) {
    amountCents = parseDollars(amountText);
    if (amountCents === null) errors.amount = "Enter dollars and cents, e.g. 24.00.";
    else if (amountCents > ANNUAL_SALES_LIMIT_CENTS) errors.amount = "That’s more than the whole year’s limit. Check the amount.";
  } else if (lines.length > 0) {
    amountCents = linesTotal(lines);
    if (amountCents === null) errors.amount = "Enter the total: not every price is confirmed yet.";
  }

  const paidText = text(values, "paid") || NOT_PAID;
  const paid = paidText === NOT_PAID ? null : (PAYMENT_METHODS as readonly string[]).includes(paidText) ? (paidText as PaymentMethod) : undefined;
  if (paid === undefined) errors.paid = "Choose how it was paid, or Not yet.";

  const note = text(values, "note");
  if (note.length > 300) errors.note = "Keep the note to 300 characters or fewer.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { name, contact: { phone, email, address }, lines, amountCents: amountCents!, handover: handover!, dueDate, paid: paid!, note },
  };
}

const startLabel = { "to-make": "To make", ready: "Made", done: "Handed over" } as const;

/** Takes a new order. `values.stage` says where it starts: to make, made, or already handed over (recording one after the event). */
export function createOrder(db: DB, values: Values, items: readonly Item[], who: Who): Result<Order> {
  const checked = checkOrderForm(db, values, items, who.today);
  const stage = text(values, "stage") || "to-make";
  if (!(START_STAGES as readonly string[]).includes(stage)) {
    const errors = checked.ok ? {} : checked.errors;
    return { ok: false, errors: { ...errors, stage: "Choose where the order is at." } };
  }
  if (!checked.ok) return checked;
  const c = checked.value;
  const now = (who.now ?? new Date()).toISOString();
  const done = stage === "done";
  return db.transaction((): Result<Order> => {
    const o: Order = {
      id: newOrderId(),
      number: nextOrderNumber(db),
      channel: "direct",
      customer: { kind: "person", name: c.name },
      lines: c.lines,
      amountCents: c.amountCents,
      handover: c.handover,
      dueDate: c.dueDate,
      stage: stage as OrderStage,
      payment: { method: c.paid, paidOn: c.paid ? who.today : null },
      handedOverOn: done ? (c.dueDate < who.today ? c.dueDate : who.today) : null,
      closedAt: done ? now : null,
      contactRemoved: false,
      note: c.note,
    };
    writeOrder(db, o, change(who, `Taken (${startLabel[stage as keyof typeof startLabel]}).`), c.contact);
    return { ok: true, value: o };
  })();
}

export function updateOrder(db: DB, id: string, values: Values, items: readonly Item[], who: Who): Result<{ changed: boolean; order: Order }> {
  return db.transaction((): Result<{ changed: boolean; order: Order }> => {
    const existing = readOrder(db, id);
    if (!existing) return { ok: false, errors: { form: "That order isn’t there any more." } };
    if (existing.stage === "cancelled") return { ok: false, errors: { form: "This order is cancelled. Reopen it to change it." } };
    const checked = checkOrderForm(db, values, items, who.today, existing);
    if (!checked.ok) return checked;
    const c = checked.value;
    const keepPaid = existing.payment.paidOn !== null && c.paid !== null;
    const next: Order = {
      ...existing,
      customer: { ...existing.customer, name: c.name },
      lines: c.lines,
      amountCents: c.amountCents,
      handover: c.handover,
      dueDate: c.dueDate,
      payment: { method: c.paid, paidOn: c.paid ? (keepPaid ? existing.payment.paidOn : who.today) : null },
      note: c.note,
    };
    const contact = existing.contactRemoved ? undefined : c.contact;
    const before = readContact(db, id);
    const contactChanged = contact !== undefined && JSON.stringify(contact) !== JSON.stringify(before);
    if (JSON.stringify(next) === JSON.stringify(existing) && !contactChanged) return { ok: true, value: { changed: false, order: existing } };
    const reason = JSON.stringify(next) === JSON.stringify(existing) ? "Contact details changed." : "Edited.";
    writeOrder(db, next, change(who, reason), contact);
    return { ok: true, value: { changed: true, order: next } };
  })();
}

// --- One tap at a time ------------------------------------------------------------

export type StepResult = { ok: true; order: Order; revisionId: number; message: string } | { ok: false; error: string };

const moved = (o: Order) => `${orderTitle(o)} is already ${stageLabel(o).toLowerCase()}. The list has been brought up to date.`;

/** Moves an order on one step, if it's still at `from` (someone else may have moved it). */
export function advanceOrder(db: DB, id: string, from: OrderStage, who: Who): StepResult {
  return db.transaction((): StepResult => {
    const o = readOrder(db, id);
    if (!o) return { ok: false, error: "That order isn’t there any more." };
    if (o.stage !== from) return { ok: false, error: moved(o) };
    const step = nextStep(o);
    if (!step) return { ok: false, error: moved(o) };
    const done = step.to === "done";
    const next: Order = {
      ...o,
      stage: step.to,
      handedOverOn: done ? who.today : o.handedOverOn,
      closedAt: done ? (who.now ?? new Date()).toISOString() : o.closedAt,
    };
    const revisionId = writeOrder(db, next, change(who, `${step.label}.`));
    return { ok: true, order: next, revisionId, message: `${orderTitle(o)}: ${step.label.toLowerCase()}.` };
  })();
}

/** Marks an unpaid order paid today. */
export function markPaid(db: DB, id: string, method: string, who: Who): StepResult {
  return db.transaction((): StepResult => {
    const o = readOrder(db, id);
    if (!o) return { ok: false, error: "That order isn’t there any more." };
    if (!(PAYMENT_METHODS as readonly string[]).includes(method)) return { ok: false, error: "Choose how it was paid." };
    if (o.stage === "cancelled") return { ok: false, error: "This order is cancelled." };
    if (o.payment.paidOn) return { ok: false, error: `${orderTitle(o)} is already marked paid.` };
    const label = PAYMENT_LABELS[method as PaymentMethod];
    const next: Order = { ...o, payment: { method: method as PaymentMethod, paidOn: who.today } };
    const revisionId = writeOrder(db, next, change(who, `Paid (${label}).`));
    return { ok: true, order: next, revisionId, message: `${orderTitle(o)}: paid, ${label.toLowerCase()}.` };
  })();
}

export const UNDO_MINUTES = 15;

/**
 * Undoes a step or payment just made, by putting back the order as it was
 * before. Only while that change is still the order's latest, and for
 * 15 minutes: the button is shown for a few seconds.
 */
export function undoChange(db: DB, id: string, revisionId: number, who: Who): StepResult {
  return db.transaction((): StepResult => {
    const [latest, previous] = orderHistory(db, id, 2);
    if (!latest || latest.id !== revisionId || !previous)
      return { ok: false, error: "That can’t be undone any more: the order has changed since. Open it to put it right." };
    const age = (who.now ?? new Date()).getTime() - Date.parse(latest.changedAt);
    if (age > UNDO_MINUTES * 60_000) return { ok: false, error: "That was too long ago to undo. Open the order to put it right." };
    const restored: Order = { ...previous.order, contactRemoved: latest.order.contactRemoved };
    const newId = writeOrder(db, restored, change(who, `Undid: ${latest.reason}`));
    return { ok: true, order: restored, revisionId: newId, message: `Undone. ${orderTitle(restored)} is back to ${stageLabel(restored).toLowerCase()}.` };
  })();
}

export function cancelOrder(db: DB, id: string, who: Who): StepResult {
  return db.transaction((): StepResult => {
    const o = readOrder(db, id);
    if (!o) return { ok: false, error: "That order isn’t there any more." };
    if (o.stage === "cancelled") return { ok: false, error: `${orderTitle(o)} is already cancelled.` };
    const next: Order = { ...o, stage: "cancelled", closedAt: (who.now ?? new Date()).toISOString() };
    const revisionId = writeOrder(db, next, change(who, "Cancelled."));
    return { ok: true, order: next, revisionId, message: `${orderTitle(o)} cancelled.` };
  })();
}

/** Reopens a cancelled order at the stage it was at before. */
export function reopenOrder(db: DB, id: string, who: Who): StepResult {
  return db.transaction((): StepResult => {
    const o = readOrder(db, id);
    if (!o) return { ok: false, error: "That order isn’t there any more." };
    if (o.stage !== "cancelled") return { ok: false, error: `${orderTitle(o)} isn’t cancelled.` };
    const before = orderHistory(db, id, 500).find((r) => r.order.stage !== "cancelled");
    const stage = before?.order.stage ?? "to-make";
    const next: Order = { ...o, stage, closedAt: stage === "done" ? (before?.order.closedAt ?? null) : null };
    const revisionId = writeOrder(db, next, change(who, "Reopened."));
    return { ok: true, order: next, revisionId, message: `${orderTitle(o)} reopened: ${stageLabel(next).toLowerCase()}.` };
  })();
}

// --- What to make -----------------------------------------------------------------

export type MakeDay = { date: string; items: { sku: string; name: string; quantity: number }[]; orders: number };

/** Jars still to make, added up by day and item, soonest first. */
export function whatToMake(orders: readonly Order[]): MakeDay[] {
  const days = new Map<string, MakeDay>();
  for (const o of orders) {
    if (o.stage !== "to-make") continue;
    const day = days.get(o.dueDate) ?? { date: o.dueDate, items: [], orders: 0 };
    day.orders += 1;
    for (const l of o.lines) {
      const item = day.items.find((i) => i.sku === l.sku);
      if (item) item.quantity += l.quantity;
      else day.items.push({ sku: l.sku, name: l.name, quantity: l.quantity });
    }
    days.set(o.dueDate, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

