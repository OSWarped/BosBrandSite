import { beforeEach, describe, expect, it } from "vitest";
import { products as productFiles } from "@/content/products";
import { type DB, migrate, openDatabase } from "../db/database";
import { importProducts, readProducts } from "../db/product-store";
import {
  type Order,
  orderHistory,
  orderSales,
  ordersSalesCents,
  readContact,
  readOrder,
  readOrders,
  removeExpiredContacts,
  salesDate,
  stageCounts,
} from "../db/order-store";
import { createMarket } from "./market-editor";
import {
  type Item,
  advanceOrder,
  cancelOrder,
  createOrder,
  itemsFor,
  markPaid,
  nextStep,
  orderToValues,
  orderableItems,
  reopenOrder,
  stageLabel,
  undoChange,
  updateOrder,
  whatToMake,
} from "./order-editor";
import { salesCsv } from "./sales-editor";

const today = "2027-06-12";
const now = new Date("2027-06-12T20:00:00Z");
const who = { username: "laura", now, today };
const later = (minutes: number) => ({ ...who, now: new Date(now.getTime() + minutes * 60_000) });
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
const unpriced: Item[] = [{ sku: "NEW-4", productSlug: "new", name: "New, 4 oz", unitCents: null }];

let db: DB;
let marketId: string;
const form = (changes: Record<string, string> = {}) => ({
  name: "Ana",
  phone: "281-555-0100",
  email: "",
  method: "pickup",
  where: `market:${marketId}`,
  otherPlace: "",
  address: "",
  dueDate: "2027-06-19",
  amount: "",
  paid: "no",
  note: "",
  stage: "to-make",
  "qty:ORIG-4": "2",
  "qty:ORIG-8": "0",
  ...changes,
});
const take = (changes: Record<string, string> = {}, list = items) => ok(createOrder(db, form(changes), list, who));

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

describe("taking an order", () => {
  it("numbers orders, adds up the prices and keeps contact details apart from the history", () => {
    const a = take();
    const b = take({ name: "Ben", "qty:ORIG-8": "1" });
    expect([a.number, b.number]).toEqual([1001, 1002]);
    expect(a.amountCents).toBe(1600);
    expect(b.amountCents).toBe(3000);
    expect(a.handover).toEqual({ method: "pickup", where: { kind: "market", id: marketId, label: "Fulshear Farmers Market" } });
    expect(a.lines).toEqual([{ sku: "ORIG-4", productSlug: "the-original", name: "The Original, 4 oz", quantity: 2, unitCents: 800 }]);
    expect(readContact(db, a.id).phone).toBe("281-555-0100");
    // The history never holds contact details.
    expect(JSON.stringify(orderHistory(db, a.id))).not.toContain("555");
    expect(stageCounts(db)["to-make"]).toBe(2);
  });

  it("takes a typed total (a discount), and needs one when a price isn't confirmed", () => {
    expect(take({ amount: "12" }).amountCents).toBe(1200);
    expect(errors(createOrder(db, form({ "qty:NEW-4": "1", "qty:ORIG-4": "0" }), unpriced, who))).toEqual({
      amount: "Enter the total: not every price is confirmed yet.",
    });
    expect(take({ "qty:NEW-4": "1", amount: "9.50" }, unpriced).amountCents).toBe(950);
  });

  it("explains every mistake", () => {
    expect(
      errors(
        createOrder(
          db,
          form({ name: " ", email: "ana@", method: "", dueDate: "2027-02-30", "qty:ORIG-4": "0", amount: "1.234", paid: "cheque", stage: "lost" }),
          items,
          who,
        ),
      ),
    ).toEqual({
      name: "Enter the customer’s name.",
      email: "Enter an email address like name@example.com, or leave it empty.",
      lines: "Add at least one jar.",
      method: "Choose pickup or delivery.",
      dueDate: "Enter the day it’s picked up or delivered.",
      amount: "Enter dollars and cents, e.g. 24.00.",
      paid: "Choose how it was paid, or Not yet.",
      stage: "Choose where the order is at.",
    });
    expect(errors(createOrder(db, form({ "qty:ORIG-4": "-1" }), items, who))).toEqual({ "qty:ORIG-4": "Enter a number of jars from 0 to 999." });
    expect(errors(createOrder(db, form({ where: "" }), items, who))).toEqual({ where: "Choose where it’s picked up." });
    expect(errors(createOrder(db, form({ where: "market:gone" }), items, who))).toEqual({ where: "Choose where it’s picked up." });
    expect(errors(createOrder(db, form({ where: "other" }), items, who))).toEqual({ otherPlace: "Say where, e.g. At the house." });
    expect(errors(createOrder(db, form({ method: "delivery" }), items, who))).toEqual({ address: "Enter the delivery address." });
    expect(errors(createOrder(db, form({ dueDate: "2028-07-01" }), items, who))).toEqual({ dueDate: "Enter a date within the next year." });
    expect(stageCounts(db)["to-make"]).toBe(0);
  });

  it("records an order after the event, paid", () => {
    const o = take({ stage: "done", dueDate: "2027-06-05", paid: "cash", method: "pickup", where: "other", otherPlace: "At the house" });
    expect(o.stage).toBe("done");
    expect(o.handedOverOn).toBe("2027-06-05");
    expect(o.payment).toEqual({ method: "cash", paidOn: today });
    expect(stageLabel(o)).toBe("Picked up");
    expect(salesDate(o)).toBe("2027-06-05");
  });
});

