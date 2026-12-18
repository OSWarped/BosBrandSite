import { beforeEach, describe, expect, it } from "vitest";
import { type DB, migrate, openDatabase } from "../db/database";
import { migrations } from "../db/migrations";
import { readContact, readOrder } from "../db/order-store";
import { readSalesEntries, salesHistory } from "../db/sales-store";
import { jarsOnHand, readStockEntries, readStockEntry, stockHistory, stockStarted } from "../db/stock-store";
import { createMarket } from "./market-editor";
import { type Item, advanceOrder, cancelOrder, createOrder, orderToValues, reopenOrder, undoChange, updateOrder } from "./order-editor";
import { recordStock, removeStock, stockSummary } from "./stock-editor";

const today = "2027-06-12";
const who = { username: "laura", now: new Date("2027-06-12T20:00:00Z"), today };
const ok = <T,>(r: { ok: true; value: T } | { ok: false; errors: Record<string, string> }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};
const errors = (r: { ok: boolean; errors?: Record<string, string> }) => (r.ok ? {} : r.errors);
const step = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

const items: Item[] = [
  { sku: "ORIG-4", productSlug: "the-original", name: "The Original, 4 oz", unitCents: 800 },
  { sku: "ORIG-8", productSlug: "the-original", name: "The Original, 8 oz", unitCents: 1400 },
];

let db: DB;
let marketId: string;
const onHand = (sku = "ORIG-4") => jarsOnHand(db).get(sku) ?? 0;
const row = (sku = "ORIG-4") => stockSummary(db, items).find((r) => r.sku === sku)!;
const order = (changes: Record<string, string> = {}) =>
  ok(
    createOrder(
      db,
      {
        name: "Ana",
        method: "pickup",
        where: "other",
        otherPlace: "At the house",
        dueDate: "2027-06-19",
        paid: "no",
        stage: "to-make",
        "qty:ORIG-4": "2",
        ...changes,
      },
      items,
      who,
    ),
  );

beforeEach(() => {
  db = openDatabase(":memory:");
  migrate(db);
  marketId = ok(
    createMarket(
      db,
      { name: "Fulshear Farmers Market", street: "1 Main St", city: "Fulshear", state: "TX", postalCode: "77441", regularSchedule: "", websiteUrl: "", directionsUrl: "", description: "", status: "published" },
      who,
    ),
  );
});

describe("recording stock", () => {
  it("adds batches and takes out market sales and write-offs", () => {
    expect(stockStarted(db)).toBe(false);
    const batch = ok(recordStock(db, "batch", { date: today, "qty:ORIG-4": "24", "qty:ORIG-8": "6", recipeVersion: "v3" }, items, who));
    expect(batch.lines.map((l) => [l.sku, l.quantity])).toEqual([
      ["ORIG-4", 24],
      ["ORIG-8", 6],
    ]);
    expect(stockStarted(db)).toBe(true);
    ok(recordStock(db, "market", { date: today, where: marketId, "qty:ORIG-4": "10" }, items, who));
    ok(recordStock(db, "write-off", { date: today, "qty:ORIG-4": "1", note: "Broken jar" }, items, who));
    expect(onHand()).toBe(13);
    expect(onHand("ORIG-8")).toBe(6);
    // Nothing went to the sales log without a total.
    expect(readSalesEntries(db, 2027)).toEqual([]);
  });

  it("adds a market sale's total to the sales log, and removes both together", () => {
    const sale = ok(recordStock(db, "market", { date: today, where: "other", otherPlace: "Church fair", amount: "96", "qty:ORIG-4": "12" }, items, who));
    const [logged] = readSalesEntries(db, 2027);
    expect(logged).toMatchObject({ id: sale.salesEntryId, amountCents: 9600, place: "Church fair", note: "12 jars, from Stock." });
    removeStock(db, sale.id, who);
    expect(readSalesEntries(db, 2027)).toEqual([]);
    expect(salesHistory(db)[0].reason).toBe("Removed with its stock entry.");
    expect(readStockEntry(db, sale.id)).toBeNull();
    expect(stockHistory(db, sale.id).map((r) => r.reason)).toEqual(["Removed.", "Sale recorded."]);
    expect(onHand()).toBe(0);
  });

  it("sets the total to a count, skipping sizes left empty", () => {
    ok(recordStock(db, "batch", { date: today, "qty:ORIG-4": "24", "qty:ORIG-8": "6" }, items, who));
    const count = ok(recordStock(db, "count", { date: today, "qty:ORIG-4": "20", "qty:ORIG-8": "" }, items, who));
    expect(count.lines).toEqual([{ sku: "ORIG-4", productSlug: "the-original", name: "The Original, 4 oz", quantity: -4, counted: 20 }]);
    expect(onHand()).toBe(20);
    expect(onHand("ORIG-8")).toBe(6);
    // Counting zero is a real answer.
    ok(recordStock(db, "count", { date: today, "qty:ORIG-8": "0" }, items, who));
    expect(onHand("ORIG-8")).toBe(0);
  });

  it("explains every mistake", () => {
    expect(errors(recordStock(db, "batch", { date: "2027-06-13", "qty:ORIG-4": "0" }, items, who))).toEqual({
      date: "The date can’t be in the future.",
      lines: "Add at least one jar.",
    });
    expect(errors(recordStock(db, "count", { date: today }, items, who))).toEqual({ lines: "Enter the jars counted for at least one size." });
    expect(errors(recordStock(db, "write-off", { date: today, "qty:ORIG-4": "1" }, items, who))).toEqual({
      note: "Say what happened, e.g. Samples at the market, or Broken jar.",
    });
    expect(errors(recordStock(db, "market", { date: today, "qty:ORIG-4": "x", amount: "1.234" }, items, who))).toEqual({
      "qty:ORIG-4": "Enter a number of jars from 0 to 9999.",
      where: "Choose a market, or Somewhere else.",
      amount: "Enter dollars and cents, e.g. 245.50, or leave it empty.",
    });
    expect(readStockEntries(db)).toEqual([]);
  });
});