describe("one tap at a time", () => {
  it("moves a pickup order from made to picked up", () => {
    const o = take();
    expect(nextStep(o)).toEqual({ to: "ready", label: "Made" });
    const made = step(advanceOrder(db, o.id, "to-make", who));
    expect(made.message).toBe("#1001 Ana: made.");
    expect(stageLabel(made.order)).toBe("Waiting for pickup");
    expect(nextStep(made.order)).toEqual({ to: "done", label: "Picked up" });
    const done = step(advanceOrder(db, o.id, "ready", who));
    expect(done.order.handedOverOn).toBe(today);
    expect(done.order.closedAt).toBe(now.toISOString());
    expect(nextStep(done.order)).toBeNull();
  });

  it("adds Out for delivery for deliveries", () => {
    const o = take({ method: "delivery", address: "1 Elm St\nFulshear" });
    step(advanceOrder(db, o.id, "to-make", who));
    const ready = readOrder(db, o.id)!;
    expect(stageLabel(ready)).toBe("Ready to deliver");
    expect(nextStep(ready)?.label).toBe("Out for delivery");
    step(advanceOrder(db, o.id, "ready", who));
    expect(nextStep(readOrder(db, o.id)!)?.label).toBe("Delivered");
    expect(step(advanceOrder(db, o.id, "out-for-delivery", who)).order.stage).toBe("done");
  });

  it("refuses a second tap from an out-of-date screen", () => {
    const o = take();
    step(advanceOrder(db, o.id, "to-make", who));
    expect(advanceOrder(db, o.id, "to-make", who)).toEqual({
      ok: false,
      error: "#1001 Ana is already waiting for pickup. The list has been brought up to date.",
    });
    expect(readOrder(db, o.id)!.stage).toBe("ready");
  });

  it("undoes the last tap, only while it's the latest change and recent", () => {
    const o = take();
    const made = step(advanceOrder(db, o.id, "to-make", who));
    const undone = step(undoChange(db, o.id, made.revisionId, later(1)));
    expect(undone.message).toBe("Undone. #1001 Ana is back to to make.");
    expect(readOrder(db, o.id)!.stage).toBe("to-make");
    expect(orderHistory(db, o.id)[0].reason).toBe("Undid: Made.");
    // The undo itself can't be undone with the old id.
    expect(undoChange(db, o.id, made.revisionId, later(1)).ok).toBe(false);

    const again = step(advanceOrder(db, o.id, "to-make", who));
    expect(undoChange(db, o.id, again.revisionId, later(16))).toEqual({
      ok: false,
      error: "That was too long ago to undo. Open the order to put it right.",
    });
  });

  it("marks paid, and undoes that too", () => {
    const o = take();
    const paid = step(markPaid(db, o.id, "venmo", who));
    expect(paid.message).toBe("#1001 Ana: paid, venmo.");
    expect(readOrder(db, o.id)!.payment).toEqual({ method: "venmo", paidOn: today });
    expect(markPaid(db, o.id, "cash", who).ok).toBe(false);
    expect(markPaid(db, take().id, "cheque", who).ok).toBe(false);
    step(undoChange(db, o.id, paid.revisionId, who));
    expect(readOrder(db, o.id)!.payment).toEqual({ method: null, paidOn: null });
  });
});

describe("sales", () => {
  it("counts an order once paid or handed over, whichever is first, and never when cancelled", () => {
    const unpaid = take();
    expect(ordersSalesCents(db, 2027)).toBe(0);
    step(advanceOrder(db, unpaid.id, "to-make", who));
    step(advanceOrder(db, unpaid.id, "ready", who));
    expect(ordersSalesCents(db, 2027)).toBe(1600);

    const paidAhead = take({ paid: "card", amount: "30" });
    expect(ordersSalesCents(db, 2027)).toBe(4600);
    step(cancelOrder(db, paidAhead.id, who));
    expect(ordersSalesCents(db, 2027)).toBe(1600);
    expect(step(reopenOrder(db, paidAhead.id, who)).order.stage).toBe("to-make");
    expect(ordersSalesCents(db, 2027)).toBe(4600);

    expect(orderSales(db, 2027)).toEqual([
      { number: 1001, date: today, amountCents: 1600 },
      { number: 1002, date: today, amountCents: 3000 },
    ]);
    expect(salesCsv([], orderSales(db, 2027))).toContain('"2027-06-12","Order #1001","16.00",""');
  });

  it("reopens a cancelled order at the stage it was at", () => {
    const o = take();
    step(advanceOrder(db, o.id, "to-make", who));
    step(cancelOrder(db, o.id, who));
    expect(cancelOrder(db, o.id, who).ok).toBe(false);
    const reopened = step(reopenOrder(db, o.id, who));
    expect(reopened.order.stage).toBe("ready");
    expect(reopened.order.closedAt).toBeNull();
  });
});

describe("editing", () => {
  it("keeps the price an order was taken at, and the day it was paid", () => {
    const o = take({ paid: "cash" });
    const values = orderToValues(readOrder(db, o.id)!, readContact(db, o.id), itemsFor(items, o));
    expect(values).toMatchObject({ name: "Ana", "qty:ORIG-4": "2", "qty:ORIG-8": "0", paid: "cash", amount: "16.00", where: `market:${marketId}` });

    const repriced = items.map((i) => ({ ...i, unitCents: (i.unitCents ?? 0) + 100 }));
    const edited = ok(updateOrder(db, o.id, { ...values, "qty:ORIG-4": "3", "qty:ORIG-8": "1", amount: "", paid: "card" }, repriced, later(60)));
    expect(edited.changed).toBe(true);
    expect(edited.order.lines.map((l) => [l.sku, l.quantity, l.unitCents])).toEqual([
      ["ORIG-4", 3, 800],
      ["ORIG-8", 1, 1500],
    ]);
    expect(edited.order.amountCents).toBe(3900);
    expect(edited.order.payment).toEqual({ method: "card", paidOn: today });

    expect(ok(updateOrder(db, o.id, orderToValues(edited.order, readContact(db, o.id), itemsFor(repriced, edited.order)), repriced, who)).changed).toBe(false);
  });

  it("keeps a line for a product no longer on sale", () => {
    const o = take();
    const kept = itemsFor([], o);
    expect(kept.map((i) => i.sku)).toEqual(["ORIG-4"]);
    const values = orderToValues(o, readContact(db, o.id), kept);
    expect(ok(updateOrder(db, o.id, { ...values, note: "Gift" }, kept, who)).order.lines).toEqual(o.lines);
  });

  it("records a contact change without its values", () => {
    const o = take();
    const values = orderToValues(o, readContact(db, o.id), items);
    ok(updateOrder(db, o.id, { ...values, phone: "281-555-0199" }, items, who));
    expect(readContact(db, o.id).phone).toBe("281-555-0199");
    expect(orderHistory(db, o.id)[0].reason).toBe("Contact details changed.");
    expect(JSON.stringify(orderHistory(db, o.id))).not.toContain("0199");
  });

  it("won't edit a cancelled order", () => {
    const o = take();
    step(cancelOrder(db, o.id, who));
    expect(errors(updateOrder(db, o.id, form(), items, who))).toEqual({ form: "This order is cancelled. Reopen it to change it." });
  });
});