describe("orders and stock", () => {
  it("sets jars aside when made and takes them out when handed over, following undo, cancel and reopen", () => {
    ok(recordStock(db, "batch", { date: today, "qty:ORIG-4": "5" }, items, who));
    const o = order({ "qty:ORIG-4": "3" });
    expect(row()).toMatchObject({ onHand: 5, setAside: 0, available: 5, toMake: 3, makeMore: 0 });

    step(advanceOrder(db, o.id, "to-make", who));
    expect(row()).toMatchObject({ onHand: 5, setAside: 3, available: 2, toMake: 0 });

    const done = step(advanceOrder(db, o.id, "ready", who));
    expect(row()).toMatchObject({ onHand: 2, setAside: 0, available: 2 });
    expect(readStockEntries(db, { includeOrders: true })[0]).toMatchObject({ id: `order-${o.id}`, kind: "order", orderId: o.id });
    // Not listed among the entries made by hand, and can't be removed by hand.
    expect(readStockEntries(db).some((e) => e.kind === "order")).toBe(false);
    expect(() => removeStock(db, `order-${o.id}`, who)).toThrow("change the order instead");

    step(undoChange(db, o.id, done.revisionId, who));
    expect(row()).toMatchObject({ onHand: 5, setAside: 3 });
    step(advanceOrder(db, o.id, "ready", who));
    step(cancelOrder(db, o.id, who));
    expect(onHand()).toBe(5);
    step(reopenOrder(db, o.id, who));
    expect(onHand()).toBe(2);

    // Editing a handed-over order's jars follows too.
    const current = readOrder(db, o.id)!;
    ok(updateOrder(db, o.id, { ...orderToValues(current, readContact(db, o.id), items), "qty:ORIG-4": "4" }, items, who));
    expect(onHand()).toBe(1);
  });

  it("says how many more to make, and warns when more went out than was recorded", () => {
    ok(recordStock(db, "batch", { date: today, "qty:ORIG-4": "2" }, items, who));
    order({ "qty:ORIG-4": "5" });
    expect(row()).toMatchObject({ available: 2, toMake: 5, makeMore: 3 });
    order({ "qty:ORIG-4": "4", stage: "done" });
    expect(row()).toMatchObject({ onHand: -2, available: -2, makeMore: 5 });
  });
});

describe("migration 11", () => {
  it("gives orders already handed over their stock entry", () => {
    const old = openDatabase(":memory:");
    migrate(
      old,
      migrations.filter((m) => m.version <= 10),
    );
    db = old;
    // An order handed over before stock existed: written without the stock tables.
    const id = "0123456789abcdef";
    const document = {
      id,
      number: 1001,
      channel: "direct",
      customer: { kind: "person", name: "Ana" },
      lines: [{ sku: "ORIG-4", productSlug: "the-original", name: "The Original, 4 oz", quantity: 3, unitCents: 800 }],
      amountCents: 2400,
      handover: { method: "delivery" },
      dueDate: "2027-06-01",
      stage: "done",
      payment: { method: "cash", paidOn: "2027-06-01" },
      handedOverOn: "2027-06-01",
      closedAt: "2027-06-01T18:00:00.000Z",
      contactRemoved: false,
      note: "",
    };
    old
      .prepare("INSERT INTO orders (id, number, stage, due_date, amount_cents, sales_date, closed_at, document, created_at, updated_at) VALUES (?, 1001, 'done', '2027-06-01', 2400, '2027-06-01', ?, ?, ?, ?)")
      .run(id, document.closedAt, JSON.stringify(document), document.closedAt, document.closedAt);
    migrate(old);
    expect(jarsOnHand(old).get("ORIG-4")).toBe(-3);
    expect(readStockEntry(old, `order-${id}`)).toMatchObject({ kind: "order", date: "2027-06-01", orderId: id, lines: [{ sku: "ORIG-4", quantity: -3, counted: null }] });
  });
});