describe("contact details", () => {
  it("are removed for good 90 days after an order is closed", () => {
    const open = take({ email: "ben@example.com" });
    const done = take({ method: "delivery", address: "1 Elm St", stage: "done" });
    const cancelled = take();
    step(cancelOrder(db, cancelled.id, who));

    expect(removeExpiredContacts(db, new Date(now.getTime() + 89 * 86_400_000))).toBe(0);
    expect(removeExpiredContacts(db, new Date(now.getTime() + 91 * 86_400_000))).toBe(2);
    expect(readContact(db, done.id)).toEqual({ phone: "", email: "", address: "" });
    expect(readContact(db, cancelled.id).phone).toBe("");
    expect(readContact(db, open.id).email).toBe("ben@example.com");
    expect(readOrder(db, done.id)!.contactRemoved).toBe(true);
    expect(orderHistory(db, done.id)[0]).toMatchObject({ changedBy: "system", reason: "Contact details removed, 90 days after the order was closed." });
    // Once only.
    expect(removeExpiredContacts(db, new Date(now.getTime() + 92 * 86_400_000))).toBe(0);
    // Editing afterwards doesn't bring them back, and needs no address.
    const values = orderToValues(readOrder(db, done.id)!, readContact(db, done.id), items);
    expect(ok(updateOrder(db, done.id, { ...values, phone: "281-555-0100", note: "Late note" }, items, who)).changed).toBe(true);
    expect(readContact(db, done.id).phone).toBe("");
  });
});

describe("the board", () => {
  it("adds up what to make by day", () => {
    take({ dueDate: "2027-06-19" });
    take({ dueDate: "2027-06-19", "qty:ORIG-8": "3" });
    take({ dueDate: "2027-06-15", "qty:ORIG-4": "1" });
    step(advanceOrder(db, take({ dueDate: "2027-06-15" }).id, "to-make", who));
    expect(whatToMake(readOrders(db, ["to-make"]))).toEqual([
      { date: "2027-06-15", orders: 1, items: [{ sku: "ORIG-4", name: "The Original, 4 oz", quantity: 1 }] },
      {
        date: "2027-06-19",
        orders: 2,
        items: [
          { sku: "ORIG-4", name: "The Original, 4 oz", quantity: 4 },
          { sku: "ORIG-8", name: "The Original, 8 oz", quantity: 3 },
        ],
      },
    ]);
    expect(readOrders(db, ["to-make"]).map((o: Order) => o.dueDate)).toEqual(["2027-06-15", "2027-06-19", "2027-06-19"]);
  });

  it("offers only products that are on sale or sold out", () => {
    importProducts(db, productFiles, { changedBy: "test", reason: "seed" });
    const products = readProducts(db);
    const offered = orderableItems(products);
    for (const i of offered) {
      const p = products.find((x) => x.slug === i.productSlug)!;
      expect(["farmers-markets", "online", "sold-out"]).toContain(p.availability);
    }
    expect(offered.some((i) => i.productSlug === "the-original")).toBe(true);
  });
});
